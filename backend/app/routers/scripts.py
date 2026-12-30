from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Response, UploadFile, status
from sqlmodel import Session as DBSession, select

from ..auth import get_current_user, require_professor
from ..contracts import (
    AnswerProfessorOut,
    AnswerUpdateRequest,
    AuditOut,
    ScriptDetailProfessorOut,
    ScriptStatusOut,
    ScriptSummaryOut,
    validate_mark_value,
)
from ..db import get_session
from ..models import Answer, Audit, Exam, Question, ReevaluationRequest, Script, User
from ..services.file_service import resolve_stored_path, save_upload
from ..services.job_service import run_script_evaluation_job
from ..services.pdf_service import get_page_count, render_page_png

router = APIRouter(tags=["scripts"])


def _get_professor_script(db: DBSession, script_id: int, prof: User) -> tuple[Script, Exam]:
    script = db.get(Script, script_id)
    if not script:
        raise HTTPException(status_code=404, detail="Script not found.")
    exam = db.get(Exam, script.exam_id)
    if not exam or exam.professor_id != prof.id:
        raise HTTPException(status_code=404, detail="Script not found.")
    return script, exam


def _serialize_script_professor(db: DBSession, script: Script, exam: Exam) -> ScriptDetailProfessorOut:
    student = db.get(User, script.student_id)
    questions = db.exec(
        select(Question).where(Question.exam_id == exam.id).order_by(Question.id.asc())
    ).all()
    answers = db.exec(select(Answer).where(Answer.script_id == script.id)).all()
    ans_by_q = {a.question_id: a for a in answers}

    answer_outs: list[AnswerProfessorOut] = []
    total_suggested = 0.0
    total_final = 0.0
    max_marks_total = 0.0

    for q in questions:
        max_marks_total += float(q.max_marks)
        a = ans_by_q.get(q.id)  # type: ignore[arg-type]
        if not a:
            continue
        total_suggested += float(a.suggested_marks)
        total_final += float(a.final_marks)
        ai = a.ai_json or {}
        audits = db.exec(
            select(Audit).where(Audit.answer_id == a.id).order_by(Audit.created_at.desc())
        ).all()
        audit_outs = []
        for au in audits:
            actor = db.get(User, au.user_id)
            audit_outs.append(
                AuditOut(
                    id=au.id,  # type: ignore[arg-type]
                    answer_id=au.answer_id,
                    user_id=au.user_id,
                    user_name=actor.name if actor else "Professor",
                    old_marks=au.old_marks,
                    new_marks=au.new_marks,
                    old_feedback=au.old_feedback,
                    new_feedback=au.new_feedback,
                    reason=au.reason,
                    created_at=au.created_at.isoformat(),
                )
            )

        answer_outs.append(
            AnswerProfessorOut(
                id=a.id,  # type: ignore[arg-type]
                script_id=a.script_id,
                question_id=a.question_id,
                question_number=q.number,
                question_text=q.text,
                max_marks=q.max_marks,
                topics=q.topics,
                expected_answer=q.expected_answer,
                rubric=q.rubric,
                important_concepts=q.important_concepts,
                partial_marking=q.partial_marking,
                extracted_answer=ai.get("extracted_answer", ""),
                page_references=ai.get("page_references", []),
                criterion_marks=ai.get("criterion_marks", []),
                missing_concepts=ai.get("missing_concepts", []),
                confidence_hint=ai.get("confidence_hint", "medium"),
                confidence_score=float(ai.get("confidence_score", 0.0)),
                ocr_uncertain=bool(ai.get("ocr_uncertain", False)),
                review_flag=bool(ai.get("review_flag", False)),
                review_reason=ai.get("review_reason", ""),
                is_blank=bool(ai.get("is_blank", False)),
                suggested_marks=float(a.suggested_marks),
                suggested_feedback=a.suggested_feedback,
                final_marks=float(a.final_marks),
                final_feedback=a.final_feedback,
                review_status=a.review_status,
                audits=audit_outs,
            )
        )

    return ScriptDetailProfessorOut(
        id=script.id,  # type: ignore[arg-type]
        exam_id=exam.id,  # type: ignore[arg-type]
        exam_title=exam.title,
        subject=exam.subject,
        student_id=script.student_id,
        student_name=student.name if student else "Unknown",
        student_email=student.email if student else "",
        roll_number=script.roll_number or (student.roll_number if student else None),
        class_name=student.class_name if student else None,
        page_count=script.page_count,
        status=script.status,
        error=script.error,
        total_suggested_marks=round(total_suggested, 1),
        total_final_marks=round(total_final, 1),
        max_marks=round(max_marks_total, 1),
        created_at=script.created_at.isoformat(),
        updated_at=script.updated_at.isoformat(),
        approved_at=script.approved_at.isoformat() if script.approved_at else None,
        answers=answer_outs,
    )


@router.post("/exams/{exam_id}/scripts", response_model=ScriptSummaryOut, status_code=status.HTTP_201_CREATED)
def upload_script(
    exam_id: int,
    student_id: int = Form(...),
    roll_number: Optional[str] = Form(None),
    script_file: UploadFile = File(...),
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    exam = db.get(Exam, exam_id)
    if not exam or exam.professor_id != prof.id:
        raise HTTPException(status_code=404, detail="Examination not found.")

    if exam.status != "ready" or not exam.is_confirmed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Scripts can only be uploaded after examination extraction is complete and confirmed by the professor.",
        )

    student = db.get(User, student_id)
    if not student or student.role != "student":
        raise HTTPException(status_code=400, detail="Valid student account required.")

    existing = db.exec(
        select(Script).where(Script.exam_id == exam_id, Script.student_id == student_id)
    ).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A script for {student.name} already exists in this examination.",
        )

    rel_path = save_upload(script_file, f"scripts/exam_{exam_id}", {".pdf", ".png", ".jpg", ".jpeg", ".webp"})
    full_path = resolve_stored_path(rel_path)
    try:
        page_count = get_page_count(full_path)
    except Exception as exc:
        full_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=f"Unable to read uploaded document: {exc}")

    now = datetime.now(timezone.utc)
    script = Script(
        exam_id=exam_id,
        student_id=student_id,
        roll_number=(roll_number or student.roll_number or "").strip() or None,
        path=rel_path,
        page_count=page_count,
        status="uploaded",
        created_at=now,
        updated_at=now,
    )
    db.add(script)
    db.commit()
    db.refresh(script)

    questions = db.exec(select(Question).where(Question.exam_id == exam_id)).all()
    max_marks_total = round(sum(float(q.max_marks) for q in questions), 1)
    return ScriptSummaryOut(
        id=script.id,  # type: ignore[arg-type]
        exam_id=script.exam_id,
        student_id=script.student_id,
        student_name=student.name,
        student_email=student.email,
        roll_number=script.roll_number,
        class_name=student.class_name,
        page_count=script.page_count,
        status=script.status,
        error=script.error,
        total_marks=0.0,
        max_marks=max_marks_total,
        needs_review_answers=0,
        created_at=script.created_at.isoformat(),
        updated_at=script.updated_at.isoformat(),
        approved_at=None,
    )


@router.get("/scripts/{script_id}", response_model=ScriptDetailProfessorOut)
def get_script_professor(
    script_id: int,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    script, exam = _get_professor_script(db, script_id, prof)
    return _serialize_script_professor(db, script, exam)


@router.delete("/scripts/{script_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_script(
    script_id: int,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    script, _exam = _get_professor_script(db, script_id, prof)
    if script.path:
        try:
            p = resolve_stored_path(script.path)
            if p.exists():
                p.unlink()
        except Exception:
            pass

    reevals = db.exec(
        select(ReevaluationRequest).where(ReevaluationRequest.script_id == script_id)
    ).all()
    for rr in reevals:
        db.delete(rr)
    db.commit()

    db.delete(script)
    db.commit()
    return None


@router.post("/scripts/{script_id}/evaluate", response_model=ScriptStatusOut)
def evaluate_script_endpoint(
    script_id: int,
    background_tasks: BackgroundTasks,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    script, _exam = _get_professor_script(db, script_id, prof)
    if script.status == "approved":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Approved scripts are locked and cannot be re-evaluated.",
        )
    if script.status == "processing":
        return ScriptStatusOut(
            id=script.id,  # type: ignore[arg-type]
            status=script.status,
            error=script.error,
            page_count=script.page_count,
            updated_at=script.updated_at.isoformat(),
        )
    was_failed = script.status == "failed"
    script.status = "processing"
    script.error = None
    script.updated_at = datetime.now(timezone.utc)
    db.add(script)
    db.commit()
    db.refresh(script)
    background_tasks.add_task(run_script_evaluation_job, script_id, was_failed)
    return ScriptStatusOut(
        id=script.id,  # type: ignore[arg-type]
        status=script.status,
        error=script.error,
        page_count=script.page_count,
        updated_at=script.updated_at.isoformat(),
    )


@router.post("/scripts/{script_id}/retry", response_model=ScriptStatusOut)
def retry_script_endpoint(
    script_id: int,
    background_tasks: BackgroundTasks,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    script, _exam = _get_professor_script(db, script_id, prof)
    if script.status == "approved":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Approved scripts are locked and cannot be retried.",
        )
    was_failed = script.status == "failed"
    script.status = "processing"
    script.error = None
    script.updated_at = datetime.now(timezone.utc)
    db.add(script)
    db.commit()
    db.refresh(script)
    background_tasks.add_task(run_script_evaluation_job, script_id, was_failed)
    return ScriptStatusOut(
        id=script.id,  # type: ignore[arg-type]
        status=script.status,
        error=script.error,
        page_count=script.page_count,
        updated_at=script.updated_at.isoformat(),
    )


@router.get("/scripts/{script_id}/status", response_model=ScriptStatusOut)
def get_script_status(
    script_id: int,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    script, _exam = _get_professor_script(db, script_id, prof)
    return ScriptStatusOut(
        id=script.id,  # type: ignore[arg-type]
        status=script.status,
        error=script.error,
        page_count=script.page_count,
        updated_at=script.updated_at.isoformat(),
    )


@router.get("/scripts/{script_id}/pages/{page}")
def get_script_page_image(
    script_id: int,
    page: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_session),
):
    """Serve rendered PNG of a script page with strict role & ownership checks."""
    script = db.get(Script, script_id)
    if not script:
        raise HTTPException(status_code=404, detail="Script not found.")
    exam = db.get(Exam, script.exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Script not found.")

    if user.role == "professor":
        if exam.professor_id != user.id:
            raise HTTPException(status_code=403, detail="Not authorized to access this script.")
    elif user.role == "student":
        if script.student_id != user.id or script.status != "approved":
            raise HTTPException(status_code=403, detail="Not authorized to access this script page.")
    else:
        raise HTTPException(status_code=403, detail="Access denied.")

    file_path = resolve_stored_path(script.path)
    try:
        png_bytes = render_page_png(file_path, page, dpi=140)
    except (IndexError, ValueError) as exc:
        raise HTTPException(status_code=404, detail=str(exc))

    return Response(
        content=png_bytes,
        media_type="image/png",
        headers={"Cache-Control": "private, max-age=300"},
    )


@router.put("/scripts/{script_id}/answers/{answer_id}", response_model=AnswerProfessorOut)
def update_answer(
    script_id: int,
    answer_id: int,
    payload: AnswerUpdateRequest,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    script, exam = _get_professor_script(db, script_id, prof)
    if script.status == "approved":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Approved scripts are locked and cannot be edited.",
        )

    ans = db.get(Answer, answer_id)
    if not ans or ans.script_id != script_id:
        raise HTTPException(status_code=404, detail="Answer not found.")
    q = db.get(Question, ans.question_id)
    if not q:
        raise HTTPException(status_code=404, detail="Question not found.")

    old_marks = float(ans.final_marks)
    old_feedback = ans.final_feedback
    changed = False

    if payload.final_marks is not None:
        try:
            validated = validate_mark_value(payload.final_marks, float(q.max_marks), "final_marks")
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc))
        if abs(validated - old_marks) > 1e-6:
            ans.final_marks = validated
            changed = True

    if payload.final_feedback is not None:
        new_fb = payload.final_feedback.strip()
        if new_fb != old_feedback:
            ans.final_feedback = new_fb
            changed = True

    if payload.extracted_answer is not None:
        ai = dict(ans.ai_json or {})
        ai["extracted_answer"] = payload.extracted_answer
        ans.ai_json = ai
        changed = True

    ans.review_status = "reviewed"
    db.add(ans)

    if changed:
        db.add(
            Audit(
                answer_id=ans.id,  # type: ignore[arg-type]
                user_id=prof.id,  # type: ignore[arg-type]
                old_marks=old_marks,
                new_marks=float(ans.final_marks),
                old_feedback=old_feedback,
                new_feedback=ans.final_feedback,
                reason=payload.reason.strip() or "Professor review adjustment",
                created_at=datetime.now(timezone.utc),
            )
        )

    script.updated_at = datetime.now(timezone.utc)
    db.add(script)
    db.commit()

    # Re-serialize single answer cleanly
    detail = _serialize_script_professor(db, script, exam)
    for a_out in detail.answers:
        if a_out.id == answer_id:
            return a_out
    raise HTTPException(status_code=404, detail="Answer not found after update.")


@router.post("/scripts/{script_id}/approve", response_model=ScriptDetailProfessorOut)
def approve_script(
    script_id: int,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    script, exam = _get_professor_script(db, script_id, prof)
    if script.status == "approved":
        return _serialize_script_professor(db, script, exam)
    if script.status != "needs_review":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only evaluated scripts in 'needs_review' status can be approved.",
        )

    answers = db.exec(select(Answer).where(Answer.script_id == script_id)).all()
    if not answers:
        raise HTTPException(status_code=400, detail="Cannot approve a script with no evaluated answers.")

    # Double-check mark validity before locking approval
    for a in answers:
        q = db.get(Question, a.question_id)
        if not q:
            continue
        try:
            validate_mark_value(float(a.final_marks), float(q.max_marks), f"{q.number} final_marks")
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc))
        a.review_status = "approved"
        db.add(a)

    now = datetime.now(timezone.utc)
    script.status = "approved"
    script.approved_at = now
    script.updated_at = now
    db.add(script)
    db.commit()
    db.refresh(script)
    return _serialize_script_professor(db, script, exam)
