import hashlib
import logging
from datetime import datetime, timezone
from pathlib import Path
from sqlalchemy.exc import OperationalError
from sqlmodel import Session as DBSession, select

from ..ai import (
    evaluate_question as ai_evaluate_question,
    evaluate_question_batch as ai_evaluate_question_batch,
    extract_exam as ai_extract_exam,
    transcribe_pages as ai_transcribe_pages,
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
    """Background task to extract questions, expected answers, and rubrics via AI."""
    with DBSession(engine) as db:
        exam = db.get(Exam, exam_id)
        if not exam:
            return
        try:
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

            qp_text, key_text, scheme_text = "", "", ""
            qp_imgs, key_imgs, scheme_imgs = [], [], []

            if exam.qp_path:
                qp_file = resolve_stored_path(exam.qp_path)
                qp_text, _ = extract_text_from_document(qp_file)
                qp_imgs = render_all_pages_b64(qp_file, dpi=110, max_pages=8)

            if exam.key_path:
                key_file = resolve_stored_path(exam.key_path)
                key_text, _ = extract_text_from_document(key_file)
                key_imgs = render_all_pages_b64(key_file, dpi=110, max_pages=10)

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

            for q in result.questions:
                validate_mark_value(q.max_marks, 1000.0, f"Question {q.number} max_marks")
                if q.max_marks <= 0:
                    raise ValueError(f"Question {q.number} must have positive max_marks.")
                for r in q.rubric:
                    validate_mark_value(r.max_marks, q.max_marks, f"Rubric criterion '{r.criterion}'")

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
            db.rollback()
            logger.exception("Exam %d extraction failed: %s", exam_id, exc)
            exam = db.get(Exam, exam_id)
            if exam:
                exam.status = "failed"
                exam.error = str(exc)[:1000]
                db.add(exam)
                db.commit()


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
    db: DBSession,
    ans: Answer,
    q: Question,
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
    ans_id = ans.id
    feedback_text = ev.feedback.strip()
    try:
        ans.ai_json = ai_state
        ans.suggested_marks = valid_marks
        ans.suggested_feedback = feedback_text
        ans.final_marks = valid_marks
        ans.final_feedback = feedback_text
        ans.review_status = "needs_review"
        db.add(ans)
        db.commit()
    except OperationalError:
        db.rollback()
        db.close()
        if ans_id is None:
            raise
        with DBSession(engine) as fresh_db:
            fresh_ans = fresh_db.get(Answer, ans_id)
            if not fresh_ans:
                raise
            fresh_ans.ai_json = ai_state
            fresh_ans.suggested_marks = valid_marks
            fresh_ans.suggested_feedback = feedback_text
            fresh_ans.final_marks = valid_marks
            fresh_ans.final_feedback = feedback_text
            fresh_ans.review_status = "needs_review"
            fresh_db.add(fresh_ans)
            fresh_db.commit()


def run_script_evaluation_job(script_id: int, resume_only: bool = False) -> None:
    """Transcribe once (2-3 non-blank cropped pages/call), then grade short batches or single complex questions."""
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

            exam = db.get(Exam, script.exam_id)
            current_hash = hashlib.sha256(
                f"{_file_fingerprint(script.path)}|{exam.source_hash if exam else ''}".encode("utf-8")
            ).hexdigest()[:24]
            source_changed = script.source_hash != current_hash

            questions = db.exec(
                select(Question).where(Question.exam_id == script.exam_id).order_by(Question.id.asc())
            ).all()
            if not questions:
                raise RuntimeError("No confirmed questions found for this examination.")

            _, page_texts = extract_text_from_document(script_path)
            rendered_pages = render_pages_for_ai(
                script_path, dpi=100, max_pages=20, page_texts=page_texts
            )
            page_img_by_num: dict[int, str] = {pno: b64 for pno, b64 in rendered_pages}

            q_payloads: dict[int, dict] = {
                q.id: {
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
                if q.id is not None
            }

            existing_answers = db.exec(select(Answer).where(Answer.script_id == script_id)).all()
            existing_map: dict[int, Answer] = {a.question_id: a for a in existing_answers}

            already_transcribed = (
                not source_changed
                and len(existing_map) == len(questions)
                and all(
                    bool((existing_map[q.id].ai_json or {}).get("transcription_done"))
                    for q in questions
                    if q.id is not None and q.id in existing_map
                )
            )

            # Phase 1: Transcribe once (batches of 3 non-blank pages)
            if not already_transcribed:
                logger.info(
                    "Script %d: transcribing %d non-blank pages (of %d total)",
                    script_id,
                    len(rendered_pages),
                    page_count,
                )
                transcripts: dict[str, list[str]] = {_norm_qnum(q.number): [] for q in questions}
                page_refs_map: dict[str, set[int]] = {_norm_qnum(q.number): set() for q in questions}
                ocr_flags: dict[str, bool] = {_norm_qnum(q.number): False for q in questions}

                q_list = list(q_payloads.values())
                batch_size = 3
                for start in range(0, len(rendered_pages), batch_size):
                    chunk = rendered_pages[start : start + batch_size]
                    batch_nums = [pno for pno, _ in chunk]
                    batch_imgs = [b64 for _, b64 in chunk]
                    batch_texts = [page_texts[pno - 1] if pno - 1 < len(page_texts) else "" for pno in batch_nums]

                    batch_res = ai_transcribe_pages(
                        questions=q_list,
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
                            tag = f"[Page {seg.page_number}" + (" (cont.)]" if seg.is_continuation else "]")
                            transcripts[key].append(f"{tag}\n{txt}")
                        if 1 <= seg.page_number <= max(1, page_count):
                            page_refs_map[key].add(seg.page_number)
                        if seg.ocr_uncertain:
                            ocr_flags[key] = True

                for q in questions:
                    if q.id is None:
                        continue
                    key = _norm_qnum(q.number)
                    ans = existing_map.get(q.id)
                    base_ai = dict(ans.ai_json or {}) if ans else {}
                    base_ai.update(
                        {
                            "extracted_answer": "\n\n".join(transcripts.get(key, [])),
                            "page_references": sorted(page_refs_map.get(key, set())),
                            "ocr_uncertain": ocr_flags.get(key, False),
                            "transcription_done": True,
                            "graded": False,
                        }
                    )
                    if ans:
                        ans.ai_json = base_ai
                        db.add(ans)
                    else:
                        db.add(
                            Answer(
                                script_id=script.id,  # type: ignore[arg-type]
                                question_id=q.id,
                                ai_json=base_ai,
                                suggested_marks=0.0,
                                suggested_feedback="",
                                final_marks=0.0,
                                final_feedback="",
                                review_status="needs_review",
                            )
                        )
                script.source_hash = current_hash
                db.add(script)
                db.commit()
                existing_answers = db.exec(select(Answer).where(Answer.script_id == script_id)).all()
                existing_map = {a.question_id: a for a in existing_answers}
            else:
                logger.info("Script %d: reusing saved transcription", script_id)

            # Phase 2: Partition pending questions into short batches (<=3) vs single complex/long
            pending_qs: list[Question] = []
            for q in questions:
                if q.id is None:
                    continue
                ans = existing_map.get(q.id)
                if not ans:
                    continue
                ai_state = ans.ai_json or {}
                if resume_only and not source_changed and ai_state.get("graded") is True:
                    logger.info("Script %d %s: already graded, skipping", script_id, q.number)
                    continue
                pending_qs.append(q)

            short_qs = [q for q in pending_qs if not _is_complex_or_long(q)]
            complex_qs = [q for q in pending_qs if _is_complex_or_long(q)]

            # 2a. Grade short/simple questions in batches of up to 3 (thinking_level=medium)
            for start in range(0, len(short_qs), 3):
                batch = short_qs[start : start + 3]
                batch_payloads = [q_payloads[q.id] for q in batch if q.id is not None]
                batch_transcripts: dict[str, str] = {}
                ref_set: set[int] = set()
                for q in batch:
                    ai_s = (existing_map[q.id].ai_json or {}) if q.id in existing_map else {}
                    batch_transcripts[_norm_qnum(q.number)] = str(ai_s.get("extracted_answer", "") or "")
                    for p in ai_s.get("page_references") or []:
                        if int(p) in page_img_by_num:
                            ref_set.add(int(p))
                batch_refs = sorted(ref_set)
                batch_imgs = [page_img_by_num[p] for p in batch_refs]

                batch_res = ai_evaluate_question_batch(
                    questions=batch_payloads,
                    transcripts=batch_transcripts,
                    page_images_b64=batch_imgs,
                    page_numbers=batch_refs,
                    thinking_level="medium",
                )
                by_num = {_norm_qnum(a.question_number): a for a in batch_res.answers}

                for q in batch:
                    if q.id is None:
                        continue
                    ans = existing_map[q.id]
                    ai_s = ans.ai_json or {}
                    prior_tr = str(ai_s.get("extracted_answer", "") or "")
                    prior_ocr = bool(ai_s.get("ocr_uncertain"))
                    q_refs = [int(p) for p in (ai_s.get("page_references") or []) if int(p) in page_img_by_num]
                    ev = by_num.get(_norm_qnum(q.number))
                    if not ev:
                        ev = ai_evaluate_question(
                            question=q_payloads[q.id],
                            transcript=prior_tr,
                            page_images_b64=[page_img_by_num[p] for p in q_refs],
                            page_numbers=q_refs,
                            thinking_level="medium",
                        )
                    valid_marks, rev_flag, rev_reason = _validate_eval(q, ev)

                    # Re-check once only if unclear / flagged; on disagreement flag without a 3rd call
                    if rev_flag or ev.ocr_uncertain or float(ev.confidence_score) < 0.75:
                        ev2 = ai_evaluate_question(
                            question=q_payloads[q.id],
                            transcript=prior_tr,
                            page_images_b64=[page_img_by_num[p] for p in q_refs],
                            page_numbers=q_refs,
                            thinking_level="medium",
                        )
                        m2, rev2, reason2 = _validate_eval(q, ev2)
                        if abs(m2 - valid_marks) > 1e-6:
                            rev_flag = True
                            rev_reason = f"Re-check disagreement ({valid_marks} vs {m2}) — needs professor review."
                        else:
                            rev_flag = rev_flag or rev2
                            rev_reason = rev_reason or reason2

                    _persist_answer(
                        db, ans, q, ev, valid_marks, rev_flag, rev_reason, q_refs, page_count, prior_tr, prior_ocr
                    )

            # 2b. Grade long/complex/calculation questions alone (thinking_level=high, code_execution for calc)
            for q in complex_qs:
                if q.id is None:
                    continue
                ans = existing_map[q.id]
                ai_s = ans.ai_json or {}
                prior_tr = str(ai_s.get("extracted_answer", "") or "")
                prior_ocr = bool(ai_s.get("ocr_uncertain"))
                q_refs = [int(p) for p in (ai_s.get("page_references") or []) if int(p) in page_img_by_num]
                q_imgs = [page_img_by_num[p] for p in q_refs]
                is_calc = _is_calculation_question(q)

                ev = ai_evaluate_question(
                    question=q_payloads[q.id],
                    transcript=prior_tr,
                    page_images_b64=q_imgs,
                    page_numbers=q_refs,
                    thinking_level="high",
                    use_code_execution=is_calc,
                )
                valid_marks, rev_flag, rev_reason = _validate_eval(q, ev)

                # Re-check once for high-mark (>=5) or unclear answers; no 3rd call on disagreement
                if float(q.max_marks) >= 5.0 or rev_flag or ev.ocr_uncertain or float(ev.confidence_score) < 0.75:
                    ev2 = ai_evaluate_question(
                        question=q_payloads[q.id],
                        transcript=prior_tr,
                        page_images_b64=q_imgs,
                        page_numbers=q_refs,
                        thinking_level="high",
                        use_code_execution=is_calc,
                    )
                    m2, rev2, reason2 = _validate_eval(q, ev2)
                    if abs(m2 - valid_marks) > 1e-6:
                        rev_flag = True
                        rev_reason = f"Re-check disagreement ({valid_marks} vs {m2}) — needs professor review."
                    else:
                        rev_flag = rev_flag or rev2
                        rev_reason = rev_reason or reason2

                _persist_answer(
                    db, ans, q, ev, valid_marks, rev_flag, rev_reason, q_refs, page_count, prior_tr, prior_ocr
                )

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
