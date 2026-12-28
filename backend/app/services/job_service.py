from datetime import datetime, timezone
from sqlmodel import Session as DBSession, select

from ..ai import extract_exam as ai_extract_exam, evaluate_script as ai_evaluate_script
from ..contracts import validate_mark_value
from ..db import engine
from ..models import Answer, Exam, Question, Script
from .file_service import resolve_stored_path
from .pdf_service import extract_text_from_document, get_page_count, render_all_pages_b64


def run_exam_extraction_job(exam_id: int) -> None:
    """Background task to extract questions, expected answers, and rubrics via AI."""
    with DBSession(engine) as db:
        exam = db.get(Exam, exam_id)
        if not exam:
            return
        try:
            exam.status = "processing"
            exam.error = None
            db.add(exam)
            db.commit()

            qp_text, key_text, scheme_text = "", "", ""
            qp_imgs, key_imgs, scheme_imgs = [], [], []

            if exam.qp_path:
                qp_file = resolve_stored_path(exam.qp_path)
                qp_text, _ = extract_text_from_document(qp_file)
                qp_imgs = render_all_pages_b64(qp_file, dpi=110, max_pages=8)

            if exam.key_path:
                key_file = resolve_stored_path(exam.key_path)
                key_text, _ = extract_text_from_document(key_file)
                key_imgs = render_all_pages_b64(key_file, dpi=110, max_pages=6)

            if exam.scheme_path:
                scheme_file = resolve_stored_path(exam.scheme_path)
                scheme_text, _ = extract_text_from_document(scheme_file)
                scheme_imgs = render_all_pages_b64(scheme_file, dpi=110, max_pages=6)

            result = ai_extract_exam(
                title=exam.title,
                subject=exam.subject,
                qp_text=qp_text,
                key_text=key_text,
                scheme_text=scheme_text,
                qp_images_b64=qp_imgs,
                key_images_b64=key_imgs,
                scheme_images_b64=scheme_imgs,
            )

            # Strictly validate extracted marks before storing
            for q in result.questions:
                validate_mark_value(q.max_marks, 1000.0, f"Question {q.number} max_marks")
                if q.max_marks <= 0:
                    raise ValueError(f"Question {q.number} must have positive max_marks.")
                for r in q.rubric:
                    validate_mark_value(r.max_marks, q.max_marks, f"Rubric criterion '{r.criterion}'")

            # Replace existing questions only if no scripts exist
            existing_scripts = db.exec(select(Script).where(Script.exam_id == exam_id)).first()
            if existing_scripts:
                raise RuntimeError("Cannot overwrite questions after answer scripts have been uploaded.")

            old_qs = db.exec(select(Question).where(Question.exam_id == exam_id)).all()
            for oq in old_qs:
                db.delete(oq)
            db.commit()

            for q in result.questions:
                db.add(
                    Question(
                        exam_id=exam.id,  # type: ignore[arg-type]
                        number=q.number.strip(),
                        text=q.text.strip(),
                        max_marks=float(q.max_marks),
                        topics=list(q.topics),
                        expected_answer=q.expected_answer.strip(),
                        rubric=[r.model_dump() for r in q.rubric],
                        important_concepts=list(q.important_concepts),
                        partial_marking=q.partial_marking.strip(),
                        subquestions=[sq.model_dump() for sq in q.subquestions],
                    )
                )

            exam.status = "ready"
            exam.is_confirmed = False
            exam.error = None
            db.add(exam)
            db.commit()
        except Exception as exc:
            db.rollback()
            exam = db.get(Exam, exam_id)
            if exam:
                exam.status = "failed"
                exam.error = str(exc)[:1000]
                db.add(exam)
                db.commit()


def run_script_evaluation_job(script_id: int) -> None:
    """Background task to render PDF pages, evaluate handwriting via AI, and validate marks strictly."""
    with DBSession(engine) as db:
        script = db.get(Script, script_id)
        if not script or script.status == "approved":
            return
        try:
            script.status = "processing"
            script.error = None
            script.updated_at = datetime.now(timezone.utc)
            db.add(script)
            db.commit()

            script_path = resolve_stored_path(script.path)
            page_count = get_page_count(script_path)
            script.page_count = page_count
            db.add(script)
            db.commit()

            questions = db.exec(
                select(Question)
                .where(Question.exam_id == script.exam_id)
                .order_by(Question.id.asc())
            ).all()
            if not questions:
                raise RuntimeError("No confirmed questions found for this examination.")

            _, page_texts = extract_text_from_document(script_path)
            page_images_b64 = render_all_pages_b64(script_path, dpi=100, max_pages=15)

            q_payload = [
                {
                    "number": q.number,
                    "text": q.text,
                    "max_marks": q.max_marks,
                    "topics": q.topics,
                    "expected_answer": q.expected_answer,
                    "rubric": q.rubric,
                    "important_concepts": q.important_concepts,
                    "partial_marking": q.partial_marking,
                }
                for q in questions
            ]

            eval_result = ai_evaluate_script(
                questions=q_payload,
                page_images_b64=page_images_b64,
                page_texts=page_texts,
            )

            # Map AI answers by normalized question number
            by_num = {
                a.question_number.strip().upper().replace(" ", ""): a
                for a in eval_result.answers
            }

            # Strictly validate ALL marks BEFORE writing any answers (never clamp silently!)
            validated_rows: list[tuple[Question, dict]] = []
            for q in questions:
                norm_num = q.number.strip().upper().replace(" ", "")
                ev = by_num.get(norm_num)
                if not ev:
                    # Missing question in AI output -> treat as blank & flag for review
                    validated_rows.append(
                        (
                            q,
                            {
                                "suggested_marks": 0.0,
                                "feedback": "No matching answer was detected for this question. Flagged for manual professor review.",
                                "ai_json": {
                                    "extracted_answer": "",
                                    "criterion_marks": [],
                                    "missing_concepts": list(q.important_concepts),
                                    "confidence_score": 0.5,
                                    "confidence_hint": "low",
                                    "ocr_uncertain": False,
                                    "is_blank": True,
                                    "review_flag": True,
                                    "review_reason": "Question not mapped by AI output; manual check required.",
                                    "page_references": [],
                                },
                            },
                        )
                    )
                    continue

                if ev.is_blank:
                    # Enforce rule: blank answer must be 0.0 and flagged for review
                    if abs(ev.suggested_marks) > 1e-6:
                        raise ValueError(
                            f"Invalid AI output for {q.number}: blank answer received {ev.suggested_marks} instead of 0."
                        )
                    valid_marks = 0.0
                    review_flag = True
                    review_reason = ev.review_reason or "Blank answer — confirm 0 marks."
                else:
                    valid_marks = validate_mark_value(
                        ev.suggested_marks, q.max_marks, f"{q.number} suggested_marks"
                    )
                    # Validate criterion-level marks too
                    for cm in ev.criterion_marks:
                        validate_mark_value(
                            cm.awarded_marks, cm.max_marks, f"{q.number} criterion '{cm.criterion}'"
                        )
                    review_flag = bool(ev.review_flag or ev.ocr_uncertain)
                    review_reason = ev.review_reason

                validated_rows.append(
                    (
                        q,
                        {
                            "suggested_marks": valid_marks,
                            "feedback": ev.feedback.strip(),
                            "ai_json": {
                                "extracted_answer": ev.extracted_answer,
                                "criterion_marks": [c.model_dump() for c in ev.criterion_marks],
                                "missing_concepts": list(ev.missing_concepts),
                                "confidence_score": round(float(ev.confidence_score), 2),
                                "confidence_hint": ev.confidence_hint,
                                "ocr_uncertain": bool(ev.ocr_uncertain),
                                "is_blank": bool(ev.is_blank),
                                "review_flag": review_flag,
                                "review_reason": review_reason,
                                "page_references": [
                                    p for p in ev.page_references if 1 <= p <= max(1, page_count)
                                ],
                            },
                        },
                    )
                )

            # Persist answers: separate suggested vs final (copied initially, still unapproved)
            existing_answers = db.exec(select(Answer).where(Answer.script_id == script_id)).all()
            existing_map = {a.question_id: a for a in existing_answers}

            for q, payload in validated_rows:
                ans = existing_map.get(q.id)  # type: ignore[arg-type]
                if ans:
                    ans.ai_json = payload["ai_json"]
                    ans.suggested_marks = payload["suggested_marks"]
                    ans.suggested_feedback = payload["feedback"]
                    ans.final_marks = payload["suggested_marks"]
                    ans.final_feedback = payload["feedback"]
                    ans.review_status = "needs_review"
                    db.add(ans)
                else:
                    db.add(
                        Answer(
                            script_id=script.id,  # type: ignore[arg-type]
                            question_id=q.id,  # type: ignore[arg-type]
                            ai_json=payload["ai_json"],
                            suggested_marks=payload["suggested_marks"],
                            suggested_feedback=payload["feedback"],
                            final_marks=payload["suggested_marks"],
                            final_feedback=payload["feedback"],
                            review_status="needs_review",
                        )
                    )

            script.status = "needs_review"
            script.error = None
            script.updated_at = datetime.now(timezone.utc)
            db.add(script)
            db.commit()
        except Exception as exc:
            db.rollback()
            script = db.get(Script, script_id)
            if script and script.status != "approved":
                script.status = "failed"
                script.error = str(exc)[:1000]
                script.updated_at = datetime.now(timezone.utc)
                db.add(script)
                db.commit()
