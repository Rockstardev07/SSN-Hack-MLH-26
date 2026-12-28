"""Contract verification script: ensures Pydantic schemas, AI interfaces, and mark validators stay synchronized."""
from app.ai import stub, live
from app.ai.types import (
    ExamExtractionResult,
    ScriptEvaluationResult,
    TutorReplyResult,
    PracticeGenerationResult,
    PracticeGradingResult,
    ConsistencyCheckResult,
)
from app.contracts import validate_mark_value

REQUIRED_AI_FUNCS = [
    "extract_exam",
    "evaluate_script",
    "tutor_reply",
    "generate_practice",
    "grade_practice",
    "check_consistency",
]


def main():
    for fn in REQUIRED_AI_FUNCS:
        assert hasattr(stub, fn), f"stub missing {fn}"
        assert hasattr(live, fn), f"live missing {fn}"

    # Verify mark validation rules
    assert validate_mark_value(3.5, 5.0) == 3.5
    assert validate_mark_value(0.0, 5.0) == 0.0
    assert validate_mark_value(5.0, 5.0) == 5.0
    for bad in (-0.5, 5.5, 3.2, 3.75):
        try:
            validate_mark_value(bad, 5.0)
            raise AssertionError(f"Should have rejected invalid mark {bad}")
        except ValueError:
            pass

    # Verify stub returns valid Pydantic models
    ex = stub.extract_exam(title="DBMS", subject="DBMS")
    assert isinstance(ex, ExamExtractionResult) and len(ex.questions) >= 1

    ev = stub.evaluate_script(
        questions=[q.model_dump() for q in ex.questions],
        page_images_b64=[],
        page_texts=["Q1\nNormalization reduces redundancy and anomalies.\nQ2\nBLANK"],
    )
    assert isinstance(ev, ScriptEvaluationResult)
    q2 = next(a for a in ev.answers if a.question_number == "Q2")
    assert q2.is_blank and q2.suggested_marks == 0.0 and q2.review_flag

    tr = stub.tutor_reply(
        question_text="Explain 2NF",
        topics=["Second Normal Form (2NF)"],
        feedback="Missing partial dependency and example.",
        student_answer="2NF removes redundancy.",
        missing_concepts=["Partial dependency"],
        selected_text="Partial dependency is not clearly described",
        chat_history=[],
        student_message="What did I misunderstand?",
    )
    assert isinstance(tr, TutorReplyResult) and len(tr.reply) > 20

    pq = stub.generate_practice(
        topic="Second Normal Form (2NF)",
        missing_concepts=["Partial dependency"],
        difficulty="medium",
        kind="application",
    )
    assert isinstance(pq, PracticeGenerationResult)

    pg = stub.grade_practice(
        question_text=pq.text,
        expected_points=pq.expected_points,
        max_marks=pq.max_marks,
        student_answer="ProductID -> ProductName is a partial dependency; decompose into Products and OrderItems.",
    )
    assert isinstance(pg, PracticeGradingResult)

    cc = stub.check_consistency(items=[])
    assert isinstance(cc, ConsistencyCheckResult)

    print("ALL CONTRACT CHECKS PASSED")


if __name__ == "__main__":
    main()
