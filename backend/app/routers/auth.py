from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlmodel import Session as DBSession, select

from ..auth import (
    SESSION_COOKIE_NAME,
    SESSION_HOURS,
    create_session,
    delete_session,
    get_current_token,
    get_current_user,
    require_professor,
    verify_password,
)
from ..contracts import LoginRequest, LoginResponse, UserOut
from ..db import get_session
from ..models import User

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, response: Response, db: DBSession = Depends(get_session)):
    email = payload.email.strip().lower()
    user = db.exec(select(User).where(User.email == email)).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    auth_session = create_session(db, user)
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=auth_session.token,
        httponly=True,
        samesite="lax",
        max_age=SESSION_HOURS * 3600,
        path="/",
    )
    return LoginResponse(
        token=auth_session.token,
        user=UserOut(
            id=user.id,  # type: ignore[arg-type]
            name=user.name,
            email=user.email,
            role=user.role,  # type: ignore[arg-type]
            roll_number=user.roll_number,
        ),
    )


@router.post("/logout")
def logout(
    response: Response,
    token: str | None = Depends(get_current_token),
    db: DBSession = Depends(get_session),
):
    delete_session(db, token)
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return {"ok": True}


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return UserOut(
        id=user.id,  # type: ignore[arg-type]
        name=user.name,
        email=user.email,
        role=user.role,  # type: ignore[arg-type]
        roll_number=user.roll_number,
    )


@router.get("/students", response_model=list[UserOut])
def list_students(
    _prof: User = Depends(require_professor),
    db: DBSession = Depends(get_session),
):
    students = db.exec(select(User).where(User.role == "student").order_by(User.name.asc())).all()
    return [
        UserOut(
            id=s.id,  # type: ignore[arg-type]
            name=s.name,
            email=s.email,
            role="student",
            roll_number=s.roll_number,
        )
        for s in students
    ]
