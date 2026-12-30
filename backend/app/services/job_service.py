import logging
from datetime import datetime, timezone
from sqlmodel import Session as DBSession, select

from ..ai import (
    evaluate_question as ai_evaluate_question,
    extract_exam as ai_extract_exam,
    transcribe_pages as ai_transcribe_pages,
)
from ..contracts import validate_mark_value
from ..db import engine
from ..models import Answer, Exam, Question, Script
from .file_service import resolve_stored_path
from .pdf_service import extract_text_from_document, get_page_count, render_all_pages_b64

logger = logging.getLogger("uvicorn.error")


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


def _norm_qnum(num: str) -> str:
    return num.strip().upper().replace(" ", "")


def run_script_evaluation_job(script_id: int, resume_only: bool = False) -> None:
    """Background task: transcribe once (2-3 pages/call), then grade 1 question/call saving each."""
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
            page_images_b64 = render_all_pages_b64(script_path, dpi=100, max_pages=20)
            total_pages = len(page_images_b64)

            q_payloads = [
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

            existing_answers = db.exec(select(Answer).where(Answer.script_id == script_id)).all()
            existing_map: dict[int, Answer] = {a.question_id: a for a in existing_answers}

            # Phase 1: Transcribe once (2-3 pages per call) unless already transcribed on resume
            already_transcribed = (
                len(existing_map) == len(questions)
                and all(
                    bool((existing_map[q.id].ai_json or {}).get("transcription_done"))
                    for q in questions
                    if q.id is not None and q.id in existing_map
                )
            )

            if not (resume_only and already_transcribed):
                logger.info(
                    "Script %d: starting chunked transcription (%d pages, batch_size=3)",
                    script_id,
                    total_pages,
                )
                transcripts: dict[str, list[str]] = {_norm_qnum(q.number): [] for q in questions}
                page_refs_map: dict[str, set[int]] = {_norm_qnum(q.number): set() for q in questions}
                ocr_flags: dict[str, bool] = {_norm_qnum(q.number): False for q in questions}

                batch_size = 3
                for start in range(0, total_pages, batch_size):
                    end = min(start + batch_size, total_pages)
                    batch_imgs = page_images_b64[start:end]
                    batch_nums = list(range(start + 1, end + 1))
                    batch_texts = page_texts[start:end] if page_texts else []

                    batch_res = ai_transcribe_pages(
                        questions=q_payloads,
                        page_images_b64=batch_imgs,
                        page_numbers=batch_nums,
                        page_texts=batch_texts,
                    )
                    for seg in batch_res.segments:
                        key = _norm_qnum(seg.question_number)
                        if key not in transcripts:
                            continue
                        txt = seg.text.strip()
                        if txt:
                            prefix = f"[Page {seg.page_number}" + (" (cont.)]" if seg.is_continuation else "]")
                            transcripts[key].append(f"{prefix}\n{txt}")
                        if 1 <= seg.page_number <= max(1, page_count):
                            page_refs_map[key].add(seg.page_number)
                        if seg.ocr_uncertain:
                            ocr_flags[key] = True

                for q in questions:
                    if q.id is None:
                        continue
                    key = _norm_qnum(q.number)
                    combined_text = "\n\n".join(transcripts.get(key, []))
                    refs = sorted(page_refs_map.get(key, set()))
                    ans = existing_map.get(q.id)
                    base_ai = dict(ans.ai_json or {}) if ans else {}
                    base_ai.update(
                        {
                            "extracted_answer": combined_text,
                            "page_references": refs,
                            "ocr_uncertain": ocr_flags.get(key, False),
                            "transcription_done": True,
                            "graded": False,
                        }
                    )
                    if ans:
                        ans.ai_json = base_ai
                        db.add(ans)
                    else:
                        ans = Answer(
                            script_id=script.id,  # type: ignore[arg-type]
                            question_id=q.id,
                            ai_json=base_ai,
                            suggested_marks=0.0,
                            suggested_feedback="",
                            final_marks=0.0,
                            final_feedback="",
                            review_status="needs_review",
                        )
                        db.add(ans)
                        existing_map[q.id] = ans
                db.commit()
                # Refresh map with newly inserted Answer IDs
                existing_answers = db.exec(select(Answer).where(Answer.script_id == script_id)).all()
                existing_map = {a.question_id: a for a in existing_answers}
            else:
                logger.info("Script %d: reusing saved transcription on retry", script_id)

            # Phase 2: Grade ONE question per call, saving immediately after each
            for q, q_payload in zip(questions, q_payloads):
                if q.id is None:
                    continue
                ans = existing_map.get(q.id)
                if not ans:
                    continue
                ai_state = dict(ans.ai_json or {})
                if resume_only and ai_state.get("graded") is True:
                    logger.info("Script %d %s: already graded, skipping on retry", script_id, q.number)
                    continue

                transcript = str(ai_state.get("extracted_answer", "") or "")
                refs = [int(p) for p in (ai_state.get("page_references") or []) if 1 <= int(p) <= total_pages]
                rel_imgs = [page_images_b64[p - 1] for p in refs]

                ev = ai_evaluate_question(
                    question=q_payload,
                    transcript=transcript,
                    page_images_b64=rel_imgs,
                    page_numbers=refs,
                )

                if ev.is_blank:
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
                    for cm in ev.criterion_marks:
                        validate_mark_value(
                            cm.awarded_marks, cm.max_marks, f"{q.number} criterion '{cm.criterion}'"
                        )
                    review_flag = bool(ev.review_flag or ev.ocr_uncertain or ai_state.get("ocr_uncertain"))
                    review_reason = ev.review_reason

                merged_refs = sorted(
                    {p for p in (refs + list(ev.page_references or [])) if 1 <= p <= max(1, page_count)}
                )
                ai_state.update(
                    {
                        "extracted_answer": ev.extracted_answer or transcript,
                        "criterion_marks": [c.model_dump() for c in ev.criterion_marks],
                        "missing_concepts": list(ev.missing_concepts),
                        "confidence_score": round(float(ev.confidence_score), 2),
                        "confidence_hint": ev.confidence_hint,
                        "ocr_uncertain": bool(ev.ocr_uncertain or ai_state.get("ocr_uncertain")),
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
                ans.suggested_feedback = ev.feedback.strip()
                ans.final_marks = valid_marks
                ans.final_feedback = ev.feedback.strip()
                ans.review_status = "needs_review"
                db.add(ans)
                db.commit()

            script.status = "needs_review"
            script.error = None
            script.updated_at = datetime.now(timezone.utc)
            db.add(script)
            db.commit()
        except Exception as exc:
            db.rollback()
            logger.exception("Script %d evaluation failed: %s", script_id, exc)
            script = db.get(Script, script_id)
            if script and script.status != "approved":
                script.status = "failed"
                script.error = str(exc)[:1000]
                script.updated_at = datetime.now(timezone.utc)
                db.add(script)
                db.commit()
