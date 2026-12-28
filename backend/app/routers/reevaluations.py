from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlmodel import Session as DBSession, select

from ..auth import get_current_user, require_professor, require_student
from ..contracts import (
    ReevaluationCreateRequest,
    ReevaluationItemOut,
    ReevaluationRequestOut,
    ReevaluationResolveRequest,
    validate_mark_value,
)
from ..db import get_session
from ..models import (
    Answer,
    Audit,
    Exam,
    Question,
    ReevaluationItem,
    ReevaluationRequest,
    Script,
    User,
)

router = APIRouter(tags=["reevaluations"])


def build_reevaluation_out(db: DBSession, req: ReevaluationRequest) -> ReevaluationRequestOut:
    script = db.get(Script, req.script_id)
    exam = db.get(Exam, script.exam_id) if script else None
    student = db.get(User, req.student_id)
    items = db.exec(
        select(ReevaluationItem).where(ReevaluationItem.request_id == req.id).order_by(ReevaluationItem.id.asc())
    ).all()

    out_items: list[ReevaluationItemOut] = []
    for it in items:
        ans = db.get(Answer, it.answer_id)
        q = db.get(Question, ans.question_id) if ans else None
        ai = (ans.ai_json or {}) if ans else {}
        out_items.append(
            ReevaluationItemOut(
                id=it.id,  # type: ignore[arg-type]
                answer_id=it.answer_id,
                question_id=q.id if q else 0,  # type: ignore[arg-type]
                question_number=q.number if q else "?",
                question_text=q.text if q else "",
                max_marks=float(q.max_marks) if q else 0.0,
                extracted_answer=ai.get("extracted_answer", ""),
                student_reason=it.student_reason,
                old_marks=float(it.old_marks),
                new_marks=float(it.new_marks) if it.new_marks is not None else None,
                faculty_explanation=it.faculty_explanation,
                status=it.status,
            )
        )

    return ReevaluationRequestOut(
        id=req.id,  # type: ignore[arg-type]
        script_id=req.script_id,
        exam_id=exam.id if exam else 0,  # type: ignore[arg-type]
        exam_title=exam.title if exam else "Exam",
        subject=exam.subject if exam else "",
        student_id=req.student_id,
        student_name=student.name if student else "Student",
        roll_number=(script.roll_number if script else None) or (student.roll_number if student else None),
        status=req.status,
        created_at=req.created_at.isoformat(),
        resolved_at=req.resolved_at.isoformat() if req.resolved_at else None,
        items=out_items,
    )


@router.post("/scripts/{script_id}/reevaluation", response_model=ReevaluationRequestOut, status_code=status.HTTP_201_CREATED)
def create_reevaluation_request(
    script_id: int,
    payload: ReevaluationCreateRequest,
    student: User = Depends(require_student),
    db: DBSession = Depends(get_session),
):
    script = db.get(Script, script_id)
    if not script or script.student_id != student.id or script.status != "approved":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Approved examination script not found.",
        )

    existing = db.exec(
        select(ReevaluationRequest).where(ReevaluationRequest.script_id == script_id)
    ).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Re-evaluation has already been requested for this script. Each script can only be re-evaluated once.",
        )

    seen_answers: set[int] = set()
    validated_items: list[tuple[Answer, str]] = []
    for item in payload.items:
        if item.answer_id in seen_answers:
            continue
        seen_answers.add(item.answer_id)
        reason = item.reason.strip()
        if not reason:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please provide a reason for every question selected for re-evaluation.",
            )
        ans = db.get(Answer, item.answer_id)
        if not ans or ans.script_id != script_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Answer {item.answer_id} does not belong to this script.",
            )
        validated_items.append((ans, reason))

    if not validated_items:
        raise HTTPException(status_code=400, detail="Select at least one question for re-evaluation.")

    req = ReevaluationRequest(
        script_id=script_id,
        student_id=student.id,  # type: ignore[arg-type]
        status="pending",
        created_at=datetime.now(timezone.utc),
    )
    db.add(req)
    db.commit()
    db.refresh(req)

    for ans, reason in validated_items:
        db.add(
            ReevaluationItem(
                request_id=req.id,  # type: ignore[arg-type]
                answer_id=ans.id,  # type: ignore[arg-type]
                student_reason=reason,
                old_marks=float(ans.final_marks),
                status="pending",
            )
        )
    db.commit()
    return build_reevaluation_out(db, req)


@router.get("/scripts/{script_id}/reevaluation", response_model=Optional[ReevaluationRequestOut])
def get_script_reevaluation(
    script_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_session),
):
    script = db.get(Script, script_id)
    if not script:
        raise HTTPException(status_code=404, detail="Script not found.")
    if user.role == "student":
        if script.student_id != user.id or script.status != "approved":
            raise HTTPException(status_code=404, detail="Script not found.")
    else:
        exam = db.get(Exam, script.exam_id)
        if not exam or exam.professor_id != user.id:
            raise HTTPException(status_code=404, detail="Script not found.")

    req = db.exec(
        select(ReevaluationRequest).where(ReevaluationRequest.script_id == script_id)
    ).first()
    if not req:
        return None
    return build_reevaluation_out(db, req)


@router.get("/reevaluations", response_model=list[ReevaluationRequestOut])
def list_professor_reevaluations(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    exams = db.exec(select(Exam).where(Exam.professor_id == prof.id)).all()
    exam_ids = [e.id for e in exams if e.id is not None]
    if not exam_ids:
        return []
    scripts = db.exec(select(Script).where(Script.exam_id.in_(exam_ids))).all()
    script_ids = [s.id for s in scripts if s.id is not None]
    if not script_ids:
        return []

    stmt = select(ReevaluationRequest).where(ReevaluationRequest.script_id.in_(script_ids))
    if status_filter in {"pending", "resolved"}:
        stmt = stmt.where(ReevaluationRequest.status == status_filter)
    reqs = db.exec(stmt.order_by(ReevaluationRequest.created_at.desc())).all()
    return [build_reevaluation_out(db, r) for r in reqs]


@router.post("/reevaluations/{request_id}/resolve", response_model=ReevaluationRequestOut)
def resolve_reevaluation(
    request_id: int,
    payload: ReevaluationResolveRequest,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    req = db.get(ReevaluationRequest, request_id)
    if not req:
        raise HTTPException(status_code=404, detail="Re-evaluation request not found.")
    script = db.get(Script, req.script_id)
    exam = db.get(Exam, script.exam_id) if script else None
    if not script or not exam or exam.professor_id != prof.id:
        raise HTTPException(status_code=404, detail="Re-evaluation request not found.")
    if req.status == "resolved":
        raise HTTPException(status_code=409, detail="This re-evaluation request has already been resolved.")

    db_items = db.exec(
        select(ReevaluationItem).where(ReevaluationItem.request_id == req.id)
    ).all()
    item_map = {it.id: it for it in db_items if it.id is not None}

    resolved_map = {ri.item_id: ri for ri in payload.items}
    missing = [iid for iid in item_map if iid not in resolved_map]
    if missing:
        raise HTTPException(
            status_code=400,
            detail="Please provide a decision for every requested question before resolving.",
        )

    # Validate all marks and explanations strictly before mutating DB
    updates: list[tuple[ReevaluationItem, Answer, float, str]] = []
    for iid, item in item_map.items():
        ri = resolved_map[iid]
        ans = db.get(Answer, item.answer_id)
        q = db.get(Question, ans.question_id) if ans else None
        if not ans or not q:
            raise HTTPException(status_code=400, detail=f"Answer missing for item {iid}.")
        new_marks = validate_mark_value(ri.new_marks, float(q.max_marks), f"{q.number} re-evaluation marks")
        explanation = ri.faculty_explanation.strip()
        if abs(new_marks - float(item.old_marks)) < 1e-6 and not explanation:
            raise HTTPException(
                status_code=400,
                detail=f"Please provide an explanation for {q.number} explaining why marks were not changed.",
            )
        updates.append((item, ans, new_marks, explanation))

    now = datetime.now(timezone.utc)
    for item, ans, new_marks, explanation in updates:
        old_marks = float(ans.final_marks)
        old_feedback = ans.final_feedback
        marks_changed = abs(new_marks - old_marks) > 1e-6

        if marks_changed:
            ans.final_marks = new_marks
            db.add(ans)

        audit_reason = (
            f"Re-evaluation: {explanation}" if explanation else "Re-evaluation marks updated"
        )
        db.add(
            Audit(
                answer_id=ans.id,  # type: ignore[arg-type]
                user_id=prof.id,  # type: ignore[arg-type]
                old_marks=old_marks,
                new_marks=new_marks,
                old_feedback=old_feedback,
                new_feedback=old_feedback,
                reason=audit_reason,
                created_at=now,
            )
        )

        item.new_marks = new_marks
        item.faculty_explanation = explanation or "Marks updated upon re-evaluation."
        item.status = "resolved"
        db.add(item)

    req.status = "resolved"
    req.resolved_at = now
    req.resolved_by = prof.id
    db.add(req)

    script.updated_at = now
    db.add(script)
    db.commit()
    return build_reevaluation_out(db, req)
