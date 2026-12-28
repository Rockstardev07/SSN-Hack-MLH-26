from typing import Any
from sqlmodel import Session as DBSession, select

from ..models import Answer, Exam, PracticeAttempt, PracticeQuestion, Question, Script


def classify_topic(percentage: float) -> str:
    if percentage < 60.0:
        return "Weak"
    if percentage < 80.0:
        return "Developing"
    return "Strong"


def compute_student_progress(db: DBSession, student_id: int) -> dict[str, Any]:
    """Compute official topic-wise progress from APPROVED scripts only.
    Practice scores are kept strictly separate.
    """
    approved_scripts = db.exec(
        select(Script)
        .where(Script.student_id == student_id, Script.status == "approved")
        .order_by(Script.approved_at.asc(), Script.id.asc())
    ).all()

    topic_totals: dict[str, dict[str, Any]] = {}
    exam_scores: list[dict[str, Any]] = []
    missing_concept_items: list[dict[str, Any]] = []

    for script in approved_scripts:
        exam = db.get(Exam, script.exam_id)
        if not exam:
            continue
        answers = db.exec(select(Answer).where(Answer.script_id == script.id)).all()
        s_total = 0.0
        s_max = 0.0
        for ans in answers:
            q = db.get(Question, ans.question_id)
            if not q:
                continue
            final_m = float(ans.final_marks)
            max_m = float(q.max_marks)
            s_total += final_m
            s_max += max_m

            ai_json = ans.ai_json or {}
            missing = ai_json.get("missing_concepts") or []
            if missing:
                missing_concept_items.append(
                    {
                        "script_id": script.id,
                        "exam_title": exam.title,
                        "question_number": q.number,
                        "topics": q.topics,
                        "marks": final_m,
                        "max_marks": max_m,
                        "missing_concepts": missing,
                    }
                )

            topics = q.topics or ["General"]
            for t in topics:
                bucket = topic_totals.setdefault(
                    t,
                    {"obtained": 0.0, "max": 0.0, "count": 0, "missing": set()},
                )
                bucket["obtained"] += final_m
                bucket["max"] += max_m
                bucket["count"] += 1
                for m in missing:
                    bucket["missing"].add(m)

        pct = round((s_total / s_max) * 100.0, 1) if s_max > 0 else 0.0
        exam_scores.append(
            {
                "script_id": script.id,
                "exam_title": exam.title,
                "subject": exam.subject,
                "total_marks": round(s_total, 1),
                "max_marks": round(s_max, 1),
                "percentage": pct,
                "approved_at": script.approved_at.isoformat() if script.approved_at else None,
            }
        )

    topics_out: list[dict[str, Any]] = []
    weak_topics: list[str] = []
    developing_topics: list[str] = []
    strong_topics: list[str] = []

    for topic_name, bucket in sorted(topic_totals.items()):
        pct = round((bucket["obtained"] / bucket["max"]) * 100.0, 1) if bucket["max"] > 0 else 0.0
        cls = classify_topic(pct)
        if cls == "Weak":
            weak_topics.append(topic_name)
        elif cls == "Developing":
            developing_topics.append(topic_name)
        else:
            strong_topics.append(topic_name)
        topics_out.append(
            {
                "topic": topic_name,
                "obtained_marks": round(bucket["obtained"], 1),
                "max_marks": round(bucket["max"], 1),
                "percentage": pct,
                "classification": cls,
                "question_count": bucket["count"],
                "missing_concepts": sorted(bucket["missing"]),
            }
        )

    # Practice scores — STRICTLY separate from official exam marks
    practice_questions = db.exec(
        select(PracticeQuestion).where(PracticeQuestion.student_id == student_id)
    ).all()
    pq_map = {pq.id: pq for pq in practice_questions}
    practice_scores: list[dict[str, Any]] = []
    p_total_marks = 0.0
    p_total_max = 0.0
    if pq_map:
        attempts = db.exec(
            select(PracticeAttempt)
            .where(PracticeAttempt.question_id.in_(list(pq_map.keys())))
            .order_by(PracticeAttempt.created_at.asc())
        ).all()
        for att in attempts:
            pq = pq_map.get(att.question_id)
            if not pq:
                continue
            pct = round((att.marks / pq.max_marks) * 100.0, 1) if pq.max_marks > 0 else 0.0
            p_total_marks += float(att.marks)
            p_total_max += float(pq.max_marks)
            practice_scores.append(
                {
                    "attempt_id": att.id,
                    "question_id": pq.id,
                    "topic": pq.topic,
                    "kind": pq.kind,
                    "difficulty": pq.difficulty,
                    "marks": round(float(att.marks), 1),
                    "max_marks": round(float(pq.max_marks), 1),
                    "percentage": pct,
                    "created_at": att.created_at.isoformat(),
                }
            )

    avg_exam = (
        round(sum(e["percentage"] for e in exam_scores) / len(exam_scores), 1)
        if exam_scores
        else 0.0
    )
    avg_practice = round((p_total_marks / p_total_max) * 100.0, 1) if p_total_max > 0 else 0.0

    return {
        "total_exams": len(exam_scores),
        "average_percentage": avg_exam,
        "topics": topics_out,
        "weak_topics": weak_topics,
        "developing_topics": developing_topics,
        "strong_topics": strong_topics,
        "exam_scores": exam_scores,
        "practice_scores": practice_scores,
        "practice_summary": {
            "total_questions": len(practice_questions),
            "total_attempts": len(practice_scores),
            "average_percentage": avg_practice,
            "note": "Practice scores are tracked separately and never alter official examination marks.",
        },
        "missing_concept_items": missing_concept_items,
    }
