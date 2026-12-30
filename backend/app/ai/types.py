from typing import Literal
from pydantic import BaseModel, Field


class ExtractedCriterion(BaseModel):
    criterion: str
    max_marks: float = Field(ge=0.5)
    description: str = ""


class ExtractedSubQuestion(BaseModel):
    label: str
    text: str
    max_marks: float = Field(ge=0.0)


class ExtractedQuestion(BaseModel):
    number: str
    text: str
    max_marks: float = Field(gt=0)
    topics: list[str] = Field(default_factory=list)
    expected_answer: str = ""
    rubric: list[ExtractedCriterion] = Field(default_factory=list)
    important_concepts: list[str] = Field(default_factory=list)
    partial_marking: str = ""
    subquestions: list[ExtractedSubQuestion] = Field(default_factory=list)


class ExamExtractionResult(BaseModel):
    questions: list[ExtractedQuestion] = Field(min_length=1)


class EvaluatedCriterion(BaseModel):
    criterion: str
    awarded_marks: float
    max_marks: float
    met: Literal["yes", "no", "unclear"] = "yes"
    evidence: str = ""
    comment: str = ""


class EvaluatedQuestion(BaseModel):
    question_number: str
    extracted_answer: str
    suggested_marks: float
    criterion_marks: list[EvaluatedCriterion] = Field(default_factory=list)
    feedback: str
    missing_concepts: list[str] = Field(default_factory=list)
    confidence_score: float = Field(ge=0.0, le=1.0, default=0.8)
    confidence_hint: Literal["high", "medium", "low"] = "medium"
    ocr_uncertain: bool = False
    is_blank: bool = False
    review_flag: bool = False
    review_reason: str = ""
    page_references: list[int] = Field(default_factory=list)


class ScriptEvaluationResult(BaseModel):
    answers: list[EvaluatedQuestion]


class TranscribedSegment(BaseModel):
    question_number: str
    page_number: int
    is_continuation: bool = False
    text: str = ""
    ocr_uncertain: bool = False


class PageBatchTranscriptionResult(BaseModel):
    segments: list[TranscribedSegment] = Field(default_factory=list)


class QuestionBatchEvaluationResult(BaseModel):
    answers: list[EvaluatedQuestion] = Field(default_factory=list)


class TutorReplyResult(BaseModel):
    reply: str
    follow_up_suggestions: list[str] = Field(default_factory=list)


class PracticeGenerationResult(BaseModel):
    text: str
    max_marks: float = Field(gt=0)
    expected_points: list[str] = Field(min_length=1)
    hint: str = ""


class PracticeGradingResult(BaseModel):
    marks: float
    feedback: str
    missing_points: list[str] = Field(default_factory=list)
    explanation: str = ""


class ConsistencyFlagResult(BaseModel):
    question_number: str
    script_a_id: int
    script_b_id: int
    similarity_indication: Literal["high", "moderate"] = "high"
    reason: str


class ConsistencyCheckResult(BaseModel):
    flags: list[ConsistencyFlagResult] = Field(default_factory=list)
