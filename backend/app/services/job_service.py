import hashlib
import logging
from datetime import datetime, timezone
from pathlib import Path
from sqlmodel import Session as DBSession, select

from ..ai import (
    evaluate_script as ai_evaluate_script,
    extract_exam as ai_extract_exam,
)
from ..contracts import validate_mark_value
from ..db import engine
from ..models import Answer, Exam, Question, Script
from .file_service import resolve_stored_path
from .pdf_service import (
    extract_text_from_document,
    get_page_count,
    render_all_pages_b64,
    render_pages_for_ai,
)

logger = logging.getLogger("uvicorn.error")

_CALC_KEYWORDS = (
    "calculate", "compute", "solve", "derive", "matrix", "hex", "binary",
    "modulo", "mod ", "equation", "numerical", "aes", "rsa", "mixcolumns",
    "xor", "crc", "subnet", "probability", "integral", "formula", "bytes",
)
_COMPLEX_KEYWORDS = _CALC_KEYWORDS + ("diagram", "draw", "plot", "table", "circuit", "algorithm")


def _file_fingerprint(rel_path: str | None) -> str:
    if not rel_path:
        return "none"
    p: Path = resolve_stored_path(rel_path)
    if not p.exists():
        return f"missing:{rel_path}"
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()[:16]


def _exam_source_hash(exam: Exam) -> str:
    raw = "|".join([
        _file_fingerprint(exam.qp_path),
        _file_fingerprint(exam.key_path),
        _file_fingerprint(exam.scheme_path),
    ])
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]


def _is_calculation_question(q: Question) -> bool:
    blob = f"{q.text} {q.expected_answer}".lower()
    return any(kw in blob for kw in _CALC_KEYWORDS)


def _is_complex_or_long(q: Question) -> bool:
    if float(q.max_marks) >= 5.0 or len(q.rubric or []) >= 4:
        return True
    blob = f"{q.text} {q.expected_answer}".lower()
    return any(kw in blob for kw in _COMPLEX_KEYWORDS)


def run_exam_extraction_job(exam_id: int) -> None:
    """Background task to extract questions, expected answers, and rubrics via AI.
    Never holds a DB connection open during Gemini calls.
    """
    try:
        with DBSession(engine) as db:
            exam = db.get(Exam, exam_id)
            if not exam:
                return
            current_hash = _exam_source_hash(exam)
            existing_qs = db.exec(select(Question).where(Question.exam_id == exam_id)).all()
            if exam.source_hash == current_hash and existing_qs:
                logger.info("Exam %d: source unchanged, reusing %d saved questions", exam_id, len(existing_qs))
                exam.status = "ready"
                exam.error = None
                db.add(exam)
                db.commit()
                return

            exam.status = "processing"
            exam.error = None
            db.add(exam)
            db.commit()

            exam_title = exam.title
            exam_subject = exam.subject
            qp_path, key_path, scheme_path = exam.qp_path, exam.key_path, exam.scheme_path

        qp_text, key_text, scheme_text = "", "", ""
        qp_imgs, key_imgs, scheme_imgs = [], [], []

        if qp_path:
            qp_file = resolve_stored_path(qp_path)
            qp_text, _ = extract_text_from_document(qp_file)
            if len(qp_text.strip()) < 80:
                qp_imgs = render_all_pages_b64(qp_file, dpi=100, max_pages=8)

        if key_path:
            key_file = resolve_stored_path(key_path)
            key_text, _ = extract_text_from_document(key_file)
            if len(key_text.strip()) < 80:
                key_imgs = render_all_pages_b64(key_file, dpi=100, max_pages=10)

        if scheme_path:
            scheme_file = resolve_stored_path(scheme_path)
            scheme_text, _ = extract_text_from_document(scheme_file)
            if len(scheme_text.strip()) < 80:
                scheme_imgs = render_all_pages_b64(scheme_file, dpi=100, max_pages=6)

        result = ai_extract_exam(
            title=exam_title,
            subject=exam_subject,
            qp_text=qp_text,
            key_text=key_text,
            scheme_text=scheme_text,
            qp_images_b64=qp_imgs,
            key_images_b64=key_imgs,
            scheme_images_b64=scheme_imgs,
        )

        for q in result.questions:
            validate_mark_value(q.max_marks, 1000.0, f"Question {q.number} max_marks")
            if q.max_marks <= 0:
                raise ValueError(f"Question {q.number} must have positive max_marks.")
            for r in q.rubric:
                validate_mark_value(r.max_marks, q.max_marks, f"Rubric criterion '{r.criterion}'")

        with DBSession(engine) as db:
            exam = db.get(Exam, exam_id)
            if not exam:
                return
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
            exam.source_hash = current_hash
            exam.error = None
            db.add(exam)
            db.commit()
    except Exception as exc:
        logger.exception("Exam %d extraction failed: %s", exam_id, exc)
        with DBSession(engine) as fresh_db:
            failed_exam = fresh_db.get(Exam, exam_id)
            if failed_exam:
                failed_exam.status = "failed"
                failed_exam.error = str(exc)[:1000]
                fresh_db.add(failed_exam)
                fresh_db.commit()


def _norm_qnum(num: str) -> str:
    return num.strip().upper().replace(" ", "")


def _validate_eval(q: Question, ev) -> tuple[float, bool, str]:
    if ev.is_blank:
        if abs(ev.suggested_marks) > 1e-6:
            raise ValueError(
                f"Invalid AI output for {q.number}: blank answer received {ev.suggested_marks} instead of 0."
            )
        return 0.0, True, ev.review_reason or "Blank answer — confirm 0 marks."
    valid_marks = validate_mark_value(ev.suggested_marks, q.max_marks, f"{q.number} suggested_marks")
    for cm in ev.criterion_marks:
        validate_mark_value(cm.awarded_marks, cm.max_marks, f"{q.number} criterion '{cm.criterion}'")
    return valid_marks, bool(ev.review_flag or ev.ocr_uncertain), ev.review_reason


def _persist_answer(
    ans_id: int,
    ev,
    valid_marks: float,
    review_flag: bool,
    review_reason: str,
    refs: list[int],
    page_count: int,
    prior_transcript: str,
    prior_ocr: bool,
) -> None:
    merged_refs = sorted({p for p in (refs + list(ev.page_references or [])) if 1 <= p <= max(1, page_count)})
    feedback_text = ev.feedback.strip()
    with DBSession(engine) as fresh_db:
        ans = fresh_db.get(Answer, ans_id)
        if not ans:
            raise RuntimeError(f"Answer {ans_id} not found during save.")
        ai_state = dict(ans.ai_json or {})
        ai_state.update(
            {
                "extracted_answer": ev.extracted_answer or prior_transcript,
                "criterion_marks": [c.model_dump() for c in ev.criterion_marks],
                "missing_concepts": list(ev.missing_concepts),
                "confidence_score": round(float(ev.confidence_score), 2),
                "confidence_hint": ev.confidence_hint,
                "ocr_uncertain": bool(ev.ocr_uncertain or prior_ocr),
                "is_blank": bool(ev.is_blank),
                "review_flag": review_flag,
                "review_reason": review_reason,
                "page_references": merged_refs,
                "transcription_done": True,
                "graded": True,
            }
        )
        ans.ai_json = ai_state
        ans.suggested_marks = valid_marks
        ans.suggested_feedback = feedback_text
        ans.final_marks = valid_marks
        ans.final_feedback = feedback_text
        ans.review_status = "needs_review"
        fresh_db.add(ans)
        fresh_db.commit()


def run_script_evaluation_job(script_id: int, resume_only: bool = False) -> None:
    """Evaluate the whole script in ONE Gemini call (skipping blank pages & cropping margins),
    using short-lived DB sessions so idle SSL connections never drop during AI calls.
    """
    try:
        with DBSession(engine) as db:
            script = db.get(Script, script_id)
            if not script or script.status == "approved":
                return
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
                select(Question).where(Question.exam_id == script.exam_id).order_by(Question.id.asc())
            ).all()
            if not questions:
                raise RuntimeError("No confirmed questions found for this examination.")

            q_list_objs = list(questions)
            q_payloads = [
                {
                    "number": q.number,
                    "text": q.text,
                    "max_marks": q.max_marks,
                    "topics": list(q.topics or []),
                    "expected_answer": q.expected_answer,
                    "rubric": list(q.rubric or []),
                    "important_concepts": list(q.important_concepts or []),
                    "partial_marking": q.partial_marking,
                }
                for q in q_list_objs
            ]

        _, page_texts = extract_text_from_document(script_path)
        rendered_pages = render_pages_for_ai(
            script_path, dpi=100, max_pages=20, page_texts=page_texts
        )
        page_numbers = [pno for pno, _ in rendered_pages]
        page_images_b64 = [b64 for _, b64 in rendered_pages]

        logger.info(
            "Script %d: evaluating whole script in 1 call (%d non-blank pages of %d total, %d questions)",
            script_id,
            len(rendered_pages),
            page_count,
            len(q_payloads),
        )

        eval_result = ai_evaluate_script(
            questions=q_payloads,
            page_images_b64=page_images_b64,
            page_texts=page_texts,
            page_numbers=page_numbers,
        )

        by_num = {_norm_qnum(a.question_number): a for a in eval_result.answers}
        validated_rows: list[tuple[int, dict]] = []

        for q in q_list_objs:
            if q.id is None:
                continue
            ev = by_num.get(_norm_qnum(q.number))
            if not ev:
                validated_rows.append(
                    (
                        q.id,
                        {
                            "suggested_marks": 0.0,
                            "feedback": "No matching answer was detected for this question. Flagged for manual professor review.",
                            "ai_json": {
                                "extracted_answer": "",
                                "criterion_marks": [],
                                "missing_concepts": list(q.important_concepts or []),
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

            valid_marks, review_flag, review_reason = _validate_eval(q, ev)
            validated_rows.append(
                (
                    q.id,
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

        with DBSession(engine) as fresh_db:
            script = fresh_db.get(Script, script_id)
            if not script or script.status == "approved":
                return
            existing_answers = fresh_db.exec(select(Answer).where(Answer.script_id == script_id)).all()
            existing_map = {a.question_id: a for a in existing_answers}

            for q_id, payload in validated_rows:
                ans = existing_map.get(q_id)
                if ans:
                    ans.ai_json = payload["ai_json"]
                    ans.suggested_marks = payload["suggested_marks"]
                    ans.suggested_feedback = payload["feedback"]
                    ans.final_marks = payload["suggested_marks"]
                    ans.final_feedback = payload["feedback"]
                    ans.review_status = "needs_review"
                    fresh_db.add(ans)
                else:
                    fresh_db.add(
                        Answer(
                            script_id=script.id,  # type: ignore[arg-type]
                            question_id=q_id,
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
            fresh_db.add(script)
            fresh_db.commit()
    except Exception as exc:
        logger.exception("Script %d evaluation failed: %s", script_id, exc)
        with DBSession(engine) as fresh_db:
            failed_script = fresh_db.get(Script, script_id)
            if failed_script and failed_script.status != "approved":
                failed_script.status = "failed"
                failed_script.error = str(exc)[:1000]
                failed_script.updated_at = datetime.now(timezone.utc)
                fresh_db.add(failed_script)
                fresh_db.commit()
