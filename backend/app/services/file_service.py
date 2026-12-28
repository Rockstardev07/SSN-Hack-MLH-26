import os
import re
import uuid
from pathlib import Path
from fastapi import HTTPException, UploadFile, status

from ..db import UPLOADS_DIR

MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "25"))
ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg", ".webp", ".txt"}


def _safe_filename(name: str) -> str:
    stem = Path(name).stem
    ext = Path(name).suffix.lower()
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "_", stem)[:48] or "file"
    return f"{cleaned}_{uuid.uuid4().hex[:10]}{ext}"


def save_upload(file: UploadFile, subdir: str, allowed_exts: set[str] | None = None) -> str:
    exts = allowed_exts or ALLOWED_EXTENSIONS
    if not file.filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing filename.")
    ext = Path(file.filename).suffix.lower()
    if ext not in exts:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(exts))}.",
        )

    target_dir = (UPLOADS_DIR / subdir).resolve()
    if not str(target_dir).startswith(str(UPLOADS_DIR.resolve())):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid upload path.")
    target_dir.mkdir(parents=True, exist_ok=True)

    filename = _safe_filename(file.filename)
    target_path = target_dir / filename

    total = 0
    max_bytes = MAX_UPLOAD_MB * 1024 * 1024
    try:
        with target_path.open("wb") as out:
            while True:
                chunk = file.file.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > max_bytes:
                    out.close()
                    target_path.unlink(missing_ok=True)
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"File exceeds maximum size of {MAX_UPLOAD_MB} MB.",
                    )
                out.write(chunk)
    finally:
        file.file.close()

    return target_path.relative_to(UPLOADS_DIR.resolve()).as_posix()


def resolve_stored_path(rel_path: str | None) -> Path:
    if not rel_path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found.")
    full = (UPLOADS_DIR / rel_path).resolve()
    if not str(full).startswith(str(UPLOADS_DIR.resolve())) or not full.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found.")
    return full
