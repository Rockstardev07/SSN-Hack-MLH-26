from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session as DBSession, select

from ..auth import require_professor
from ..contracts import (
    SubjectCreateRequest,
    SubjectDetailOut,
    SubjectOut,
    SubjectUpdateRequest,
    UserOut,
)
from ..db import get_session
from ..models import Exam, Subject, SubjectStudent, User
from .exams import _build_exam_summary, delete_exam_with_files

router = APIRouter(prefix="/subjects", tags=["subjects"])


def _get_owned_subject(db: DBSession, subject_id: int, professor: User) -> Subject:
    subj = db.get(Subject, subject_id)
    if not subj or subj.professor_id != professor.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found.")
    return subj


def _build_subject_out(db: DBSession, subj: Subject) -> SubjectOut:
    enrollments = db.exec(select(SubjectStudent).where(SubjectStudent.subject_id == subj.id)).all()
    exams = db.exec(select(Exam).where(Exam.subject_id == subj.id)).all()
    return SubjectOut(
        id=subj.id,  # type: ignore[arg-type]
        name=subj.name,
        code=subj.code,
        description=subj.description,
        student_count=len(enrollments),
        exam_count=len(exams),
        created_at=subj.created_at.isoformat(),
    )


def _build_subject_detail(db: DBSession, subj: Subject) -> SubjectDetailOut:
    enrollments = db.exec(select(SubjectStudent).where(SubjectStudent.subject_id == subj.id)).all()
    student_ids = [e.student_id for e in enrollments]
    students = (
        db.exec(select(User).where(User.id.in_(student_ids), User.role == "student").order_by(User.name.asc())).all()
        if student_ids
        else []
    )
    exams = db.exec(
        select(Exam).where(Exam.subject_id == subj.id).order_by(Exam.created_at.desc())
    ).all()
    return SubjectDetailOut(
        id=subj.id,  # type: ignore[arg-type]
        name=subj.name,
        code=subj.code,
        description=subj.description,
        student_count=len(students),
        exam_count=len(exams),
        created_at=subj.created_at.isoformat(),
        students=[
            UserOut(
                id=s.id,  # type: ignore[arg-type]
                name=s.name,
                email=s.email,
                role="student",
                roll_number=s.roll_number,
                class_name=s.class_name,
            )
            for s in students
        ],
        exams=[_build_exam_summary(db, e) for e in exams],
    )


def _sync_enrollments(db: DBSession, subject_id: int, student_ids: list[int]) -> None:
    unique_ids = sorted(set(student_ids))
    if unique_ids:
        valid_students = db.exec(
            select(User).where(User.id.in_(unique_ids), User.role == "student")
        ).all()
        valid_ids = {s.id for s in valid_students if s.id is not None}
    else:
        valid_ids = set()

    existing = db.exec(select(SubjectStudent).where(SubjectStudent.subject_id == subject_id)).all()
    existing_map = {e.student_id: e for e in existing}

    for sid, row in existing_map.items():
        if sid not in valid_ids:
            db.delete(row)

    for sid in valid_ids:
        if sid not in existing_map:
            db.add(SubjectStudent(subject_id=subject_id, student_id=sid))
    db.commit()


@router.get("", response_model=list[SubjectOut])
def list_subjects(
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    subjects = db.exec(
        select(Subject).where(Subject.professor_id == prof.id).order_by(Subject.created_at.desc())
    ).all()
    return [_build_subject_out(db, s) for s in subjects]


@router.post("", response_model=SubjectDetailOut, status_code=status.HTTP_201_CREATED)
def create_subject(
    payload: SubjectCreateRequest,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Subject name is required.")

    subj = Subject(
        professor_id=prof.id,  # type: ignore[arg-type]
        name=clean_name,
        code=payload.code.strip() if payload.code else None,
        description=payload.description.strip() if payload.description else None,
        created_at=datetime.now(timezone.utc),
    )
    db.add(subj)
    db.commit()
    db.refresh(subj)

    _sync_enrollments(db, subj.id, payload.student_ids)  # type: ignore[arg-type]
    return _build_subject_detail(db, subj)


@router.get("/{subject_id}", response_model=SubjectDetailOut)
def get_subject(
    subject_id: int,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    subj = _get_owned_subject(db, subject_id, prof)
    return _build_subject_detail(db, subj)


@router.put("/{subject_id}", response_model=SubjectDetailOut)
def update_subject(
    subject_id: int,
    payload: SubjectUpdateRequest,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    subj = _get_owned_subject(db, subject_id, prof)
    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Subject name is required.")

    subj.name = clean_name
    subj.code = payload.code.strip() if payload.code else None
    subj.description = payload.description.strip() if payload.description else None
    db.add(subj)
    db.commit()

    # Keep exam.subject label in sync when subject is renamed
    linked_exams = db.exec(select(Exam).where(Exam.subject_id == subj.id)).all()
    for ex in linked_exams:
        ex.subject = clean_name
        db.add(ex)
    db.commit()

    _sync_enrollments(db, subj.id, payload.student_ids)  # type: ignore[arg-type]
    db.refresh(subj)
    return _build_subject_detail(db, subj)


@router.delete("/{subject_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_subject(
    subject_id: int,
    prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    subj = _get_owned_subject(db, subject_id, prof)
    exams = db.exec(select(Exam).where(Exam.subject_id == subj.id)).all()
    for ex in exams:
        delete_exam_with_files(db, ex)

    db.delete(subj)
    db.commit()
    return None
