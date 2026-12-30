import base64
import io
from pathlib import Path
import pymupdf as fitz  # PyMuPDF
from PIL import Image, ImageChops, ImageFilter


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


def _is_blank_pil(img: Image.Image) -> bool:
    gray = img.convert("L")
    # Subtract local blurred background so shadowed/gray/dark blank photos are detected accurately
    bg = gray.filter(ImageFilter.GaussianBlur(radius=12))
    diff = ImageChops.subtract(bg, gray)
    hist = diff.histogram()
    total = sum(hist) or 1
    ink = sum(hist[28:])
    return (ink / total) < 0.0015


def _safe_crop_margins(img: Image.Image, pad_px: int = 24) -> Image.Image:
    gray = img.convert("L")
    # Invert so non-white (< 245) becomes non-zero for getbbox
    mask = gray.point(lambda p: 255 if p < 245 else 0)
    bbox = mask.getbbox()
    if not bbox:
        return img
    w, h = img.size
    left = max(0, bbox[0] - pad_px)
    top = max(0, bbox[1] - pad_px)
    right = min(w, bbox[2] + pad_px)
    bottom = min(h, bbox[3] + pad_px)
    # Only crop if it preserves at least 40% of width & height (safety guard for handwriting)
    if (right - left) < 0.4 * w or (bottom - top) < 0.4 * h:
        return img
    if left == 0 and top == 0 and right == w and bottom == h:
        return img
    return img.crop((left, top, right, bottom))


def render_pages_for_ai(
    file_path: Path,
    dpi: int = 100,
    max_pages: int = 20,
    jpg_quality: int = 75,
    page_texts: list[str] | None = None,
) -> list[tuple[int, str]]:
    """Render non-blank pages as safely-cropped base64 JPEGs, returning (1-indexed page_no, b64)."""
    ext = file_path.suffix.lower()
    if ext in {".png", ".jpg", ".jpeg", ".webp"}:
        with Image.open(file_path) as img:
            rgb = _safe_crop_margins(img.convert("RGB"))
            buf = io.BytesIO()
            rgb.save(buf, format="JPEG", quality=jpg_quality, optimize=True)
            return [(1, base64.b64encode(buf.getvalue()).decode("utf-8"))]
    if ext != ".pdf":
        return []
    out: list[tuple[int, str]] = []
    with fitz.open(str(file_path)) as doc:
        zoom = dpi / 72.0
        for i in range(min(len(doc), max_pages)):
            pix = doc[i].get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
            pil_img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            has_text = bool(page_texts and i < len(page_texts) and page_texts[i].strip())
            if not has_text and _is_blank_pil(pil_img):
                continue
            cropped = _safe_crop_margins(pil_img)
            buf = io.BytesIO()
            cropped.save(buf, format="JPEG", quality=jpg_quality, optimize=True)
            out.append((i + 1, base64.b64encode(buf.getvalue()).decode("utf-8")))
    return out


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
