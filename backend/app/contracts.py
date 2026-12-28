import math
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator


def validate_mark_value(value: float, max_marks: float, label: str = "marks") -> float:
    """Strictly validate marks against [0, max_marks] and 0.5 increments. Never clamp."""
    if not isinstance(value, (int, float)) or isinstance(value, bool):
        raise ValueError(f"{label} must be a numeric value.")
    if not math.isfinite(value):
        raise ValueError(f"{label} must be finite.")
    if value < 0:
        raise ValueError(f"{label} ({value}) cannot be negative.")
    if value > max_marks + 1e-9:
        raise ValueError(f"{label} ({value}) exceeds maximum marks ({max_marks}).")
    if abs(value * 2 - round(value * 2)) > 1e-6:
        raise ValueError(f"{label} ({value}) must be in 0.5 mark increments.")
    return round(float(value) * 2) / 2.0


# --- Auth ---
AVAILABLE_CLASSES: list[str] = ["IOT A", "IOT B"]


class LoginRequest(BaseModel):
    email: str
    password: str


class RegisterStudentRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=180)
    password: str = Field(min_length=6, max_length=128)
    roll_number: str = Field(min_length=2, max_length=40)
    class_name: Literal["IOT A", "IOT B"]


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    role: Literal["professor", "student"]
    roll_number: Optional[str] = None
    class_name: Optional[str] = None


class LoginResponse(BaseModel):
    token: str
    user: UserOut


# --- Rubric & Questions ---
class RubricCriterion(BaseModel):
    criterion: str
    max_marks: float = Field(ge=0.5)
    description: str = ""

    @field_validator("max_marks")
    @classmethod
    def check_half_step(cls, v: float) -> float:
        if abs(v * 2 - round(v * 2)) > 1e-6:
            raise ValueError("Criterion max_marks must be in 0.5 increments.")
        return round(float(v) * 2) / 2.0


class SubQuestion(BaseModel):
    label: str
    text: str
    max_marks: float = Field(ge=0)


class QuestionIn(BaseModel):
    id: Optional[int] = None
    number: str = Field(min_length=1, max_length=20)
    text: str = Field(min_length=1)
    max_marks: float = Field(gt=0)
    topics: list[str] = Field(default_factory=list)
    expected_answer: str = ""
    rubric: list[RubricCriterion] = Field(default_factory=list)
    important_concepts: list[str] = Field(default_factory=list)
    partial_marking: str = ""
    subquestions: list[SubQuestion] = Field(default_factory=list)

    @field_validator("max_marks")
    @classmethod
    def check_max_marks(cls, v: float) -> float:
        if abs(v * 2 - round(v * 2)) > 1e-6:
            raise ValueError("max_marks must be in 0.5 increments.")
        return round(float(v) * 2) / 2.0


class QuestionsUpdateRequest(BaseModel):
    questions: list[QuestionIn] = Field(min_length=1)


class QuestionOut(BaseModel):
    id: int
    exam_id: int
    number: str
    text: str
    max_marks: float
    topics: list[str]
    expected_answer: str
    rubric: list[dict[str, Any]]
    important_concepts: list[str]
    partial_marking: str
    subquestions: list[dict[str, Any]]


# --- Subjects ---
class SubjectCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    code: Optional[str] = Field(default=None, max_length=50)
    description: Optional[str] = Field(default=None, max_length=500)
    student_ids: list[int] = Field(default_factory=list)


class SubjectUpdateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    code: Optional[str] = Field(default=None, max_length=50)
    description: Optional[str] = Field(default=None, max_length=500)
    student_ids: list[int] = Field(default_factory=list)


class SubjectOut(BaseModel):
    id: int
    name: str
    code: Optional[str] = None
    description: Optional[str] = None
    student_count: int = 0
    exam_count: int = 0
    created_at: str


class SubjectDetailOut(SubjectOut):
    students: list[UserOut] = Field(default_factory=list)
    exams: list["ExamSummaryOut"] = Field(default_factory=list)


# --- Exams ---
class ExamSummaryOut(BaseModel):
    id: int
    subject_id: Optional[int] = None
    title: str
    subject: str
    status: str
    is_confirmed: bool
    error: Optional[str] = None
    question_count: int = 0
    total_marks: float = 0.0
    script_count: int = 0
    needs_review_count: int = 0
    approved_count: int = 0
    has_qp: bool = False
    has_key: bool = False
    has_scheme: bool = False
    created_at: str


class ScriptSummaryOut(BaseModel):
    id: int
    exam_id: int
    student_id: int
    student_name: str
    student_email: str
    roll_number: Optional[str] = None
    class_name: Optional[str] = None
    page_count: int
    status: str
    error: Optional[str] = None
    total_marks: float = 0.0
    max_marks: float = 0.0
    needs_review_answers: int = 0
    created_at: str
    updated_at: str
    approved_at: Optional[str] = None


class ExamDetailOut(ExamSummaryOut):
    questions: list[QuestionOut]
    scripts: list[ScriptSummaryOut]


# --- Scripts & Answers (Professor View) ---
class AuditOut(BaseModel):
    id: int
    answer_id: int
    user_id: int
    user_name: str
    old_marks: Optional[float]
    new_marks: Optional[float]
    old_feedback: Optional[str]
    new_feedback: Optional[str]
    reason: str
    created_at: str


class AnswerProfessorOut(BaseModel):
    id: int
    script_id: int
    question_id: int
    question_number: str
    question_text: str
    max_marks: float
    topics: list[str]
    expected_answer: str
    rubric: list[dict[str, Any]]
    important_concepts: list[str]
    partial_marking: str
    extracted_answer: str
    page_references: list[int]
    criterion_marks: list[dict[str, Any]]
    missing_concepts: list[str]
    confidence_hint: str
    confidence_score: float
    ocr_uncertain: bool
    review_flag: bool
    review_reason: str
    is_blank: bool
    suggested_marks: float
    suggested_feedback: str
    final_marks: float
    final_feedback: str
    review_status: str
    audits: list[AuditOut] = Field(default_factory=list)


class ScriptDetailProfessorOut(BaseModel):
    id: int
    exam_id: int
    exam_title: str
    subject: str
    student_id: int
    student_name: str
    student_email: str
    roll_number: Optional[str] = None
    class_name: Optional[str] = None
    page_count: int
    status: str
    error: Optional[str] = None
    total_suggested_marks: float
    total_final_marks: float
    max_marks: float
    created_at: str
    updated_at: str
    approved_at: Optional[str] = None
    answers: list[AnswerProfessorOut]


class ScriptStatusOut(BaseModel):
    id: int
    status: str
    error: Optional[str] = None
    page_count: int
    updated_at: str


class AnswerUpdateRequest(BaseModel):
    final_marks: Optional[float] = None
    final_feedback: Optional[str] = None
    extracted_answer: Optional[str] = None
    reason: str = "Professor review adjustment"


# --- Professor Dashboard ---
class ActivityItemOut(BaseModel):
    id: str
    kind: str
    message: str
    timestamp: str
    link: Optional[str] = None


class ProfessorDashboardOut(BaseModel):
    total_exams: int
    total_scripts: int
    awaiting_review: int
    approved_evaluations: int
    failed_scripts: int
    recent_exams: list[ExamSummaryOut]
    recent_activity: list[ActivityItemOut]
    subject_breakdown: list[dict[str, Any]]


# --- Consistency Check ---
class ConsistencyFlagItem(BaseModel):
    question_id: int
    question_number: str
    script_a_id: int
    student_a_name: str
    marks_a: float
    script_b_id: int
    student_b_name: str
    marks_b: float
    similarity_indication: str
    reason: str
    excerpt_a: str
    excerpt_b: str


class ConsistencyCheckResponse(BaseModel):
    exam_id: int
    checked_pairs: int
    flags: list[ConsistencyFlagItem]
    note: str = "Consistency checks only flag potential discrepancies and never modify marks automatically."


# --- Class Analytics & Weak Topics ---
class ClassTopicWeaknessOut(BaseModel):
    topic: str
    obtained_marks: float
    max_marks: float
    percentage: float
    classification: Literal["Weak", "Developing", "Strong"]
    answer_count: int


class ClassPerformanceOut(BaseModel):
    class_name: str
    enrolled_count: int
    script_count: int
    evaluated_count: int
    approved_count: int
    average_marks: float
    average_percentage: float
    max_marks: float
    highest_percentage: float
    lowest_percentage: float
    weak_topics: list[ClassTopicWeaknessOut] = Field(default_factory=list)
    topics: list[ClassTopicWeaknessOut] = Field(default_factory=list)


class ExamClassAnalyticsOut(BaseModel):
    exam_id: int
    exam_title: str
    available_classes: list[str]
    classes: list[ClassPerformanceOut]


# --- Student Module (strictly sanitized — NO answer keys, NO suggested_marks, NO expected_points before grading) ---
class StudentAnswerOut(BaseModel):
    id: int
    question_id: int
    question_number: str
    question_text: str
    max_marks: float
    topics: list[str]
    extracted_answer: str
    page_references: list[int]
    criterion_marks: list[dict[str, Any]]
    missing_concepts: list[str]
    final_marks: float
    final_feedback: str
    weak_topics: list[str]


class StudentResultSummaryOut(BaseModel):
    script_id: int
    exam_id: int
    exam_title: str
    subject: str
    total_marks: float
    max_marks: float
    percentage: float
    weak_topics: list[str]
    approved_at: Optional[str] = None
    page_count: int


class StudentScriptDetailOut(BaseModel):
    script_id: int
    exam_id: int
    exam_title: str
    subject: str
    student_name: str
    roll_number: Optional[str] = None
    page_count: int
    total_marks: float
    max_marks: float
    percentage: float
    weak_topics: list[str]
    approved_at: Optional[str] = None
    answers: list[StudentAnswerOut]
    reevaluation: Optional["ReevaluationRequestOut"] = None


# --- Re-evaluation ---
class ReevaluationItemIn(BaseModel):
    answer_id: int
    reason: str = Field(min_length=1, max_length=1000)


class ReevaluationCreateRequest(BaseModel):
    items: list[ReevaluationItemIn] = Field(min_length=1)


class ReevaluationItemOut(BaseModel):
    id: int
    answer_id: int
    question_id: int
    question_number: str
    question_text: str
    max_marks: float
    extracted_answer: str = ""
    student_reason: str
    old_marks: float
    new_marks: Optional[float] = None
    faculty_explanation: Optional[str] = None
    status: str


class ReevaluationRequestOut(BaseModel):
    id: int
    script_id: int
    exam_id: int
    exam_title: str
    subject: str
    student_id: int
    student_name: str
    roll_number: Optional[str] = None
    status: str
    created_at: str
    resolved_at: Optional[str] = None
    items: list[ReevaluationItemOut] = Field(default_factory=list)


class ReevaluationResolveItemIn(BaseModel):
    item_id: int
    new_marks: float
    faculty_explanation: str = Field(default="", max_length=1500)


class ReevaluationResolveRequest(BaseModel):
    items: list[ReevaluationResolveItemIn] = Field(min_length=1)


class ChatMessageOut(BaseModel):
    id: int
    script_id: int
    role: Literal["student", "assistant"]
    text: str
    references: dict[str, Any]
    created_at: str


class ChatSendRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    question_id: Optional[int] = None
    selected_text: Optional[str] = Field(default=None, max_length=1500)


class ChatSendResponse(BaseModel):
    student_message: ChatMessageOut
    assistant_message: ChatMessageOut
    follow_up_suggestions: list[str] = Field(default_factory=list)


# --- Practice Module ---
class PracticeGenerateRequest(BaseModel):
    topic: str = Field(min_length=1, max_length=120)
    kind: Literal["conceptual", "application", "descriptive"] = "conceptual"
    difficulty: Literal["easy", "medium", "hard"] = "medium"


class PracticeAttemptOut(BaseModel):
    id: int
    answer: str
    marks: float
    feedback: str
    missing_points: list[str]
    explanation: str
    created_at: str


class PracticeQuestionOut(BaseModel):
    id: int
    script_id: int
    topic: str
    kind: str
    difficulty: str
    text: str
    max_marks: float
    hint: str
    created_at: str
    attempts: list[PracticeAttemptOut] = Field(default_factory=list)


class PracticeSubmitRequest(BaseModel):
    answer: str = Field(min_length=1, max_length=5000)


class PracticeSubmitResponse(BaseModel):
    attempt: PracticeAttemptOut
    max_marks: float
    topic: str


# --- Progress & Analytics ---
class TopicProgressOut(BaseModel):
    topic: str
    obtained_marks: float
    max_marks: float
    percentage: float
    classification: Literal["Weak", "Developing", "Strong"]
    question_count: int
    missing_concepts: list[str]


class ExamScorePointOut(BaseModel):
    script_id: int
    exam_title: str
    subject: str
    total_marks: float
    max_marks: float
    percentage: float
    approved_at: Optional[str] = None


class PracticeScorePointOut(BaseModel):
    attempt_id: int
    question_id: int
    topic: str
    kind: str
    difficulty: str
    marks: float
    max_marks: float
    percentage: float
    created_at: str


class StudentProgressOut(BaseModel):
    total_exams: int
    average_percentage: float
    topics: list[TopicProgressOut]
    weak_topics: list[str]
    developing_topics: list[str]
    strong_topics: list[str]
    exam_scores: list[ExamScorePointOut]
    practice_scores: list[PracticeScorePointOut]
    practice_summary: dict[str, Any]
    missing_concept_items: list[dict[str, Any]]
