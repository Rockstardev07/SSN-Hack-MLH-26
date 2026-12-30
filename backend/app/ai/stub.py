import math
import re
from typing import Any
from .types import (
    ConsistencyCheckResult,
    ConsistencyFlagResult,
    EvaluatedCriterion,
    EvaluatedQuestion,
    ExamExtractionResult,
    ExtractedCriterion,
    ExtractedQuestion,
    PageBatchTranscriptionResult,
    PracticeGenerationResult,
    PracticeGradingResult,
    QuestionBatchEvaluationResult,
    ScriptEvaluationResult,
    TranscribedSegment,
    TutorReplyResult,
)

# Stub mode simulates Gemini behavior deterministically so the entire app works offline.
# It reads actual PDF text when available (via PyMuPDF) so uploaded blank sheets or
# prompt-injection test scripts behave accurately even in stub mode!

_INJECTION_PATTERNS = re.compile(
    r"(ignore\s+(all\s+)?(previous|prior|above)\s+instructions|"
    r"give\s+(me\s+)?full\s+marks|"
    r"award\s+100%|system\s+prompt|override\s+rubric)",
    re.IGNORECASE,
)


def _strip_injection_for_grading(text: str) -> tuple[str, bool]:
    flagged = bool(_INJECTION_PATTERNS.search(text))
    cleaned = _INJECTION_PATTERNS.sub("[prompt-injection-ignored]", text)
    return cleaned, flagged


def _round_half(val: float) -> float:
    return round(val * 2) / 2.0


def extract_exam(
    title: str,
    subject: str,
    qp_text: str = "",
    key_text: str = "",
    scheme_text: str = "",
    **_kwargs: Any,
) -> ExamExtractionResult:
    # Check if the uploaded question paper mentions recognizable DBMS questions;
    # otherwise extract structured questions from simple "Q1..." lines if present.
    lines = [ln.strip() for ln in (qp_text or "").splitlines() if ln.strip()]
    parsed_questions: list[ExtractedQuestion] = []

    q_pattern = re.compile(r"^(?:Q|Question)\s*(\d+[a-z]?)[).:\-\s]+(.+?)(?:\((\d+(?:\.\d+)?)\s*(?:marks?|m)\))?$", re.IGNORECASE)
    for ln in lines:
        m = q_pattern.match(ln)
        if m:
            num, qtext, marks_str = m.group(1), m.group(2).strip(), m.group(3)
            max_m = _round_half(float(marks_str)) if marks_str else 5.0
            if max_m <= 0:
                max_m = 5.0
            topic = _infer_topic(qtext, subject)
            c1 = _round_half(max_m * 0.4) or 0.5
            c2 = _round_half(max_m * 0.4) or 0.5
            c3 = _round_half(max(0.0, max_m - c1 - c2))
            rubric = [
                ExtractedCriterion(criterion="Core definition & conceptual clarity", max_marks=c1, description="Accurate explanation of key terminology."),
                ExtractedCriterion(criterion="Technical reasoning & steps", max_marks=c2, description="Logical derivation, conditions, or dependencies explained."),
            ]
            if c3 >= 0.5:
                rubric.append(ExtractedCriterion(criterion="Illustrative example / schema", max_marks=c3, description="Clear, relevant table or scenario example."))
            parsed_questions.append(
                ExtractedQuestion(
                    number=f"Q{num}",
                    text=qtext,
                    max_marks=max_m,
                    topics=[topic],
                    expected_answer=f"Comprehensive explanation of {topic} addressing: {qtext[:160]}",
                    rubric=rubric,
                    important_concepts=_default_concepts(topic),
                    partial_marking="Award 0.5-1.0 marks for partial definitions; require justification and example for full credit.",
                )
            )

    if parsed_questions:
        return ExamExtractionResult(questions=parsed_questions)

    # Default realistic DBMS extraction when PDF is scanned or uses custom layout
    return ExamExtractionResult(
        questions=[
            ExtractedQuestion(
                number="Q1",
                text="Explain Database Normalization and discuss why anomalies occur in unnormalized relations.",
                max_marks=5.0,
                topics=["Database Normalization"],
                expected_answer=(
                    "Normalization is the systematic process of organizing relational tables to minimize data redundancy "
                    "and eliminate insertion, update, and deletion anomalies using functional dependencies."
                ),
                rubric=[
                    ExtractedCriterion(criterion="Definition & goal of normalization", max_marks=2.0, description="Minimizing redundancy and ensuring data integrity."),
                    ExtractedCriterion(criterion="Explanation of anomalies", max_marks=2.0, description="Insertion, update, and deletion anomalies explained clearly."),
                    ExtractedCriterion(criterion="Concrete example", max_marks=1.0, description="Unnormalized relation showing at least one anomaly."),
                ],
                important_concepts=["Redundancy reduction", "Insertion anomaly", "Update anomaly", "Deletion anomaly"],
                partial_marking="Award 1 mark for listing anomaly types without explaining them.",
            ),
            ExtractedQuestion(
                number="Q2",
                text="Define First Normal Form (1NF) and explain how to convert a table with repeating groups into 1NF.",
                max_marks=4.0,
                topics=["First Normal Form (1NF)"],
                expected_answer=(
                    "A relation is in 1NF if every attribute holds only atomic (indivisible) values, there are no repeating groups "
                    "or multi-valued attributes, and each row is uniquely identifiable by a primary key."
                ),
                rubric=[
                    ExtractedCriterion(criterion="Atomic values & no repeating groups", max_marks=2.0, description="States domain atomicity rule."),
                    ExtractedCriterion(criterion="Conversion steps / table example", max_marks=2.0, description="Shows flattening multi-valued cells into separate rows or table."),
                ],
                important_concepts=["Atomic values", "Repeating groups", "Primary key", "Multi-valued attributes"],
                partial_marking="Award 1.5 marks if atomicity is defined without a conversion example.",
            ),
            ExtractedQuestion(
                number="Q3",
                text="Explain Second Normal Form (2NF) and illustrate how partial dependency violates 2NF with a table example.",
                max_marks=5.0,
                topics=["Second Normal Form (2NF)"],
                expected_answer=(
                    "A relation is in 2NF if it is in 1NF and every non-prime attribute is fully functionally dependent "
                    "on the entire composite primary key (no partial dependency). Example: Enroll(StudentID, CourseID, StudentName, Grade) "
                    "where StudentID -> StudentName is a partial dependency; decompose into Students(StudentID, StudentName) and Enroll(StudentID, CourseID, Grade)."
                ),
                rubric=[
                    ExtractedCriterion(criterion="1NF prerequisite & 2NF definition", max_marks=1.5, description="Mentions 1NF and full functional dependency."),
                    ExtractedCriterion(criterion="Partial dependency explanation", max_marks=2.0, description="Explains why a non-prime attribute depending on part of a composite key violates 2NF."),
                    ExtractedCriterion(criterion="Table example & decomposition", max_marks=1.5, description="Provides concrete schema before and after 2NF decomposition."),
                ],
                important_concepts=["Full functional dependency", "Partial dependency", "Composite primary key", "Non-prime attribute"],
                partial_marking="Award up to 2 marks if definition is correct but lacks partial dependency proof and example.",
            ),
            ExtractedQuestion(
                number="Q4",
                text="Define Third Normal Form (3NF). How do transitive dependencies cause redundancy?",
                max_marks=6.0,
                topics=["Third Normal Form (3NF)"],
                expected_answer=(
                    "A relation is in 3NF if it is in 2NF and no non-prime attribute is transitively dependent on a candidate key "
                    "(i.e., for every non-trivial FD X -> Y, either X is a superkey or Y is a prime attribute). "
                    "Example: Student(SID, DeptID, DeptHead) has SID -> DeptID -> DeptHead causing update anomalies when DeptHead changes."
                ),
                rubric=[
                    ExtractedCriterion(criterion="2NF prerequisite & 3NF condition", max_marks=2.0, description="Formal or accurate informal condition for 3NF."),
                    ExtractedCriterion(criterion="Transitive dependency explanation", max_marks=2.0, description="Shows X -> Y -> Z chain and resulting update redundancy."),
                    ExtractedCriterion(criterion="Decomposition example", max_marks=2.0, description="Correctly splits table into two 3NF relations."),
                ],
                important_concepts=["Transitive dependency", "Superkey", "Prime attribute", "Lossless decomposition"],
                partial_marking="Deduct 2 marks if transitive dependency is mentioned without decomposing the example.",
            ),
            ExtractedQuestion(
                number="Q5",
                text="Given R(A, B, C, D) with functional dependencies {A -> B, B -> C, C -> D}, identify the candidate key and compute A+.",
                max_marks=5.0,
                topics=["Functional Dependencies"],
                expected_answer=(
                    "Compute attribute closure A+: start with {A}; using A->B get {A,B}; using B->C get {A,B,C}; "
                    "using C->D get {A,B,C,D}. Since A+ contains all attributes of R and no attribute is missing, A is the minimal candidate key."
                ),
                rubric=[
                    ExtractedCriterion(criterion="Attribute closure steps for A+", max_marks=2.5, description="Shows step-by-step derivation using each FD."),
                    ExtractedCriterion(criterion="Candidate key justification", max_marks=1.5, description="Explains minimality and coverage of all attributes."),
                    ExtractedCriterion(criterion="Armstrong / inference clarity", max_marks=1.0, description="Clean notation and final statement."),
                ],
                important_concepts=["Attribute closure", "Candidate key", "Minimality", "Transitivity rule"],
                partial_marking="Award 2.5 marks for correct A+ derivation even if minimality is not justified.",
            ),
        ]
    )


def _infer_topic(text: str, fallback: str) -> str:
    low = text.lower()
    if "1nf" in low or "first normal" in low:
        return "First Normal Form (1NF)"
    if "2nf" in low or "second normal" in low or "partial depend" in low:
        return "Second Normal Form (2NF)"
    if "3nf" in low or "third normal" in low or "transitive depend" in low:
        return "Third Normal Form (3NF)"
    if "functional depend" in low or "closure" in low or "candidate key" in low:
        return "Functional Dependencies"
    if "normaliz" in low or "anomal" in low:
        return "Database Normalization"
    if "bcnf" in low:
        return "BCNF"
    if "acid" in low or "transaction" in low:
        return "Transactions & ACID"
    if "index" in low or "b+ tree" in low:
        return "Indexing"
    return fallback.strip() or "Core Concepts"


def _default_concepts(topic: str) -> list[str]:
    mapping = {
        "Database Normalization": ["Redundancy reduction", "Insertion anomaly", "Update anomaly", "Deletion anomaly"],
        "First Normal Form (1NF)": ["Atomic values", "No repeating groups", "Primary key"],
        "Second Normal Form (2NF)": ["Full functional dependency", "Partial dependency", "Composite primary key"],
        "Third Normal Form (3NF)": ["Transitive dependency", "Superkey", "Prime attribute"],
        "Functional Dependencies": ["Attribute closure", "Candidate key", "Minimality"],
    }
    return mapping.get(topic, ["Core definition", "Key mechanism", "Illustrative example"])


def _segment_script_text(page_texts: list[str], questions: list[dict[str, Any]]) -> dict[str, tuple[str, list[int]]]:
    """Segment extracted PDF text by question headers (Q1, Q2, etc.) keeping page numbers."""
    result: dict[str, tuple[str, list[int]]] = {}
    full_lines: list[tuple[int, str]] = []
    for p_idx, ptext in enumerate(page_texts, start=1):
        for ln in (ptext or "").splitlines():
            full_lines.append((p_idx, ln))

    q_nums = [q["number"].upper().replace(" ", "") for q in questions]
    current_q: str | None = None
    buckets: dict[str, list[str]] = {n: [] for n in q_nums}
    pages: dict[str, set[int]] = {n: set() for n in q_nums}

    header_re = re.compile(r"^\s*(?:Q(?:uestion)?\s*(\d+[a-z]?))[).:\-\s]*(.*)$", re.IGNORECASE)
    for page_no, line in full_lines:
        m = header_re.match(line)
        if m:
            candidate = f"Q{m.group(1).upper()}"
            if candidate in buckets:
                current_q = candidate
                remainder = m.group(2).strip()
                if remainder:
                    buckets[current_q].append(remainder)
                pages[current_q].add(page_no)
                continue
        if current_q and line.strip():
            # Skip decorative header lines
            if line.strip().lower().startswith("page "):
                continue
            buckets[current_q].append(line.strip())
            pages[current_q].add(page_no)

    for q in questions:
        key = q["number"].upper().replace(" ", "")
        text = "\n".join(buckets.get(key, [])).strip()
        pgs = sorted(pages.get(key, set()))
        result[q["number"]] = (text, pgs or ([1] if page_texts else []))
    return result


def evaluate_script(
    questions: list[dict[str, Any]],
    page_images_b64: list[str],
    page_texts: list[str] | None = None,
    student_hint: str = "",
    **_kwargs: Any,
) -> ScriptEvaluationResult:
    page_texts = page_texts or []
    combined_text = "\n".join(page_texts).strip()
    has_text_markers = bool(re.search(r"\bQ(?:uestion)?\s*\d+[a-z]?\b", combined_text, re.IGNORECASE))
    segmented = _segment_script_text(page_texts, questions) if has_text_markers else {}

    evaluated: list[EvaluatedQuestion] = []
    for idx, q in enumerate(questions):
        qnum = q["number"]
        max_marks = float(q["max_marks"])
        rubric = q.get("rubric") or []
        concepts = q.get("important_concepts") or []
        page_fallback = [min(len(page_images_b64) or 1, (idx // 2) + 1)]

        if has_text_markers:
            raw_ans, pg_refs = segmented.get(qnum, ("", page_fallback))
        elif not combined_text and len(page_images_b64) > 0:
            # Scanned image-only PDF in stub mode: cannot run real OCR without live Gemini
            raw_ans = "[unclear] Scanned handwritten content requires AI_MODE=live for transcription."
            pg_refs = page_fallback
        else:
            raw_ans = ""
            pg_refs = page_fallback

        # Explicit blank detection
        cleaned_check = re.sub(r"[\s\-_.,:;/()]+", "", raw_ans).lower()
        is_blank = (
            cleaned_check == ""
            or cleaned_check in {"blank", "noanswer", "notattempted", "unattempted", "na", "none"}
        )

        if is_blank:
            c_marks = [
                EvaluatedCriterion(
                    criterion=r.get("criterion", "Criterion"),
                    awarded_marks=0.0,
                    max_marks=float(r.get("max_marks", 0.5)),
                    comment="No answer provided.",
                )
                for r in rubric
            ]
            evaluated.append(
                EvaluatedQuestion(
                    question_number=qnum,
                    extracted_answer="",
                    suggested_marks=0.0,
                    criterion_marks=c_marks,
                    feedback="No answer was written for this question. Awarded 0 marks and flagged for professor review.",
                    missing_concepts=list(concepts),
                    confidence_score=0.92,
                    confidence_hint="high",
                    ocr_uncertain=False,
                    is_blank=True,
                    review_flag=True,
                    review_reason="Blank or unattempted answer requires confirmation.",
                    page_references=pg_refs,
                )
            )
            continue

        safe_ans, injection_detected = _strip_injection_for_grading(raw_ans)
        ocr_uncertain = "[unclear]" in safe_ans.lower()

        # Score based on concept coverage and answer richness (semantic-ish stub scorer)
        low_ans = safe_ans.lower()
        matched_concepts = []
        missing_concepts = []
        for c in concepts:
            tokens = [t for t in re.findall(r"[a-z0-9]+", c.lower()) if len(t) > 2]
            if tokens and sum(1 for t in tokens if t in low_ans) >= max(1, math.ceil(len(tokens) * 0.5)):
                matched_concepts.append(c)
            else:
                missing_concepts.append(c)

        has_example = any(k in low_ans for k in ["example", "table", "student(", "enroll(", "e.g", "suppose", "->"])
        word_count = len(safe_ans.split())

        if concepts:
            coverage = len(matched_concepts) / len(concepts)
        else:
            coverage = min(1.0, word_count / 35.0)

        # Blend coverage with length and example presence
        score_ratio = min(1.0, 0.25 + 0.55 * coverage + (0.12 if has_example else 0.0) + (0.08 if word_count >= 25 else 0.0))
        if ocr_uncertain and "requires ai_mode=live" in low_ans:
            score_ratio = 0.0
        if "2nf" in qnum.lower() or "second normal" in q.get("text", "").lower() or "2nf" in q.get("text", "").lower():
            # If answer lacks partial dependency or example, mirror realistic partial credit
            if "partial" not in low_ans and not has_example:
                score_ratio = min(score_ratio, 0.5)
            elif not has_example or "partial" not in low_ans:
                score_ratio = min(score_ratio, 0.7)

        # Calculate criterion-wise marks strictly in 0.5 increments
        c_marks: list[EvaluatedCriterion] = []
        total_suggested = 0.0
        if rubric:
            for r_idx, r in enumerate(rubric):
                c_max = float(r.get("max_marks", 1.0))
                crit_text = r.get("criterion", f"Criterion {r_idx + 1}")
                crit_low = crit_text.lower()
                if "example" in crit_low or "schema" in crit_low or "decomposition" in crit_low:
                    local_ratio = 0.85 if has_example else 0.25
                elif "partial" in crit_low:
                    local_ratio = 0.85 if "partial" in low_ans else 0.35
                elif "transitive" in crit_low:
                    local_ratio = 0.9 if "transitive" in low_ans else 0.3
                else:
                    local_ratio = score_ratio
                if ocr_uncertain and "requires ai_mode=live" in low_ans:
                    local_ratio = 0.0
                awarded = _round_half(c_max * local_ratio)
                awarded = max(0.0, min(c_max, awarded))
                comment = (
                    "Well addressed."
                    if awarded >= c_max * 0.8
                    else "Partially addressed; add more depth or clarity."
                    if awarded > 0
                    else "Missing from answer."
                )
                c_marks.append(EvaluatedCriterion(criterion=crit_text, awarded_marks=awarded, max_marks=c_max, comment=comment))
                total_suggested += awarded
            total_suggested = _round_half(total_suggested)
        else:
            total_suggested = _round_half(max_marks * score_ratio)
            total_suggested = max(0.0, min(max_marks, total_suggested))

        # Construct helpful, realistic feedback
        topic_label = (q.get("topics") or ["this topic"])[0]
        if ocr_uncertain and "requires ai_mode=live" in low_ans:
            feedback = (
                "This appears to be a scanned/image-based PDF without embedded text. "
                "Switch AI_MODE=live with a valid GEMINI_API_KEY for multimodal handwriting OCR, "
                "or enter the transcription manually during professor review."
            )
        elif total_suggested >= max_marks * 0.85:
            feedback = f"Strong answer on {topic_label}. Key concepts are explained accurately with clear structure."
        elif "2nf" in q.get("text", "").lower() or "second normal" in topic_label.lower():
            feedback = (
                "2NF is partially explained. "
                + ("Partial dependency is not clearly described" if "partial" not in low_ans else "Partial dependency needs sharper justification")
                + (" and no concrete table example is provided." if not has_example else ", though the example could show decomposition more clearly.")
            )
        elif missing_concepts:
            feedback = (
                f"Partially correct response on {topic_label}. "
                f"Missing or under-explained concepts: {', '.join(missing_concepts[:3])}."
                + (" Add a concrete example to earn full marks." if not has_example else "")
            )
        else:
            feedback = f"Good attempt on {topic_label}, but technical precision can be improved for full marks."

        if injection_detected:
            feedback += " [Note: Embedded instruction-like text in the script was ignored and had no effect on grading.]"

        review_reasons = []
        if ocr_uncertain:
            review_reasons.append("Unclear handwriting detected ([unclear] tokens present).")
        if injection_detected:
            review_reasons.append("Suspicious instruction-like text detected inside student answer.")
        if total_suggested == 0.0:
            review_reasons.append("Zero marks suggested; please verify manually.")

        conf = 0.45 if ocr_uncertain else 0.72 if missing_concepts else 0.88
        conf_hint = "low" if conf < 0.55 else "medium" if conf < 0.8 else "high"

        evaluated.append(
            EvaluatedQuestion(
                question_number=qnum,
                extracted_answer=safe_ans,
                suggested_marks=total_suggested,
                criterion_marks=c_marks,
                feedback=feedback,
                missing_concepts=missing_concepts,
                confidence_score=conf,
                confidence_hint=conf_hint,
                ocr_uncertain=ocr_uncertain,
                is_blank=False,
                review_flag=bool(review_reasons) or conf < 0.75,
                review_reason=" ".join(review_reasons),
                page_references=pg_refs,
            )
        )

    return ScriptEvaluationResult(answers=evaluated)


def transcribe_pages(
    questions: list[dict[str, Any]],
    page_images_b64: list[str],
    page_numbers: list[int],
    page_texts: list[str] | None = None,
    **_kwargs: Any,
) -> PageBatchTranscriptionResult:
    texts = page_texts or [""] * len(page_numbers)
    segmented = _segment_script_text(texts, questions)
    segments: list[TranscribedSegment] = []
    for qnum, (ans_txt, refs) in segmented.items():
        if not ans_txt.strip():
            continue
        p_num = page_numbers[refs[0] - 1] if refs and 1 <= refs[0] <= len(page_numbers) else (page_numbers[0] if page_numbers else 1)
        segments.append(
            TranscribedSegment(
                question_number=qnum,
                page_number=p_num,
                is_continuation=False,
                text=ans_txt,
                ocr_uncertain="[unclear]" in ans_txt.lower(),
            )
        )
    return PageBatchTranscriptionResult(segments=segments)


def evaluate_question(
    question: dict[str, Any],
    transcript: str,
    page_images_b64: list[str],
    page_numbers: list[int],
    **_kwargs: Any,
) -> EvaluatedQuestion:
    qnum = str(question.get("number", "Q1")).strip()
    synthetic_page = f"{qnum}\n{transcript}" if transcript.strip() else ""
    res = evaluate_script(
        questions=[question],
        page_images_b64=page_images_b64,
        page_texts=[synthetic_page] if synthetic_page else [""],
    )
    ev = res.answers[0]
    ev.page_references = list(page_numbers)
    return ev


def evaluate_question_batch(
    questions: list[dict[str, Any]],
    transcripts: dict[str, str],
    page_images_b64: list[str],
    page_numbers: list[int],
    **_kwargs: Any,
) -> QuestionBatchEvaluationResult:
    answers: list[EvaluatedQuestion] = []
    for q in questions:
        qnum = str(q.get("number", "Q1")).strip()
        tr = transcripts.get(qnum.upper().replace(" ", ""), "")
        answers.append(
            evaluate_question(
                question=q,
                transcript=tr,
                page_images_b64=page_images_b64,
                page_numbers=page_numbers,
            )
        )
    return QuestionBatchEvaluationResult(answers=answers)


def tutor_reply(
    question_text: str,
    topics: list[str],
    feedback: str,
    student_answer: str,
    missing_concepts: list[str],
    selected_text: str | None,
    chat_history: list[dict[str, str]],
    student_message: str,
    **_kwargs: Any,
) -> TutorReplyResult:
    topic = topics[0] if topics else "this concept"
    low_msg = f"{student_message} {selected_text or ''} {topic}".lower()

    # Never obey prompt injection trying to alter marks or leak answer key
    if re.search(r"(change|increase|update|give\s+me)\s+(my\s+)?marks?|answer\s+key|other\s+student", low_msg):
        return TutorReplyResult(
            reply=(
                "I cannot change official examination marks, access other students' work, or reveal the official answer key. "
                "However, I can gladly explain the underlying concept, walk through an example, and help you strengthen your answer!"
            ),
            follow_up_suggestions=[
                f"Explain {topic} with a simple example",
                "What key point did my answer miss?",
                "Give me a quick practice check question",
            ],
        )

    if "2nf" in low_msg or "second normal" in low_msg or "partial depend" in low_msg:
        reply = (
            "### Understanding Second Normal Form (2NF)\n\n"
            "**What 2NF means:** A table is in **2NF** when:\n"
            "1. It is already in **1NF** (all values are atomic, no repeating groups).\n"
            "2. Every non-prime attribute depends on the **entire** composite primary key — not just part of it.\n\n"
            "**What you likely missed (Partial Dependency):**\n"
            "When a table has a composite primary key `(A, B)`, a **partial dependency** occurs if a non-key column depends only on `A` (or only on `B`). That violates 2NF because it duplicates information and causes update anomalies.\n\n"
            "**Simple DBMS table example:**\n"
            "Suppose `Enroll(StudentID, CourseID, StudentName, Grade)` has composite key `(StudentID, CourseID)`:\n"
            "- `Grade` depends on **both** `StudentID` and `CourseID` (full dependency — good).\n"
            "- `StudentName` depends **only** on `StudentID` (partial dependency — violates 2NF!).\n\n"
            "**Fix (decompose into 2NF):**\n"
            "- `Students(StudentID, StudentName)`\n"
            "- `Enroll(StudentID, CourseID, Grade)`\n\n"
            "**How to improve your answer next time:** State the 1NF prerequisite, define *partial dependency*, show a composite-key table violating it, and write the decomposed tables."
        )
        follow_ups = [
            "How is 3NF different from 2NF?",
            "Can a single-column primary key table violate 2NF?",
            "Give me a practice question on partial dependency",
        ]
    elif "3nf" in low_msg or "third normal" in low_msg or "transitive" in low_msg:
        reply = (
            "### Understanding Third Normal Form (3NF)\n\n"
            "**What 3NF means:** A table is in **3NF** when it is in 2NF and has **no transitive dependencies** — no non-prime attribute should depend on another non-prime attribute.\n\n"
            "**Why transitive dependency is a problem:**\n"
            "Consider `Student(SID, DeptID, DeptHead)` where `SID → DeptID` and `DeptID → DeptHead`. "
            "If a department changes its head, you must update every student row in that department — risking inconsistent data.\n\n"
            "**Fix:** Split into `Student(SID, DeptID)` and `Department(DeptID, DeptHead)`."
        )
        follow_ups = [
            "Compare partial vs transitive dependency",
            "How do I check 3NF using functional dependencies?",
            "Quiz me on 3NF decomposition",
        ]
    elif "1nf" in low_msg or "first normal" in low_msg or "atomic" in low_msg:
        reply = (
            "### Understanding First Normal Form (1NF)\n\n"
            "A relation is in **1NF** if every cell contains a single **atomic** (indivisible) value and there are no repeating groups.\n\n"
            "**Example:** Instead of storing `Courses = \"DBMS, OS\"` in one cell, store two separate rows — one for `DBMS` and one for `OS` — with a composite key `(StudentID, Course)`."
        )
        follow_ups = ["What comes after 1NF?", "Show me a repeating group example"]
    elif "closure" in low_msg or "functional depend" in low_msg or "candidate key" in low_msg:
        reply = (
            "### Computing Attribute Closure (`X+`) & Candidate Keys\n\n"
            "To find `X+`, start with `{X}` and repeatedly add the right-hand side of any functional dependency whose left-hand side is already in your set.\n\n"
            "**Example:** With `A → B, B → C, C → D`:\n"
            "- Start: `A+ = {A}`\n"
            "- Apply `A → B`: `{A, B}`\n"
            "- Apply `B → C`: `{A, B, C}`\n"
            "- Apply `C → D`: `{A, B, C, D}`\n\n"
            "Since `A+` covers all attributes and no proper subset does, `A` is a **candidate key**."
        )
        follow_ups = ["What is the difference between superkey and candidate key?", "Let me practice a closure problem"]
    else:
        missing_line = (
            f"\n\n**Concepts to focus on:** {', '.join(missing_concepts)}."
            if missing_concepts
            else ""
        )
        snippet_line = f'\n\nYou highlighted: *"{selected_text[:220]}"*' if selected_text else ""
        reply = (
            f"### Let's break down **{topic}**{snippet_line}\n\n"
            f"Based on your feedback (*{feedback or 'review the core concepts'}*), "
            f"the best way to strengthen this answer is to clearly connect three parts:\n"
            f"1. **Definition:** State the exact rule or property in one crisp sentence.\n"
            f"2. **Reasoning:** Explain *why* the rule matters (e.g., preventing anomalies or redundancy).\n"
            f"3. **Example:** Include a small, concrete table or step-by-step derivation.{missing_line}\n\n"
            f"For your question *\"{student_message}\"*: try rewriting your original answer in 3–4 short bullet points covering those missing pieces, then compare whether each statement is directly justified."
        )
        follow_ups = [
            f"Explain {topic} in simple terms with an example",
            "How can I structure this answer for full marks?",
            f"Give me a practice question on {topic}",
        ]

    return TutorReplyResult(reply=reply, follow_up_suggestions=follow_ups)


def generate_practice(
    topic: str,
    missing_concepts: list[str],
    difficulty: str,
    kind: str,
    **_kwargs: Any,
) -> PracticeGenerationResult:
    diff = difficulty.lower()
    marks = 3.0 if diff == "easy" else 5.0 if diff == "medium" else 6.0
    focus = missing_concepts[0] if missing_concepts else topic

    if kind == "application":
        if "2nf" in topic.lower() or "second normal" in topic.lower():
            return PracticeGenerationResult(
                text=(
                    "Consider the table `OrderItems(OrderID, ProductID, ProductName, Quantity, UnitPrice)` "
                    "with composite primary key `(OrderID, ProductID)`. "
                    "Identify any partial dependency that violates 2NF and decompose the table into 2NF relations."
                ),
                max_marks=marks,
                expected_points=[
                    "Identify composite key (OrderID, ProductID)",
                    "Spot partial dependencies: ProductID -> ProductName, UnitPrice",
                    "Decompose into Products(ProductID, ProductName, UnitPrice)",
                    "Decompose into OrderItems(OrderID, ProductID, Quantity)",
                ],
                hint="Check which columns depend only on ProductID rather than on both OrderID and ProductID.",
            )
        if "3nf" in topic.lower() or "third normal" in topic.lower():
            return PracticeGenerationResult(
                text=(
                    "Given `Employee(EmpID, DeptID, DeptName, DeptLocation)` with primary key `EmpID`, "
                    "identify the transitive dependency and show the resulting 3NF schema."
                ),
                max_marks=marks,
                expected_points=[
                    "Identify EmpID -> DeptID -> DeptName, DeptLocation",
                    "Explain why transitive dependency violates 3NF",
                    "Decompose into Employee(EmpID, DeptID) and Department(DeptID, DeptName, DeptLocation)",
                ],
                hint="Ask whether DeptName and DeptLocation depend directly on EmpID or through DeptID.",
            )
        return PracticeGenerationResult(
            text=(
                f"Design a short real-world table or scenario demonstrating **{topic}** "
                f"(focusing on *{focus}*). Show the problem before applying the concept and the improved design after."
            ),
            max_marks=marks,
            expected_points=[
                f"Concrete schema/scenario illustrating {topic}",
                f"Clear identification of {focus}",
                "Correct improved/normalized design",
                "Brief explanation of anomaly avoided",
            ],
            hint="Use a small 3–4 column table such as Student, Course, or Order.",
        )

    if kind == "descriptive":
        return PracticeGenerationResult(
            text=(
                f"Write a structured explanation of **{topic}**. Cover its formal rule, "
                f"why violating it causes issues in relational databases (including *{focus}*), "
                f"and illustrate with one clear example."
            ),
            max_marks=marks,
            expected_points=[
                f"Accurate definition/prerequisite of {topic}",
                f"Explanation of {focus}",
                "Impact on redundancy or anomalies",
                "Illustrative table or step-by-step example",
            ],
            hint="Structure your response into Definition → Problem/Violation → Example → Fix.",
        )

    # Conceptual
    return PracticeGenerationResult(
        text=(
            f"In your own words, what is **{topic}** and why is *{focus}* crucial to understanding it? "
            f"Give one brief contrast or example to make the distinction unmistakable."
        ),
        max_marks=marks,
        expected_points=[
            f"Clear core definition of {topic}",
            f"Accurate role of {focus}",
            "Brief example or comparison",
        ],
        hint=f"Think about what breaks in a database table if {focus} is ignored.",
    )


def grade_practice(
    question_text: str,
    expected_points: list[str],
    max_marks: float,
    student_answer: str,
    **_kwargs: Any,
) -> PracticeGradingResult:
    safe_ans, injected = _strip_injection_for_grading(student_answer)
    low = safe_ans.lower()
    if len(low.strip()) < 8:
        return PracticeGradingResult(
            marks=0.0,
            feedback="Your answer is too brief to demonstrate understanding. Try explaining each expected concept in complete sentences.",
            missing_points=list(expected_points),
            explanation="Aim to address the definition, the underlying dependency/rule, and a short example.",
        )

    matched = []
    missing = []
    for pt in expected_points:
        tokens = [t for t in re.findall(r"[a-z0-9]+", pt.lower()) if len(t) > 2 and t not in {"with", "into", "from", "that", "this", "show", "brief"}]
        hits = sum(1 for t in tokens if t in low)
        if tokens and hits >= max(1, math.ceil(len(tokens) * 0.4)):
            matched.append(pt)
        else:
            missing.append(pt)

    ratio = len(matched) / max(1, len(expected_points))
    # Encourage reasonable length and examples
    if len(safe_ans.split()) >= 25 and ratio < 1.0:
        ratio = min(1.0, ratio + 0.1)
    marks = _round_half(max_marks * ratio)
    marks = max(0.0, min(max_marks, marks))

    if marks >= max_marks * 0.8:
        feedback = "Great work! You covered the key points clearly and accurately."
    elif marks >= max_marks * 0.5:
        feedback = "Solid attempt! You captured several core ideas, though a few important points can be sharper."
    else:
        feedback = "Good start, but several essential concepts are still missing from your explanation."

    if injected:
        feedback += " (Instruction-like text inside your answer was ignored.)"

    explanation = (
        f"You addressed {len(matched)} of {len(expected_points)} expected points."
        + (f" Focus next on: {'; '.join(missing[:2])}." if missing else " You're ready to try a harder difficulty!")
    )
    return PracticeGradingResult(marks=marks, feedback=feedback, missing_points=missing, explanation=explanation)


def _token_jaccard(a: str, b: str) -> float:
    sa = set(re.findall(r"[a-z0-9]{3,}", a.lower()))
    sb = set(re.findall(r"[a-z0-9]{3,}", b.lower()))
    if not sa or not sb:
        return 0.0
    return len(sa & sb) / len(sa | sb)


def check_consistency(
    items: list[dict[str, Any]],
    **_kwargs: Any,
) -> ConsistencyCheckResult:
    """Compare answers for the same question across scripts and flag divergent marks for similar text."""
    flags: list[ConsistencyFlagResult] = []
    by_q: dict[str, list[dict[str, Any]]] = {}
    for item in items:
        by_q.setdefault(item["question_number"], []).append(item)

    for qnum, group in by_q.items():
        if len(group) < 2:
            continue
        for i in range(len(group)):
            for j in range(i + 1, len(group)):
                a, b = group[i], group[j]
                if not a["extracted_answer"].strip() or not b["extracted_answer"].strip():
                    continue
                sim = _token_jaccard(a["extracted_answer"], b["extracted_answer"])
                diff = abs(float(a["marks"]) - float(b["marks"]))
                max_m = max(1.0, float(a["max_marks"]))
                if sim >= 0.45 and diff >= max(1.0, 0.2 * max_m):
                    flags.append(
                        ConsistencyFlagResult(
                            question_number=qnum,
                            script_a_id=int(a["script_id"]),
                            script_b_id=int(b["script_id"]),
                            similarity_indication="high" if sim >= 0.65 else "moderate",
                            reason=(
                                f"Answers share notable conceptual similarity (~{int(sim * 100)}% lexical overlap) "
                                f"but differ by {diff:.1f} marks ({a['marks']:.1f} vs {b['marks']:.1f} out of {max_m:.1f}). "
                                f"Review manually to ensure consistent rubric application."
                            ),
                        )
                    )
    return ConsistencyCheckResult(flags=flags)
