from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session as DBSession, select

from ..ai import (
    generate_practice as ai_generate_practice,
    grade_practice as ai_grade_practice,
    tutor_reply as ai_tutor_reply,
)
from ..auth import require_student
from ..contracts import (
    ChatMessageOut,
    ChatSendRequest,
    ChatSendResponse,
    PracticeAttemptOut,
    PracticeGenerateRequest,
    PracticeQuestionOut,
    PracticeSubmitRequest,
    PracticeSubmitResponse,
    StudentAnswerOut,
    StudentProgressOut,
    StudentResultSummaryOut,
    StudentScriptDetailOut,
    validate_mark_value,
)
from ..db import get_session
from ..models import (
    Answer,
    ChatMessage,
    Exam,
    PracticeAttempt,
    PracticeQuestion,
    Question,
    ReevaluationRequest,
    Script,
    User,
)
from .reevaluations import build_reevaluation_out
from ..services.progress_service import classify_topic, compute_student_progress

router = APIRouter(prefix="/student", tags=["learning"])


def _get_student_approved_script(db: DBSession, script_id: int, student: User) -> tuple[Script, Exam]:
    script = db.get(Script, script_id)
    if not script or script.student_id != student.id or script.status != "approved":
        raise HTTPException(status_code=404, detail="Approved examination result not found.")
    exam = db.get(Exam, script.exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Examination not found.")
    return script, exam


def _weak_topics_for_answer(q: Question, final_marks: float) -> list[str]:
    if q.max_marks <= 0:
        return []
    pct = (final_marks / q.max_marks) * 100.0
    if pct < 60.0:
        return list(q.topics)
    return []


@router.get("/results", response_model=list[StudentResultSummaryOut])
def list_student_results(
    student: User = Depends(require_student),
    db: DBSession = Depends(get_session),
):
    scripts = db.exec(
        select(Script)
        .where(Script.student_id == student.id, Script.status == "approved")
        .order_by(Script.approved_at.desc(), Script.id.desc())
    ).all()
    results: list[StudentResultSummaryOut] = []
    for s in scripts:
        exam = db.get(Exam, s.exam_id)
        if not exam:
            continue
        answers = db.exec(select(Answer).where(Answer.script_id == s.id)).all()
        total = 0.0
        max_total = 0.0
        weak_set: set[str] = set()
        for a in answers:
            q = db.get(Question, a.question_id)
            if not q:
                continue
            total += float(a.final_marks)
            max_total += float(q.max_marks)
            for wt in _weak_topics_for_answer(q, float(a.final_marks)):
                weak_set.add(wt)
        pct = round((total / max_total) * 100.0, 1) if max_total > 0 else 0.0
        results.append(
            StudentResultSummaryOut(
                script_id=s.id,  # type: ignore[arg-type]
                exam_id=exam.id,  # type: ignore[arg-type]
                exam_title=exam.title,
                subject=exam.subject,
                total_marks=round(total, 1),
                max_marks=round(max_total, 1),
                percentage=pct,
                weak_topics=sorted(weak_set),
                approved_at=s.approved_at.isoformat() if s.approved_at else None,
                page_count=s.page_count,
            )
        )
    return results


@router.get("/scripts/{script_id}", response_model=StudentScriptDetailOut)
def get_student_script(
    script_id: int,
    student: User = Depends(require_student),
    db: DBSession = Depends(get_session),
):
    # Strictly sanitized student payload: NO answer keys, NO suggested_marks, NO prompts
    script, exam = _get_student_approved_script(db, script_id, student)
    questions = db.exec(
        select(Question).where(Question.exam_id == exam.id).order_by(Question.id.asc())
    ).all()
    answers = db.exec(select(Answer).where(Answer.script_id == script.id)).all()
    ans_by_q = {a.question_id: a for a in answers}

    out_answers: list[StudentAnswerOut] = []
    total = 0.0
    max_total = 0.0
    weak_set: set[str] = set()
    for q in questions:
        a = ans_by_q.get(q.id)  # type: ignore[arg-type]
        if not a:
            continue
        ai = a.ai_json or {}
        final_m = float(a.final_marks)
        max_m = float(q.max_marks)
        total += final_m
        max_total += max_m
        w_topics = _weak_topics_for_answer(q, final_m)
        weak_set.update(w_topics)
        out_answers.append(
            StudentAnswerOut(
                id=a.id,  # type: ignore[arg-type]
                question_id=q.id,  # type: ignore[arg-type]
                question_number=q.number,
                question_text=q.text,
                max_marks=max_m,
                topics=q.topics,
                extracted_answer=ai.get("extracted_answer", ""),
                page_references=ai.get("page_references", []),
                criterion_marks=ai.get("criterion_marks", []),
                missing_concepts=ai.get("missing_concepts", []),
                final_marks=final_m,
                final_feedback=a.final_feedback,
                weak_topics=w_topics,
            )
        )

    reeval = db.exec(
        select(ReevaluationRequest).where(ReevaluationRequest.script_id == script.id)
    ).first()
    reeval_out = build_reevaluation_out(db, reeval) if reeval else None

    pct = round((total / max_total) * 100.0, 1) if max_total > 0 else 0.0
    return StudentScriptDetailOut(
        script_id=script.id,  # type: ignore[arg-type]
        exam_id=exam.id,  # type: ignore[arg-type]
        exam_title=exam.title,
        subject=exam.subject,
        student_name=student.name,
        roll_number=script.roll_number or student.roll_number,
        page_count=script.page_count,
        total_marks=round(total, 1),
        max_marks=round(max_total, 1),
        percentage=pct,
        weak_topics=sorted(weak_set),
        approved_at=script.approved_at.isoformat() if script.approved_at else None,
        answers=out_answers,
        reevaluation=reeval_out,
    )


@router.get("/scripts/{script_id}/chat", response_model=list[ChatMessageOut])
def get_chat_history(
    script_id: int,
    student: User = Depends(require_student),
    db: DBSession = Depends(get_session),
):
    _get_student_approved_script(db, script_id, student)
    msgs = db.exec(
        select(ChatMessage)
        .where(ChatMessage.script_id == script_id)
        .order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc())
    ).all()
    return [
        ChatMessageOut(
            id=m.id,  # type: ignore[arg-type]
            script_id=m.script_id,
            role=m.role,  # type: ignore[arg-type]
            text=m.text,
            references=m.references or {},
            created_at=m.created_at.isoformat(),
        )
        for m in msgs
    ]


@router.post("/scripts/{script_id}/chat", response_model=ChatSendResponse)
def send_chat_message(
    script_id: int,
    payload: ChatSendRequest,
    student: User = Depends(require_student),
    db: DBSession = Depends(get_session),
):
    script, exam = _get_student_approved_script(db, script_id, student)

    q_obj: Question | None = None
    ans_obj: Answer | None = None
    if payload.question_id is not None:
        q_obj = db.get(Question, payload.question_id)
        if q_obj and q_obj.exam_id == exam.id:
            ans_obj = db.exec(
                select(Answer).where(Answer.script_id == script_id, Answer.question_id == q_obj.id)
            ).first()
        else:
            q_obj = None

    # Fallback: match question context from exam if none provided
    if not q_obj:
        first_ans = db.exec(select(Answer).where(Answer.script_id == script_id)).first()
        if first_ans:
            ans_obj = first_ans
            q_obj = db.get(Question, first_ans.question_id)

    ai_json = (ans_obj.ai_json if ans_obj else {}) or {}
    refs = {}
    if q_obj:
        refs["question_id"] = q_obj.id
        refs["question_number"] = q_obj.number
        refs["topics"] = q_obj.topics
    if payload.selected_text:
        refs["selected_text"] = payload.selected_text

    # Fetch recent chat history
    history_rows = db.exec(
        select(ChatMessage)
        .where(ChatMessage.script_id == script_id)
        .order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc())
    ).all()
    history_ctx = [{"role": m.role, "text": m.text} for m in history_rows[-4:]]

    now = datetime.now(timezone.utc)
    user_msg = ChatMessage(
        script_id=script_id,
        role="student",
        text=payload.message.strip(),
        references=refs,
        created_at=now,
    )
    db.add(user_msg)
    db.commit()
    db.refresh(user_msg)

    try:
        ai_resp = ai_tutor_reply(
            question_text=q_obj.text if q_obj else exam.title,
            topics=q_obj.topics if q_obj else [exam.subject],
            feedback=ans_obj.final_feedback if ans_obj else "",
            student_answer=ai_json.get("extracted_answer", ""),
            missing_concepts=ai_json.get("missing_concepts", []),
            selected_text=payload.selected_text,
            chat_history=history_ctx,
            student_message=payload.message.strip(),
            final_marks=ans_obj.final_marks if ans_obj else None,
            max_marks=q_obj.max_marks if q_obj else None,
            criterion_marks=ai_json.get("criterion_marks", []),
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AI Tutor is temporarily unavailable: {exc}",
        )

    bot_msg = ChatMessage(
        script_id=script_id,
        role="assistant",
        text=ai_resp.reply,
        references=refs,
        created_at=datetime.now(timezone.utc),
    )
    db.add(bot_msg)
    db.commit()
    db.refresh(bot_msg)

    return ChatSendResponse(
        student_message=ChatMessageOut(
            id=user_msg.id,  # type: ignore[arg-type]
            script_id=script_id,
            role="student",
            text=user_msg.text,
            references=user_msg.references or {},
            created_at=user_msg.created_at.isoformat(),
        ),
        assistant_message=ChatMessageOut(
            id=bot_msg.id,  # type: ignore[arg-type]
            script_id=script_id,
            role="assistant",
            text=bot_msg.text,
            references=bot_msg.references or {},
            created_at=bot_msg.created_at.isoformat(),
        ),
        follow_up_suggestions=ai_resp.follow_up_suggestions,
    )


def _serialize_practice_q(db: DBSession, pq: PracticeQuestion) -> PracticeQuestionOut:
    attempts = db.exec(
        select(PracticeAttempt)
        .where(PracticeAttempt.question_id == pq.id)
        .order_by(PracticeAttempt.created_at.desc())
    ).all()
    return PracticeQuestionOut(
        id=pq.id,  # type: ignore[arg-type]
        script_id=pq.script_id,
        topic=pq.topic,
        kind=pq.kind,
        difficulty=pq.difficulty,
        text=pq.text,
        max_marks=pq.max_marks,
        hint=pq.hint,
        created_at=pq.created_at.isoformat(),
        attempts=[
            PracticeAttemptOut(
                id=a.id,  # type: ignore[arg-type]
                answer=a.answer,
                marks=float(a.marks),
                feedback=a.feedback,
                missing_points=list(a.missing_points or []),
                explanation=a.explanation,
                created_at=a.created_at.isoformat(),
            )
            for a in attempts
        ],
    )


@router.get("/scripts/{script_id}/practice", response_model=list[PracticeQuestionOut])
def list_practice_questions(
    script_id: int,
    student: User = Depends(require_student),
    db: DBSession = Depends(get_session),
):
    _get_student_approved_script(db, script_id, student)
    pqs = db.exec(
        select(PracticeQuestion)
        .where(PracticeQuestion.script_id == script_id, PracticeQuestion.student_id == student.id)
        .order_by(PracticeQuestion.created_at.desc())
    ).all()
    return [_serialize_practice_q(db, pq) for pq in pqs]


@router.post("/scripts/{script_id}/practice/generate", response_model=PracticeQuestionOut, status_code=status.HTTP_201_CREATED)
def generate_practice_question(
    script_id: int,
    payload: PracticeGenerateRequest,
    student: User = Depends(require_student),
    db: DBSession = Depends(get_session),
):
    script, exam = _get_student_approved_script(db, script_id, student)

    # Gather missing concepts for this topic from the student's approved answers
    answers = db.exec(select(Answer).where(Answer.script_id == script.id)).all()
    missing_concepts: list[str] = []
    for a in answers:
        q = db.get(Question, a.question_id)
        if not q:
            continue
        if any(t.lower() == payload.topic.lower() for t in (q.topics or [])):
            for mc in (a.ai_json or {}).get("missing_concepts", []):
                if mc not in missing_concepts:
                    missing_concepts.append(mc)

    try:
        generated = ai_generate_practice(
            topic=payload.topic.strip(),
            missing_concepts=missing_concepts,
            difficulty=payload.difficulty,
            kind=payload.kind,
        )
        max_m = validate_mark_value(generated.max_marks, 20.0, "practice max_marks")
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to generate practice question: {exc}",
        )

    pq = PracticeQuestion(
        student_id=student.id,  # type: ignore[arg-type]
        script_id=script_id,
        topic=payload.topic.strip(),
        kind=payload.kind,
        difficulty=payload.difficulty,
        text=generated.text.strip(),
        max_marks=max_m,
        hint=generated.hint.strip(),
        expected_points=list(generated.expected_points),
        created_at=datetime.now(timezone.utc),
    )
    db.add(pq)
    db.commit()
    db.refresh(pq)
    return _serialize_practice_q(db, pq)


@router.post("/practice/{question_id}/submit", response_model=PracticeSubmitResponse)
def submit_practice_answer(
    question_id: int,
    payload: PracticeSubmitRequest,
    student: User = Depends(require_student),
    db: DBSession = Depends(get_session),
):
    pq = db.get(PracticeQuestion, question_id)
    if not pq or pq.student_id != student.id:
        raise HTTPException(status_code=404, detail="Practice question not found.")

    try:
        graded = ai_grade_practice(
            question_text=pq.text,
            expected_points=pq.expected_points or [],
            max_marks=float(pq.max_marks),
            student_answer=payload.answer.strip(),
        )
        valid_marks = validate_mark_value(graded.marks, float(pq.max_marks), "practice marks")
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to grade practice answer: {exc}",
        )

    attempt = PracticeAttempt(
        question_id=pq.id,  # type: ignore[arg-type]
        answer=payload.answer.strip(),
        marks=valid_marks,
        feedback=graded.feedback.strip(),
        missing_points=list(graded.missing_points),
        explanation=graded.explanation.strip(),
        created_at=datetime.now(timezone.utc),
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)

    return PracticeSubmitResponse(
        attempt=PracticeAttemptOut(
            id=attempt.id,  # type: ignore[arg-type]
            answer=attempt.answer,
            marks=float(attempt.marks),
            feedback=attempt.feedback,
            missing_points=list(attempt.missing_points or []),
            explanation=attempt.explanation,
            created_at=attempt.created_at.isoformat(),
        ),
        max_marks=float(pq.max_marks),
        topic=pq.topic,
    )


@router.get("/progress", response_model=StudentProgressOut)
def get_student_progress(
    student: User = Depends(require_student),
    db: DBSession = Depends(get_session),
):
    data = compute_student_progress(db, student.id)  # type: ignore[arg-type]
    return StudentProgressOut(**data)
