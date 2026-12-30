from datetime import datetime, timezone
from typing import Any, Optional
from sqlalchemy import Column, ForeignKey, JSON, UniqueConstraint
from sqlmodel import Field, Relationship, SQLModel


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(SQLModel, table=True):
    __tablename__ = "user"

    id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    email: str = Field(unique=True, index=True)
    password_hash: str
    role: str = Field(index=True)  # "professor" or "student"
    roll_number: Optional[str] = Field(default=None, index=True)
    class_name: Optional[str] = Field(default=None, index=True)  # e.g. "IOT A", "IOT B"

    sessions: list["Session"] = Relationship(
        back_populates="user",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )
    exams: list["Exam"] = Relationship(back_populates="professor")
    scripts: list["Script"] = Relationship(back_populates="student")


class Session(SQLModel, table=True):
    __tablename__ = "session"

    token: str = Field(primary_key=True)
    user_id: int = Field(
        sa_column=Column(ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    created_at: datetime = Field(default_factory=utcnow)
    expires_at: datetime

    user: Optional[User] = Relationship(back_populates="sessions")


class Subject(SQLModel, table=True):
    __tablename__ = "subject"

    id: Optional[int] = Field(default=None, primary_key=True)
    professor_id: int = Field(
        sa_column=Column(ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    name: str = Field(index=True)
    code: Optional[str] = Field(default=None)
    description: Optional[str] = Field(default=None)
    created_at: datetime = Field(default_factory=utcnow)

    enrollments: list["SubjectStudent"] = Relationship(
        back_populates="subject",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )
    exams: list["Exam"] = Relationship(back_populates="subject_ref")


class SubjectStudent(SQLModel, table=True):
    __tablename__ = "subjectstudent"
    __table_args__ = (UniqueConstraint("subject_id", "student_id", name="uq_subject_student"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    subject_id: int = Field(
        sa_column=Column(ForeignKey("subject.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    student_id: int = Field(
        sa_column=Column(ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    created_at: datetime = Field(default_factory=utcnow)

    subject: Optional[Subject] = Relationship(back_populates="enrollments")


class Exam(SQLModel, table=True):
    __tablename__ = "exam"

    id: Optional[int] = Field(default=None, primary_key=True)
    professor_id: int = Field(
        sa_column=Column(ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    subject_id: Optional[int] = Field(
        default=None,
        sa_column=Column(ForeignKey("subject.id", ondelete="SET NULL"), nullable=True, index=True),
    )
    title: str
    subject: str = Field(index=True)
    status: str = Field(default="processing", index=True)  # processing | ready | failed
    is_confirmed: bool = Field(default=False, index=True)
    error: Optional[str] = Field(default=None)
    qp_path: Optional[str] = Field(default=None)
    key_path: Optional[str] = Field(default=None)
    scheme_path: Optional[str] = Field(default=None)
    source_hash: Optional[str] = Field(default=None)
    created_at: datetime = Field(default_factory=utcnow)

    professor: Optional[User] = Relationship(back_populates="exams")
    subject_ref: Optional[Subject] = Relationship(back_populates="exams")
    questions: list["Question"] = Relationship(
        back_populates="exam",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )
    scripts: list["Script"] = Relationship(
        back_populates="exam",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class Question(SQLModel, table=True):
    __tablename__ = "question"

    id: Optional[int] = Field(default=None, primary_key=True)
    exam_id: int = Field(
        sa_column=Column(ForeignKey("exam.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    number: str
    text: str
    max_marks: float
    topics: list[str] = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    expected_answer: str = Field(default="")
    rubric: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    important_concepts: list[str] = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    partial_marking: str = Field(default="")
    subquestions: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON, nullable=False))

    exam: Optional[Exam] = Relationship(back_populates="questions")
    answers: list["Answer"] = Relationship(
        back_populates="question",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class Script(SQLModel, table=True):
    __tablename__ = "script"
    __table_args__ = (UniqueConstraint("exam_id", "student_id", name="uq_script_exam_student"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    exam_id: int = Field(
        sa_column=Column(ForeignKey("exam.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    student_id: int = Field(
        sa_column=Column(ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    roll_number: Optional[str] = Field(default=None)
    path: str
    page_count: int = Field(default=0)
    status: str = Field(default="uploaded", index=True)  # uploaded | processing | needs_review | approved | failed
    error: Optional[str] = Field(default=None)
    source_hash: Optional[str] = Field(default=None)
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
    approved_at: Optional[datetime] = Field(default=None)

    exam: Optional[Exam] = Relationship(back_populates="scripts")
    student: Optional[User] = Relationship(back_populates="scripts")
    answers: list["Answer"] = Relationship(
        back_populates="script",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )
    chat_messages: list["ChatMessage"] = Relationship(
        back_populates="script",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )
    practice_questions: list["PracticeQuestion"] = Relationship(
        back_populates="script",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class Answer(SQLModel, table=True):
    __tablename__ = "answer"
    __table_args__ = (UniqueConstraint("script_id", "question_id", name="uq_answer_script_question"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    script_id: int = Field(
        sa_column=Column(ForeignKey("script.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    question_id: int = Field(
        sa_column=Column(ForeignKey("question.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    ai_json: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    suggested_marks: float = Field(default=0.0)
    suggested_feedback: str = Field(default="")
    final_marks: float = Field(default=0.0)
    final_feedback: str = Field(default="")
    review_status: str = Field(default="needs_review", index=True)  # needs_review | reviewed | approved

    script: Optional[Script] = Relationship(back_populates="answers")
    question: Optional[Question] = Relationship(back_populates="answers")
    audits: list["Audit"] = Relationship(
        back_populates="answer",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class Audit(SQLModel, table=True):
    __tablename__ = "audit"

    id: Optional[int] = Field(default=None, primary_key=True)
    answer_id: int = Field(
        sa_column=Column(ForeignKey("answer.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    user_id: int = Field(
        sa_column=Column(ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    old_marks: Optional[float] = Field(default=None)
    new_marks: Optional[float] = Field(default=None)
    old_feedback: Optional[str] = Field(default=None)
    new_feedback: Optional[str] = Field(default=None)
    reason: str = Field(default="Professor edit")
    created_at: datetime = Field(default_factory=utcnow)

    answer: Optional[Answer] = Relationship(back_populates="audits")


class ChatMessage(SQLModel, table=True):
    __tablename__ = "chatmessage"

    id: Optional[int] = Field(default=None, primary_key=True)
    script_id: int = Field(
        sa_column=Column(ForeignKey("script.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    role: str  # "student" | "assistant"
    text: str
    references: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON, nullable=False))
    created_at: datetime = Field(default_factory=utcnow)

    script: Optional[Script] = Relationship(back_populates="chat_messages")


class PracticeQuestion(SQLModel, table=True):
    __tablename__ = "practicequestion"

    id: Optional[int] = Field(default=None, primary_key=True)
    student_id: int = Field(
        sa_column=Column(ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    script_id: int = Field(
        sa_column=Column(ForeignKey("script.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    topic: str = Field(index=True)
    kind: str  # conceptual | application | descriptive
    difficulty: str = Field(default="medium")  # easy | medium | hard
    text: str
    max_marks: float
    hint: str = Field(default="")
    expected_points: list[str] = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    created_at: datetime = Field(default_factory=utcnow)

    script: Optional[Script] = Relationship(back_populates="practice_questions")
    attempts: list["PracticeAttempt"] = Relationship(
        back_populates="question",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class PracticeAttempt(SQLModel, table=True):
    __tablename__ = "practiceattempt"

    id: Optional[int] = Field(default=None, primary_key=True)
    question_id: int = Field(
        sa_column=Column(ForeignKey("practicequestion.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    answer: str
    marks: float
    feedback: str
    missing_points: list[str] = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    explanation: str = Field(default="")
    created_at: datetime = Field(default_factory=utcnow)

    question: Optional[PracticeQuestion] = Relationship(back_populates="attempts")


class ReevaluationRequest(SQLModel, table=True):
    __tablename__ = "reevaluationrequest"
    __table_args__ = (UniqueConstraint("script_id", name="uq_reevaluation_script"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    script_id: int = Field(
        sa_column=Column(ForeignKey("script.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    student_id: int = Field(
        sa_column=Column(ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    status: str = Field(default="pending", index=True)  # pending | resolved
    created_at: datetime = Field(default_factory=utcnow)
    resolved_at: Optional[datetime] = Field(default=None)
    resolved_by: Optional[int] = Field(
        default=None,
        sa_column=Column(ForeignKey("user.id", ondelete="SET NULL"), nullable=True),
    )

    items: list["ReevaluationItem"] = Relationship(
        back_populates="request",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class ReevaluationItem(SQLModel, table=True):
    __tablename__ = "reevaluationitem"
    __table_args__ = (UniqueConstraint("request_id", "answer_id", name="uq_reeval_request_answer"),)

    id: Optional[int] = Field(default=None, primary_key=True)
    request_id: int = Field(
        sa_column=Column(ForeignKey("reevaluationrequest.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    answer_id: int = Field(
        sa_column=Column(ForeignKey("answer.id", ondelete="CASCADE"), nullable=False, index=True)
    )
    student_reason: str
    old_marks: float = Field(default=0.0)
    new_marks: Optional[float] = Field(default=None)
    faculty_explanation: Optional[str] = Field(default=None)
    status: str = Field(default="pending", index=True)  # pending | resolved

    request: Optional[ReevaluationRequest] = Relationship(back_populates="items")
