from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlmodel import Session as DBSession, select

from ..ai import check_consistency as ai_check_consistency
from ..auth import require_professor
from ..contracts import (
    ActivityItemOut,
    ClassPerformanceOut,
    ClassTopicWeaknessOut,
    ConsistencyCheckResponse,
    ConsistencyFlagItem,
    ExamClassAnalyticsOut,
    ExamDetailOut,
    ExamSummaryOut,
    ProfessorDashboardOut,
    QuestionOut,
    QuestionsUpdateRequest,
    ScriptSummaryOut,
)
from ..db import get_session
from ..models import Answer, Audit, Exam, Question, ReevaluationRequest, Script, Subject, SubjectStudent, User
from ..services.file_service import resolve_stored_path, save_upload
from ..services.job_service import run_exam_extraction_job
from ..services.progress_service import classify_topic

router = APIRouter(tags=["exams"])


def _build_exam_summary(db: DBSession, exam: Exam) -> ExamSummaryOut:
    questions = db.exec(select(Question).where(Question.exam_id == exam.id)).all()
    scripts = db.exec(select(Script).where(Script.exam_id == exam.id)).all()
    total_marks = round(sum(float(q.max_marks) for q in questions), 1)
    needs_review_count = sum(1 for s in scripts if s.status == "needs_review")
    approved_count = sum(1 for s in scripts if s.status == "approved")
    return ExamSummaryOut(
        id=exam.id,  # type: ignore[arg-type]
        subject_id=exam.subject_id,
        title=exam.title,
        subject=exam.subject,
        status=exam.status,
        is_confirmed=exam.is_confirmed,
        error=exam.error,
        question_count=len(questions),
        total_marks=total_marks,
        script_count=len(scripts),
        needs_review_count=needs_review_count,
        approved_count=approved_count,
        has_qp=bool(exam.qp_path),
        has_key=bool(exam.key_path),
        has_scheme=bool(exam.scheme_path),
        created_at=exam.created_at.isoformat(),
    )


def _get_owned_exam(db: DBSession, exam_id: int, professor: User) -> Exam:
    exam = db.get(Exam, exam_id)
    if not exam or exam.professor_id != professor.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Examination not found.")
    return exam


@router.get("/dashboard/professor", response_model=ProfessorDashboardOut)
def professor_dashboard(
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    exams = db.exec(
        select(Exam).where(Exam.professor_id == prof.id).order_by(Exam.created_at.desc())
    ).all()
    exam_ids = [e.id for e in exams if e.id is not None]
    scripts = (
        db.exec(select(Script).where(Script.exam_id.in_(exam_ids)).order_by(Script.updated_at.desc())).all()
        if exam_ids
        else []
    )
    summaries = [_build_exam_summary(db, e) for e in exams]

    activity: list[ActivityItemOut] = []
    for s in scripts[:6]:
        student = db.get(User, s.student_id)
        exam = db.get(Exam, s.exam_id)
        s_name = student.name if student else "Student"
        e_title = exam.title if exam else "Exam"
        label = {
            "approved": f"Approved evaluation for {s_name} in {e_title}",
            "needs_review": f"AI evaluation ready for review: {s_name} ({e_title})",
            "processing": f"Processing answer script for {s_name} ({e_title})",
            "failed": f"Evaluation failed for {s_name} ({e_title}) — retry available",
            "uploaded": f"Uploaded answer script for {s_name} ({e_title})",
        }.get(s.status, f"Updated script for {s_name}")
        activity.append(
            ActivityItemOut(
                id=f"script-{s.id}",
                kind=s.status,
                message=label,
                timestamp=s.updated_at.isoformat(),
                link=f"/professor/scripts/{s.id}",
            )
        )

    for e in exams[:4]:
        if len(activity) >= 10:
            break
        activity.append(
            ActivityItemOut(
                id=f"exam-{e.id}",
                kind="exam",
                message=f"Examination '{e.title}' ({e.subject}) — {e.status}" + (" (confirmed)" if e.is_confirmed else ""),
                timestamp=e.created_at.isoformat(),
                link=f"/professor/exams/{e.id}",
            )
        )
    activity.sort(key=lambda x: x.timestamp, reverse=True)

    subject_map: dict[str, dict] = {}
    for sm in summaries:
        b = subject_map.setdefault(sm.subject, {"subject": sm.subject, "exams": 0, "scripts": 0, "approved": 0})
        b["exams"] += 1
        b["scripts"] += sm.script_count
        b["approved"] += sm.approved_count

    return ProfessorDashboardOut(
        total_exams=len(exams),
        total_scripts=len(scripts),
        awaiting_review=sum(1 for s in scripts if s.status == "needs_review"),
        approved_evaluations=sum(1 for s in scripts if s.status == "approved"),
        failed_scripts=sum(1 for s in scripts if s.status == "failed"),
        recent_exams=summaries[:6],
        recent_activity=activity[:8],
        subject_breakdown=list(subject_map.values()),
    )


@router.post("/exams", response_model=ExamSummaryOut, status_code=status.HTTP_201_CREATED)
def create_exam(
    background_tasks: BackgroundTasks,
    title: str = Form(...),
    subject: str = Form(""),
    subject_id: Optional[int] = Form(None),
    question_paper: UploadFile = File(...),
    answer_key: UploadFile = File(...),
    marking_scheme: Optional[UploadFile] = File(None),
    auto_extract: bool = Form(True),
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    clean_title = title.strip()
    clean_subject = subject.strip()
    resolved_subject_id: Optional[int] = None
    if subject_id is not None:
        subj = db.get(Subject, subject_id)
        if not subj or subj.professor_id != prof.id:
            raise HTTPException(status_code=404, detail="Selected subject not found.")
        resolved_subject_id = subj.id
        clean_subject = subj.name

    if not clean_title or not clean_subject:
        raise HTTPException(status_code=400, detail="Examination title and subject are required.")

    allowed = {".pdf", ".png", ".jpg", ".jpeg", ".webp", ".txt"}
    qp_path = save_upload(question_paper, "exams/qp", allowed)
    key_path = save_upload(answer_key, "exams/key", allowed)
    scheme_path = save_upload(marking_scheme, "exams/scheme", allowed) if marking_scheme and marking_scheme.filename else None

    exam = Exam(
        professor_id=prof.id,  # type: ignore[arg-type]
        subject_id=resolved_subject_id,
        title=clean_title,
        subject=clean_subject,
        status="processing" if auto_extract else "ready",
        is_confirmed=False,
        qp_path=qp_path,
        key_path=key_path,
        scheme_path=scheme_path,
        created_at=datetime.now(timezone.utc),
    )
    db.add(exam)
    db.commit()
    db.refresh(exam)

    if auto_extract:
        background_tasks.add_task(run_exam_extraction_job, exam.id)  # type: ignore[arg-type]

    return _build_exam_summary(db, exam)


@router.get("/exams", response_model=list[ExamSummaryOut])
def list_exams(
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    exams = db.exec(
        select(Exam).where(Exam.professor_id == prof.id).order_by(Exam.created_at.desc())
    ).all()
    return [_build_exam_summary(db, e) for e in exams]


@router.get("/exams/{exam_id}", response_model=ExamDetailOut)
def get_exam(
    exam_id: int,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    exam = _get_owned_exam(db, exam_id, prof)
    summary = _build_exam_summary(db, exam)
    questions = db.exec(
        select(Question).where(Question.exam_id == exam_id).order_by(Question.id.asc())
    ).all()
    scripts = db.exec(
        select(Script).where(Script.exam_id == exam_id).order_by(Script.created_at.desc())
    ).all()

    max_marks_total = round(sum(float(q.max_marks) for q in questions), 1)
    script_outs: list[ScriptSummaryOut] = []
    for s in scripts:
        student = db.get(User, s.student_id)
        answers = db.exec(select(Answer).where(Answer.script_id == s.id)).all()
        s_total = round(sum(float(a.final_marks) for a in answers), 1)
        needs_rev = sum(1 for a in answers if (a.ai_json or {}).get("review_flag"))
        script_outs.append(
            ScriptSummaryOut(
                id=s.id,  # type: ignore[arg-type]
                exam_id=s.exam_id,
                student_id=s.student_id,
                student_name=student.name if student else "Unknown",
                student_email=student.email if student else "",
                roll_number=s.roll_number or (student.roll_number if student else None),
                class_name=student.class_name if student else None,
                page_count=s.page_count,
                status=s.status,
                error=s.error,
                total_marks=s_total,
                max_marks=max_marks_total,
                needs_review_answers=needs_rev,
                created_at=s.created_at.isoformat(),
                updated_at=s.updated_at.isoformat(),
                approved_at=s.approved_at.isoformat() if s.approved_at else None,
            )
        )

    return ExamDetailOut(
        **summary.model_dump(),
        questions=[
            QuestionOut(
                id=q.id,  # type: ignore[arg-type]
                exam_id=q.exam_id,
                number=q.number,
                text=q.text,
                max_marks=q.max_marks,
                topics=q.topics,
                expected_answer=q.expected_answer,
                rubric=q.rubric,
                important_concepts=q.important_concepts,
                partial_marking=q.partial_marking,
                subquestions=q.subquestions,
            )
            for q in questions
        ],
        scripts=script_outs,
    )


@router.post("/exams/{exam_id}/extract", response_model=ExamSummaryOut)
def trigger_extract(
    exam_id: int,
    background_tasks: BackgroundTasks,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    exam = _get_owned_exam(db, exam_id, prof)
    has_scripts = db.exec(select(Script).where(Script.exam_id == exam_id)).first()
    if has_scripts:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot re-extract questions after answer scripts have been uploaded.",
        )
    exam.status = "processing"
    exam.error = None
    db.add(exam)
    db.commit()
    db.refresh(exam)
    background_tasks.add_task(run_exam_extraction_job, exam_id)
    return _build_exam_summary(db, exam)


@router.put("/exams/{exam_id}/questions", response_model=list[QuestionOut])
def update_questions(
    exam_id: int,
    payload: QuestionsUpdateRequest,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    exam = _get_owned_exam(db, exam_id, prof)
    has_scripts = db.exec(select(Script).where(Script.exam_id == exam_id)).first()
    if has_scripts:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Questions cannot be edited after answer scripts have been uploaded.",
        )

    old_qs = db.exec(select(Question).where(Question.exam_id == exam_id)).all()
    for oq in old_qs:
        db.delete(oq)
    db.commit()

    created: list[Question] = []
    seen_nums: set[str] = set()
    for q_in in payload.questions:
        norm = q_in.number.strip().upper()
        if norm in seen_nums:
            raise HTTPException(status_code=400, detail=f"Duplicate question number '{q_in.number}'.")
        seen_nums.add(norm)
        q = Question(
            exam_id=exam_id,
            number=q_in.number.strip(),
            text=q_in.text.strip(),
            max_marks=float(q_in.max_marks),
            topics=[t.strip() for t in q_in.topics if t.strip()],
            expected_answer=q_in.expected_answer.strip(),
            rubric=[r.model_dump() for r in q_in.rubric],
            important_concepts=[c.strip() for c in q_in.important_concepts if c.strip()],
            partial_marking=q_in.partial_marking.strip(),
            subquestions=[sq.model_dump() for sq in q_in.subquestions],
        )
        db.add(q)
        created.append(q)

    exam.is_confirmed = False
    exam.status = "ready"
    db.add(exam)
    db.commit()

    out = []
    for q in created:
        db.refresh(q)
        out.append(
            QuestionOut(
                id=q.id,  # type: ignore[arg-type]
                exam_id=q.exam_id,
                number=q.number,
                text=q.text,
                max_marks=q.max_marks,
                topics=q.topics,
                expected_answer=q.expected_answer,
                rubric=q.rubric,
                important_concepts=q.important_concepts,
                partial_marking=q.partial_marking,
                subquestions=q.subquestions,
            )
        )
    return out


@router.post("/exams/{exam_id}/confirm", response_model=ExamSummaryOut)
def confirm_exam(
    exam_id: int,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    exam = _get_owned_exam(db, exam_id, prof)
    if exam.status != "ready":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only ready examinations can be confirmed.",
        )
    questions = db.exec(select(Question).where(Question.exam_id == exam_id)).all()
    if not questions:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Add at least one question before confirming.",
        )
    exam.is_confirmed = True
    db.add(exam)
    db.commit()
    db.refresh(exam)
    return _build_exam_summary(db, exam)


def delete_exam_with_files(db: DBSession, exam: Exam) -> None:
    """Remove an exam, its uploaded files, and any dependent scripts/re-evaluations."""
    scripts = db.exec(select(Script).where(Script.exam_id == exam.id)).all()

    for rel_path in [exam.qp_path, exam.key_path, exam.scheme_path] + [s.path for s in scripts]:
        if rel_path:
            try:
                p = resolve_stored_path(rel_path)
                if p.exists():
                    p.unlink()
            except Exception:
                pass

    script_ids = [s.id for s in scripts if s.id is not None]
    if script_ids:
        reevals = db.exec(
            select(ReevaluationRequest).where(ReevaluationRequest.script_id.in_(script_ids))
        ).all()
        for rr in reevals:
            db.delete(rr)
        db.commit()

    db.delete(exam)
    db.commit()


@router.delete("/exams/{exam_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_exam(
    exam_id: int,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    exam = _get_owned_exam(db, exam_id, prof)
    delete_exam_with_files(db, exam)
    return None


@router.get("/exams/{exam_id}/files/{kind}")
def download_exam_file(
    exam_id: int,
    kind: str,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    # Strictly professor-only — students NEVER have access to answer keys or marking schemes
    exam = _get_owned_exam(db, exam_id, prof)
    rel_map = {
        "qp": exam.qp_path,
        "key": exam.key_path,
        "scheme": exam.scheme_path,
    }
    if kind not in rel_map or not rel_map[kind]:
        raise HTTPException(status_code=404, detail="Document not found.")
    file_path = resolve_stored_path(rel_map[kind])
    return FileResponse(path=str(file_path), filename=file_path.name)


@router.post("/exams/{exam_id}/consistency-check", response_model=ConsistencyCheckResponse)
def run_consistency_check(
    exam_id: int,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    exam = _get_owned_exam(db, exam_id, prof)
    scripts = db.exec(
        select(Script).where(
            Script.exam_id == exam_id,
            Script.status.in_(["needs_review", "approved"]),
        )
    ).all()
    if len(scripts) < 2:
        return ConsistencyCheckResponse(exam_id=exam_id, checked_pairs=0, flags=[])

    script_map = {s.id: s for s in scripts}
    student_map = {s.id: db.get(User, s.student_id) for s in scripts}
    questions = db.exec(select(Question).where(Question.exam_id == exam_id)).all()
    q_map = {q.id: q for q in questions}

    answers = db.exec(select(Answer).where(Answer.script_id.in_(list(script_map.keys())))).all()
    items = []
    ans_lookup: dict[tuple[str, int], Answer] = {}
    for a in answers:
        q = q_map.get(a.question_id)
        if not q:
            continue
        ans_lookup[(q.number, a.script_id)] = a
        items.append(
            {
                "question_number": q.number,
                "question_id": q.id,
                "script_id": a.script_id,
                "marks": float(a.final_marks),
                "max_marks": float(q.max_marks),
                "extracted_answer": (a.ai_json or {}).get("extracted_answer", ""),
            }
        )

    result = ai_check_consistency(items=items)
    flags: list[ConsistencyFlagItem] = []
    for f in result.flags:
        q_obj = next((q for q in questions if q.number == f.question_number), None)
        if not q_obj:
            continue
        ans_a = ans_lookup.get((f.question_number, f.script_a_id))
        ans_b = ans_lookup.get((f.question_number, f.script_b_id))
        if not ans_a or not ans_b:
            continue
        st_a = student_map.get(f.script_a_id)
        st_b = student_map.get(f.script_b_id)
        flags.append(
            ConsistencyFlagItem(
                question_id=q_obj.id,  # type: ignore[arg-type]
                question_number=q_obj.number,
                script_a_id=f.script_a_id,
                student_a_name=st_a.name if st_a else "Student A",
                marks_a=float(ans_a.final_marks),
                script_b_id=f.script_b_id,
                student_b_name=st_b.name if st_b else "Student B",
                marks_b=float(ans_b.final_marks),
                similarity_indication=f.similarity_indication,
                reason=f.reason,
                excerpt_a=((ans_a.ai_json or {}).get("extracted_answer", ""))[:240],
                excerpt_b=((ans_b.ai_json or {}).get("extracted_answer", ""))[:240],
            )
        )

    checked_pairs = len(scripts) * (len(scripts) - 1) // 2 * len(questions)
    return ConsistencyCheckResponse(
        exam_id=exam_id,
        checked_pairs=checked_pairs,
        flags=flags,
    )


@router.get("/exams/{exam_id}/class-analytics", response_model=ExamClassAnalyticsOut)
def get_exam_class_analytics(
    exam_id: int,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    exam = _get_owned_exam(db, exam_id, prof)
    questions = db.exec(
        select(Question).where(Question.exam_id == exam_id).order_by(Question.id.asc())
    ).all()
    q_map = {q.id: q for q in questions if q.id is not None}
    max_exam_marks = round(sum(float(q.max_marks) for q in questions), 1)

    scripts = db.exec(select(Script).where(Script.exam_id == exam_id)).all()

    # Determine enrolled students per class (from subject enrollments if exam belongs to a subject)
    enrolled_by_class: dict[str, set[int]] = {}
    if exam.subject_id is not None:
        enrollments = db.exec(
            select(SubjectStudent).where(SubjectStudent.subject_id == exam.subject_id)
        ).all()
        e_ids = [e.student_id for e in enrollments]
        if e_ids:
            enrolled_students = db.exec(
                select(User).where(User.id.in_(e_ids), User.role == "student")
            ).all()
            for st in enrolled_students:
                cname = st.class_name or "Unassigned"
                enrolled_by_class.setdefault(cname, set()).add(st.id)  # type: ignore[arg-type]

    # Group scripts by student's class
    scripts_by_class: dict[str, list[Script]] = {}
    for s in scripts:
        st = db.get(User, s.student_id)
        cname = (st.class_name if st else None) or "Unassigned"
        scripts_by_class.setdefault(cname, []).append(s)

    all_class_names = sorted(set(enrolled_by_class.keys()) | set(scripts_by_class.keys()))
    class_outs: list[ClassPerformanceOut] = []

    for cname in all_class_names:
        c_scripts = scripts_by_class.get(cname, [])
        evaluated = [s for s in c_scripts if s.status in {"needs_review", "approved"}]
        approved_count = sum(1 for s in c_scripts if s.status == "approved")

        pcts: list[float] = []
        totals: list[float] = []
        topic_stats: dict[str, dict[str, float]] = {}

        for s in evaluated:
            answers = db.exec(select(Answer).where(Answer.script_id == s.id)).all()
            s_total = 0.0
            s_max = 0.0
            for a in answers:
                q = q_map.get(a.question_id)
                if not q:
                    continue
                fm = float(a.final_marks)
                mm = float(q.max_marks)
                s_total += fm
                s_max += mm
                topics = list(q.topics) if q.topics else ["General"]
                for t in topics:
                    bucket = topic_stats.setdefault(t, {"obtained": 0.0, "max": 0.0, "count": 0.0})
                    bucket["obtained"] += fm
                    bucket["max"] += mm
                    bucket["count"] += 1.0
            denom = s_max if s_max > 0 else max_exam_marks
            totals.append(s_total)
            pcts.append(round((s_total / denom) * 100.0, 1) if denom > 0 else 0.0)

        topic_outs: list[ClassTopicWeaknessOut] = []
        for t_name, st_vals in topic_stats.items():
            t_max = st_vals["max"]
            t_obt = st_vals["obtained"]
            t_pct = round((t_obt / t_max) * 100.0, 1) if t_max > 0 else 0.0
            topic_outs.append(
                ClassTopicWeaknessOut(
                    topic=t_name,
                    obtained_marks=round(t_obt, 1),
                    max_marks=round(t_max, 1),
                    percentage=t_pct,
                    classification=classify_topic(t_pct),
                    answer_count=int(st_vals["count"]),
                )
            )
        topic_outs.sort(key=lambda x: x.percentage)
        weak_topics = [t for t in topic_outs if t.classification == "Weak"]

        class_outs.append(
            ClassPerformanceOut(
                class_name=cname,
                enrolled_count=len(enrolled_by_class.get(cname, set())),
                script_count=len(c_scripts),
                evaluated_count=len(evaluated),
                approved_count=approved_count,
                average_marks=round(sum(totals) / len(totals), 1) if totals else 0.0,
                average_percentage=round(sum(pcts) / len(pcts), 1) if pcts else 0.0,
                max_marks=max_exam_marks,
                highest_percentage=max(pcts) if pcts else 0.0,
                lowest_percentage=min(pcts) if pcts else 0.0,
                weak_topics=weak_topics,
                topics=topic_outs,
            )
        )

    return ExamClassAnalyticsOut(
        exam_id=exam_id,
        exam_title=exam.title,
        available_classes=all_class_names,
        classes=class_outs,
    )
