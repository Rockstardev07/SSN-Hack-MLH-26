"""Screen capture utilities for the EduLens Screen-Based Learning Agent."""
from __future__ import annotations

import hashlib
import io
import tkinter as tk
from dataclasses import dataclass
from typing import Callable

import mss
from PIL import Image, ImageChops, ImageStat


@dataclass
class CaptureResult:
    jpeg_bytes: bytes
    image: Image.Image
    width: int
    height: int
    left: int
    top: int
    region: tuple[int, int, int, int] | None  # (left, top, width, height)


def _compress_image(img: Image.Image, max_side: int = 1280, quality: int = 75) -> bytes:
    rgb = img.convert("RGB")
    w, h = rgb.size
    if max(w, h) > max_side:
        scale = max_side / float(max(w, h))
        rgb = rgb.resize((int(w * scale), int(h * scale)), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    rgb.save(buf, format="JPEG", quality=quality, optimize=True)
    return buf.getvalue()


def _active_monitor(sct: mss.mss) -> dict[str, int]:
    """Return the monitor containing the mouse cursor (falls back to primary monitor)."""
    monitors = sct.monitors[1:] if len(sct.monitors) > 1 else sct.monitors
    try:
        import ctypes

        class POINT(ctypes.Structure):
            _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]

        pt = POINT()
        if ctypes.windll.user32.GetCursorPos(ctypes.byref(pt)):
            for m in monitors:
                if (
                    m["left"] <= pt.x < m["left"] + m["width"]
                    and m["top"] <= pt.y < m["top"] + m["height"]
                ):
                    return m
    except Exception:
        pass
    return monitors[0]


def capture_screen(region: tuple[int, int, int, int] | None = None) -> CaptureResult:
    """Capture the active monitor (where the cursor is) or a specific region."""
    with mss.mss() as sct:
        if region is not None:
            left, top, width, height = region
            monitor = {"left": left, "top": top, "width": width, "height": height}
        else:
            monitor = _active_monitor(sct)
        raw = sct.grab(monitor)
        img = Image.frombytes("RGB", raw.size, raw.bgra, "raw", "BGRX")

    jpeg = _compress_image(img)
    return CaptureResult(
        jpeg_bytes=jpeg,
        image=img,
        width=img.width,
        height=img.height,
        left=monitor["left"],
        top=monitor["top"],
        region=region,
    )


def screen_diff_score(a: Image.Image | None, b: Image.Image) -> float:
    """Return a normalized 0..100 visual difference score between two frames."""
    if a is None:
        return 100.0
    small_a = a.convert("L").resize((64, 36))
    small_b = b.convert("L").resize((64, 36))
    diff = ImageChops.difference(small_a, small_b)
    stat = ImageStat.Stat(diff)
    return float(stat.mean[0]) / 255.0 * 100.0


def image_hash(img: Image.Image) -> str:
    tiny = img.convert("L").resize((16, 16))
    return hashlib.md5(tiny.tobytes()).hexdigest()


class RegionSelector:
    """Fullscreen translucent drag-to-select overlay with reliable ESC / right-click cancel."""

    def __init__(self, parent: tk.Tk, on_selected: Callable[[tuple[int, int, int, int] | None], None]):
        self.parent = parent
        self.on_selected = on_selected
        self.start_x = 0
        self.start_y = 0
        self.rect_id: int | None = None
        self._done = False

        self.win = tk.Toplevel(parent)
        self.win.attributes("-fullscreen", True)
        self.win.attributes("-topmost", True)
        self.win.attributes("-alpha", 0.30)
        self.win.configure(bg="#0F172A")
        self.win.config(cursor="cross")

        self.canvas = tk.Canvas(self.win, bg="#0F172A", highlightthickness=0)
        self.canvas.pack(fill=tk.BOTH, expand=True)

        sw = self.win.winfo_screenwidth()
        self.canvas.create_text(
            sw // 2,
            38,
            text="Drag to select a region  •  Press ESC or Right-Click to cancel",
            fill="#F8FAFC",
            font=("Segoe UI", 13, "bold"),
        )

        # Clickable Cancel pill so there is always an obvious way out
        cancel_btn = tk.Button(
            self.win, text="Cancel (ESC)", command=self._cancel,
            bg="#FFFFFF", fg="#0F172A", activebackground="#EEF2FF",
            relief=tk.FLAT, bd=0, padx=14, pady=6,
            font=("Segoe UI", 9, "bold"), cursor="hand2",
        )
        cancel_btn.place(x=sw // 2, y=72, anchor="center")

        self.canvas.bind("<ButtonPress-1>", self._on_press)
        self.canvas.bind("<B1-Motion>", self._on_drag)
        self.canvas.bind("<ButtonRelease-1>", self._on_release)
        self.canvas.bind("<Button-3>", lambda _e: self._cancel())
        self.win.bind("<Escape>", lambda _e: self._cancel())
        self.canvas.bind("<Escape>", lambda _e: self._cancel())
        self.win.protocol("WM_DELETE_WINDOW", self._cancel)

        # Force focus & grab so ESC works immediately without clicking first
        self.win.update_idletasks()
        self.win.lift()
        self.win.focus_force()
        self.canvas.focus_set()
        try:
            self.win.grab_set()
        except tk.TclError:
            pass

    def _finish(self, region: tuple[int, int, int, int] | None) -> None:
        if self._done:
            return
        self._done = True
        try:
            self.win.grab_release()
        except tk.TclError:
            pass
        try:
            self.win.destroy()
        except tk.TclError:
            pass
        self.on_selected(region)

    def _on_press(self, event: tk.Event) -> None:
        self.start_x = event.x_root
        self.start_y = event.y_root
        if self.rect_id:
            self.canvas.delete(self.rect_id)
        self.rect_id = self.canvas.create_rectangle(
            event.x, event.y, event.x, event.y,
            outline="#4F46E5", width=3, fill="#818CF8", stipple="gray25",
        )

    def _on_drag(self, event: tk.Event) -> None:
        if self.rect_id:
            self.canvas.coords(
                self.rect_id,
                self.start_x - self.win.winfo_rootx(),
                self.start_y - self.win.winfo_rooty(),
                event.x,
                event.y,
            )

    def _on_release(self, event: tk.Event) -> None:
        x1, y1 = min(self.start_x, event.x_root), min(self.start_y, event.y_root)
        x2, y2 = max(self.start_x, event.x_root), max(self.start_y, event.y_root)
        w, h = x2 - x1, y2 - y1
        if w < 20 or h < 20:
            self._finish(None)
        else:
            self._finish((x1, y1, w, h))

    def _cancel(self) -> None:
        self._finish(None)
