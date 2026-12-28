import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import Cookie, Depends, Header, HTTPException, status
from sqlmodel import Session as DBSession, select

from .db import get_session
from .models import Session as AuthSession, User

SESSION_COOKIE_NAME = "edulens_session"
SESSION_HOURS = int(os.getenv("SESSION_HOURS", "24"))


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1)
    return f"scrypt${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, salt_hex, dk_hex = stored_hash.split("$", 2)
        if scheme != "scrypt":
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(dk_hex)
        actual = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def create_session(db: DBSession, user: User) -> AuthSession:
    token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    auth_session = AuthSession(
        token=token,
        user_id=user.id,  # type: ignore[arg-type]
        created_at=now,
        expires_at=now + timedelta(hours=SESSION_HOURS),
    )
    db.add(auth_session)
    db.commit()
    db.refresh(auth_session)
    return auth_session


def _extract_token(
    authorization: Optional[str],
    cookie_token: Optional[str],
) -> Optional[str]:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    if cookie_token:
        return cookie_token.strip()
    return None


def _ensure_aware(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def get_current_user(
    authorization: Optional[str] = Header(default=None),
    edulens_session: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE_NAME),
    db: DBSession = Depends(get_session),
) -> User:
    token = _extract_token(authorization, edulens_session)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    auth_session = db.get(AuthSession, token)
    if not auth_session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session.",
        )

    if _ensure_aware(auth_session.expires_at) < datetime.now(timezone.utc):
        db.delete(auth_session)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )

    user = db.get(User, auth_session.user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found.",
        )
    return user


def get_current_token(
    authorization: Optional[str] = Header(default=None),
    edulens_session: Optional[str] = Cookie(default=None, alias=SESSION_COOKIE_NAME),
) -> Optional[str]:
    return _extract_token(authorization, edulens_session)


def require_professor(user: User = Depends(get_current_user)) -> User:
    if user.role != "professor":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Professor access required.",
        )
    return user


def require_student(user: User = Depends(get_current_user)) -> User:
    if user.role != "student":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Student access required.",
        )
    return user


def delete_session(db: DBSession, token: Optional[str]) -> None:
    if not token:
        return
    auth_session = db.exec(select(AuthSession).where(AuthSession.token == token)).first()
    if auth_session:
        db.delete(auth_session)
        db.commit()
