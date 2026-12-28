import base64
import io
from pathlib import Path
import pymupdf as fitz  # PyMuPDF
from PIL import Image


def get_page_count(file_path: Path) -> int:
    if file_path.suffix.lower() != ".pdf":
        return 1
    with fitz.open(str(file_path)) as doc:
        return max(0, len(doc))


def extract_text_from_document(file_path: Path) -> tuple[str, list[str]]:
    """Return (combined_text, per_page_texts). Works for PDF and TXT files."""
    ext = file_path.suffix.lower()
    if ext == ".txt":
        text = file_path.read_text(encoding="utf-8", errors="ignore")
        return text, [text]
    if ext != ".pdf":
        return "", []
    pages: list[str] = []
    with fitz.open(str(file_path)) as doc:
        for page in doc:
            pages.append(page.get_text("text"))
    return "\n\n".join(pages), pages


def render_page_png(file_path: Path, page_number: int, dpi: int = 140) -> bytes:
    """Render 1-indexed PDF page (or return image bytes for image uploads) as PNG."""
    ext = file_path.suffix.lower()
    if ext in {".png", ".jpg", ".jpeg", ".webp"}:
        if page_number != 1:
            raise ValueError("Image document only has page 1.")
        return file_path.read_bytes()
    if ext != ".pdf":
        raise ValueError("Cannot render non-PDF/non-image document.")
    with fitz.open(str(file_path)) as doc:
        if page_number < 1 or page_number > len(doc):
            raise IndexError(f"Page {page_number} out of range (1..{len(doc)}).")
        page = doc[page_number - 1]
        zoom = dpi / 72.0
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
        return pix.tobytes("png")


def render_all_pages_b64(
    file_path: Path,
    dpi: int = 100,
    max_pages: int = 15,
    jpg_quality: int = 75,
) -> list[str]:
    """Render PDF pages (or uploaded images) as base64-encoded compressed JPEGs for AI evaluation."""
    ext = file_path.suffix.lower()
    if ext in {".png", ".jpg", ".jpeg", ".webp"}:
        with Image.open(file_path) as img:
            rgb = img.convert("RGB")
            buf = io.BytesIO()
            rgb.save(buf, format="JPEG", quality=jpg_quality, optimize=True)
            return [base64.b64encode(buf.getvalue()).decode("utf-8")]
    if ext != ".pdf":
        return []
    images: list[str] = []
    with fitz.open(str(file_path)) as doc:
        zoom = dpi / 72.0
        for i in range(min(len(doc), max_pages)):
            pix = doc[i].get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
            jpeg_bytes = pix.tobytes("jpeg", jpg_quality=jpg_quality)
            images.append(base64.b64encode(jpeg_bytes).decode("utf-8"))
    return images
