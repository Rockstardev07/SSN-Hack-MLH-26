"""Compact, extension-style floating overlay matching the EduLens AI web app."""
from __future__ import annotations

import os
import threading
import time
import tkinter as tk
from pathlib import Path
from tkinter import scrolledtext

from dotenv import load_dotenv
from PIL import ImageTk

from agent import AgentMode, ScreenLearningAgent, SuggestedAction, execute_safe_action
from screen_capture import RegionSelector, capture_screen, screen_diff_score

load_dotenv(Path(__file__).resolve().parent / ".env")

# EduLens AI Website Palette
BG = "#F8FAFC"
CARD = "#FFFFFF"
SECONDARY = "#F1F5F9"
BORDER = "#E2E8F0"
TEXT = "#0F172A"
TEXT_BODY = "#334155"
MUTED = "#64748B"
PRIMARY = "#4F46E5"
PRIMARY_DARK = "#4338CA"
PRIMARY_SOFT = "#EEF2FF"
PRIMARY_TEXT = "#3730A3"
GREEN = "#059669"
GREEN_SOFT = "#ECFDF5"
GREEN_BORDER = "#A7F3D0"
AMBER = "#B45309"
AMBER_SOFT = "#FFFBEB"
AMBER_BORDER = "#FDE68A"
ROSE = "#DC2626"
ROSE_SOFT = "#FEF2F2"

FONT = "Segoe UI"


class EduLensOverlay:
    def __init__(self) -> None:
        self.root = tk.Tk()
        self.root.title("EduLens AI")
        self.root.geometry("360x500+48+60")
        self.root.minsize(320, 400)
        self.root.configure(bg=BG)
        self.root.attributes("-topmost", True)

        self.agent = ScreenLearningAgent()
        self.mode: AgentMode = "guide"
        self.last_capture_bytes: bytes | None = None
        self.last_image = None
        self.thumb_photo = None
        self.busy = False
        self.auto_watch = False
        self.watch_after_id: str | None = None
        self.pending_action: SuggestedAction | None = None
        self.last_screen_bounds: tuple[int, int, int, int] | None = None
        self.watch_seconds = int(os.getenv("AUTO_WATCH_SECONDS", "10"))
        self.last_reply_text = ""
        self.act_step = 0
        self.max_act_steps = 4
        self.act_goal = ""
        self.cancel_act = False

        self._build_ui()
        self._append_system("Capture a screen or region, pick a mode below, and ask anything.")

    def _build_ui(self) -> None:
        # ── 1. COMPACT HEADER ───────────────────────────────────────────
        header = tk.Frame(
            self.root, bg=CARD, padx=10, pady=7,
            highlightbackground=BORDER, highlightthickness=1,
        )
        header.pack(side=tk.TOP, fill=tk.X)

        brand = tk.Frame(header, bg=CARD)
        brand.pack(side=tk.LEFT)

        tk.Label(
            brand, text="E", bg=PRIMARY, fg="#FFFFFF",
            font=(FONT, 9, "bold"), width=2, pady=1,
        ).pack(side=tk.LEFT, padx=(0, 6))

        tk.Label(
            brand, text="EduLens AI", fg=TEXT, bg=CARD,
            font=(FONT, 10, "bold"),
        ).pack(side=tk.LEFT)

        right_hdr = tk.Frame(header, bg=CARD)
        right_hdr.pack(side=tk.RIGHT)

        self.status_pill = tk.Label(
            right_hdr, text="● Ready", bg=GREEN_SOFT, fg=GREEN,
            font=(FONT, 7, "bold"), padx=6, pady=2,
            highlightbackground=GREEN_BORDER, highlightthickness=1,
        )
        self.status_pill.pack(side=tk.LEFT, padx=(0, 4))

        self.topmost_var = tk.BooleanVar(value=True)
        tk.Checkbutton(
            right_hdr, text="Pin", variable=self.topmost_var,
            command=lambda: self.root.attributes("-topmost", self.topmost_var.get()),
            fg=MUTED, bg=CARD, selectcolor=CARD,
            activebackground=CARD, activeforeground=TEXT,
            font=(FONT, 7, "bold"), cursor="hand2",
        ).pack(side=tk.LEFT)

        # ── 2. BOTTOM DOCK (SINGLE MODE BAR + ALWAYS-VISIBLE INPUT) ─────
        self.bottom_dock = tk.Frame(
            self.root, bg=CARD, highlightbackground=BORDER, highlightthickness=1,
        )
        self.bottom_dock.pack(side=tk.BOTTOM, fill=tk.X)

        # Optional suggested-action banner (appears above modes)
        self.action_frame = tk.Frame(
            self.bottom_dock, bg=PRIMARY_SOFT, padx=8, pady=5,
            highlightbackground="#C7D2FE", highlightthickness=1,
        )
        self.action_lbl = tk.Label(
            self.action_frame, text="", fg=PRIMARY_TEXT, bg=PRIMARY_SOFT,
            font=(FONT, 8, "bold"), anchor="w", wraplength=210, justify=tk.LEFT,
        )
        self.action_lbl.pack(side=tk.LEFT, fill=tk.X, expand=True)
        self._btn(
            self.action_frame, "Run", self.on_confirm_action,
            bg=PRIMARY, fg="#FFFFFF", hover=PRIMARY_DARK, padx=8, pady=2, size=7,
        ).pack(side=tk.RIGHT, padx=(4, 0))
        self._btn(
            self.action_frame, "×", self.on_dismiss_action,
            bg=PRIMARY_SOFT, fg=PRIMARY_TEXT, hover="#E0E7FF", padx=5, pady=2, size=8,
        ).pack(side=tk.RIGHT, padx=(2, 0))

        # Single mode bar at the bottom only (no duplicate at top)
        self.mode_bar = tk.Frame(self.bottom_dock, bg=CARD, padx=8, pady=5)
        self.mode_bar.pack(side=tk.TOP, fill=tk.X)
        self.mode_buttons: dict[AgentMode, tk.Button] = {}
        for m, label in (("guide", "Hint"), ("explain", "Explain"), ("check", "Check"), ("act", "Act")):
            b = tk.Button(
                self.mode_bar, text=label, relief=tk.FLAT, bd=0, pady=4,
                font=(FONT, 8, "bold"), cursor="hand2",
                command=lambda mode=m: self.set_mode(mode),
            )
            b.pack(side=tk.LEFT, expand=True, fill=tk.X, padx=2)
            self.mode_buttons[m] = b
        self._refresh_mode_buttons()

        # Always-visible question / task input bar
        input_row = tk.Frame(self.bottom_dock, bg=CARD, padx=8, pady=6)
        input_row.pack(side=tk.BOTTOM, fill=tk.X)

        self.entry = tk.Entry(
            input_row, bg=BG, fg=TEXT, insertbackground=PRIMARY,
            relief=tk.FLAT, font=(FONT, 9),
            highlightbackground=BORDER, highlightthickness=1,
            highlightcolor=PRIMARY,
        )
        self.entry.pack(side=tk.LEFT, fill=tk.X, expand=True, ipady=5, padx=(0, 5))
        self.entry.bind("<Return>", lambda _e: self.on_send())

        self.send_btn = self._btn(
            input_row, "Ask", self.on_send,
            bg=PRIMARY, fg="#FFFFFF", hover=PRIMARY_DARK, padx=11, pady=5, size=8,
        )
        self.send_btn.pack(side=tk.LEFT)

        self._btn(
            input_row, "✕", self.on_clear,
            bg=SECONDARY, fg=MUTED, hover=BORDER, padx=7, pady=5, size=8,
        ).pack(side=tk.LEFT, padx=(4, 0))

        # ── 3. SLIM CAPTURE TOOLBAR ─────────────────────────────────────
        cap_bar = tk.Frame(self.root, bg=BG, padx=8, pady=6)
        cap_bar.pack(side=tk.TOP, fill=tk.X)

        self._btn(
            cap_bar, "Capture", self.on_capture_full,
            bg=PRIMARY, fg="#FFFFFF", hover=PRIMARY_DARK, padx=8, pady=4, size=8,
        ).pack(side=tk.LEFT, expand=True, fill=tk.X, padx=(0, 3))

        self._btn(
            cap_bar, "Region", self.on_select_region,
            bg=CARD, fg=TEXT, hover=SECONDARY, padx=8, pady=4, size=8, border=True,
        ).pack(side=tk.LEFT, expand=True, fill=tk.X, padx=3)

        self.watch_btn = self._btn(
            cap_bar, "Auto: OFF", self.on_toggle_watch,
            bg=CARD, fg=TEXT_BODY, hover=SECONDARY, padx=8, pady=4, size=8, border=True,
        )
        self.watch_btn.pack(side=tk.LEFT, expand=True, fill=tk.X, padx=(3, 0))

        # ── 4. SLIM CONTEXT STRIP ───────────────────────────────────────
        self.preview_card = tk.Frame(
            self.root, bg=CARD, padx=7, pady=5,
            highlightbackground=BORDER, highlightthickness=1,
        )
        self.preview_card.pack(side=tk.TOP, fill=tk.X, padx=8, pady=(0, 6))

        self.thumb_lbl = tk.Label(
            self.preview_card, text="No shot",
            fg=MUTED, bg=SECONDARY, font=(FONT, 7), width=10, height=2,
        )
        self.thumb_lbl.pack(side=tk.LEFT)

        self.activity_lbl = tk.Label(
            self.preview_card, text="No screen captured yet",
            fg=MUTED, bg=CARD, font=(FONT, 8),
            wraplength=190, justify=tk.LEFT, anchor="w",
        )
        self.activity_lbl.pack(side=tk.LEFT, fill=tk.X, expand=True, padx=7)

        self._btn(
            self.preview_card, "Copy", self.on_copy_last_reply,
            bg=PRIMARY_SOFT, fg=PRIMARY_TEXT, hover="#E0E7FF", padx=6, pady=2, size=7,
        ).pack(side=tk.RIGHT)

        # ── 5. CHAT TRANSCRIPT ──────────────────────────────────────────
        chat_wrap = tk.Frame(
            self.root, bg=CARD, highlightbackground=BORDER, highlightthickness=1,
        )
        chat_wrap.pack(side=tk.TOP, fill=tk.BOTH, expand=True, padx=8, pady=(0, 6))

        self.chat = scrolledtext.ScrolledText(
            chat_wrap, wrap=tk.WORD, bg=CARD, fg=TEXT_BODY,
            insertbackground=PRIMARY, font=(FONT, 9), relief=tk.FLAT,
            padx=9, pady=8, spacing1=1, spacing3=2,
        )
        self.chat.pack(fill=tk.BOTH, expand=True)
        self.chat.tag_config("student_hdr", foreground=PRIMARY, font=(FONT, 7, "bold"))
        self.chat.tag_config("student_body", foreground=TEXT, font=(FONT, 9))
        self.chat.tag_config("agent_hdr", foreground=GREEN, font=(FONT, 7, "bold"))
        self.chat.tag_config("agent_body", foreground=TEXT_BODY, font=(FONT, 9))
        self.chat.tag_config("next_hdr", foreground=AMBER, font=(FONT, 7, "bold"))
        self.chat.tag_config("next_body", foreground=AMBER, font=(FONT, 8))
        self.chat.tag_config("system", foreground=MUTED, font=(FONT, 8, "italic"))
        self.chat.tag_config("error", foreground=ROSE, font=(FONT, 8, "bold"))
        self.chat.config(state=tk.DISABLED)

    def _btn(
        self, parent, text, cmd, bg, fg, hover,
        padx=8, pady=5, size=8, border=False,
    ) -> tk.Button:
        b = tk.Button(
            parent, text=text, command=cmd, bg=bg, fg=fg,
            activebackground=hover, activeforeground=fg,
            relief=tk.FLAT, bd=0, padx=padx, pady=pady,
            font=(FONT, size, "bold"), cursor="hand2",
            highlightthickness=1 if border else 0,
            highlightbackground=BORDER,
        )
        b._base_bg = bg  # type: ignore[attr-defined]
        b._hover_bg = hover  # type: ignore[attr-defined]
        b.bind("<Enter>", lambda _e: b.configure(bg=b._hover_bg))  # type: ignore[attr-defined]
        b.bind("<Leave>", lambda _e: b.configure(bg=b._base_bg))  # type: ignore[attr-defined]
        return b

    def _set_status(self, text: str, kind: str = "ready") -> None:
        if kind == "busy":
            self.status_pill.configure(text=f"● {text}", bg=AMBER_SOFT, fg=AMBER, highlightbackground=AMBER_BORDER)
        elif kind == "error":
            self.status_pill.configure(text=f"● {text}", bg=ROSE_SOFT, fg=ROSE, highlightbackground="#FECACA")
        elif kind == "watch":
            self.status_pill.configure(text=f"● {text}", bg=PRIMARY_SOFT, fg=PRIMARY, highlightbackground="#C7D2FE")
        else:
            self.status_pill.configure(text=f"● {text}", bg=GREEN_SOFT, fg=GREEN, highlightbackground=GREEN_BORDER)

    def _refresh_mode_buttons(self) -> None:
        for m, btn in self.mode_buttons.items():
            if m == self.mode:
                btn.configure(bg=PRIMARY, fg="#FFFFFF")
            else:
                btn.configure(bg=SECONDARY, fg=TEXT_BODY)

    def set_mode(self, mode: AgentMode) -> None:
        self.mode = mode
        self._refresh_mode_buttons()
        self._set_status(mode.capitalize(), "watch" if self.auto_watch else "ready")

    def _append_message(self, role: str, body: str, next_step: str = "") -> None:
        self.chat.config(state=tk.NORMAL)
        if role == "student":
            self.chat.insert(tk.END, "YOU\n", "student_hdr")
            self.chat.insert(tk.END, f"{body}\n\n", "student_body")
        else:
            self.chat.insert(tk.END, "TUTOR\n", "agent_hdr")
            self.chat.insert(tk.END, f"{body}\n", "agent_body")
            if next_step:
                self.chat.insert(tk.END, "Next: ", "next_hdr")
                self.chat.insert(tk.END, f"{next_step}\n", "next_body")
            self.chat.insert(tk.END, "\n")
        self.chat.see(tk.END)
        self.chat.config(state=tk.DISABLED)

    def _append_system(self, msg: str, is_error: bool = False) -> None:
        self.chat.config(state=tk.NORMAL)
        self.chat.insert(tk.END, f"{msg}\n\n", "error" if is_error else "system")
        self.chat.see(tk.END)
        self.chat.config(state=tk.DISABLED)

    def _show_thumbnail(self, img) -> None:
        thumb = img.copy()
        thumb.thumbnail((68, 40))
        self.thumb_photo = ImageTk.PhotoImage(thumb)
        self.thumb_lbl.configure(image=self.thumb_photo, text="", width=68, height=40)

    def _set_busy(self, busy: bool, status_text: str = "", kind: str = "ready") -> None:
        self.busy = busy
        self.send_btn.configure(state=tk.DISABLED if busy else tk.NORMAL, text="..." if busy else "Ask")
        if status_text:
            self._set_status(status_text, "busy" if busy else kind)

    def _show_action_banner(self, action: SuggestedAction) -> None:
        self.pending_action = action
        self.action_lbl.configure(text=f"Action: {action.label or action.kind}")
        self.action_frame.pack(side=tk.TOP, fill=tk.X, before=self.mode_bar)

    def _hide_action_banner(self) -> None:
        self.pending_action = None
        self.action_frame.pack_forget()

    def _capture_and_analyze(
        self,
        region: tuple[int, int, int, int] | None,
        prompt: str,
        mode: AgentMode | None = None,
        is_continuation: bool = False,
    ) -> None:
        if self.busy:
            return
        active_mode = mode or self.mode
        if active_mode == "act" and not is_continuation:
            self.act_step = 0
            self.act_goal = prompt
            self.cancel_act = False
        self._set_busy(True, "Capturing")
        self.root.withdraw()
        self.root.update()
        time.sleep(0.18)  # let Windows DWM hide overlay before grabbing the active screen
        try:
            cap = capture_screen(region)
        except Exception as exc:
            self.root.deiconify()
            self._set_busy(False, "Error", "error")
            self._append_system(f"Capture error: {exc}", is_error=True)
            return

        self.root.deiconify()
        self.last_capture_bytes = cap.jpeg_bytes
        self.last_image = cap.image
        self.last_screen_bounds = (cap.left, cap.top, cap.width, cap.height)
        self._show_thumbnail(cap.image)
        self._run_agent_async(cap.jpeg_bytes, prompt, active_mode)

    def _run_agent_async(self, jpeg_bytes: bytes | None, prompt: str, mode: AgentMode) -> None:
        self._set_busy(True, f"{mode.capitalize()}...")

        def worker() -> None:
            try:
                res, model = self.agent.analyze(jpeg_bytes, prompt, mode=mode)
                self.root.after(0, lambda: self._on_agent_result(res, model))
            except Exception as exc:
                err_msg = str(exc)
                self.root.after(0, lambda m=err_msg: self._on_agent_error(m))

        threading.Thread(target=worker, daemon=True).start()

    def _on_agent_result(self, res, model: str) -> None:
        self._set_busy(False, "Auto" if self.auto_watch else "Ready", "watch" if self.auto_watch else "ready")
        self.activity_lbl.configure(text=res.detected_activity, fg=TEXT)
        self.last_reply_text = res.reply
        self._append_message("agent", res.reply, res.next_step)

        has_action = bool(res.action and res.action.kind != "none" and res.action.payload)
        if self.mode == "act" and has_action and not self.cancel_act:
            # Automatically execute the action in Act mode!
            self._execute_action_now(res.action, continue_loop=(not res.done and self.act_step + 1 < self.max_act_steps))
        elif has_action:
            action_desc = f"{res.action.label or res.action.kind} ({res.action.kind})"
            self._append_system(f"Ready to run: {action_desc} — click Run below.")
            self._show_action_banner(res.action)
        else:
            self._hide_action_banner()

    def _execute_action_now(self, action: SuggestedAction, continue_loop: bool = False) -> None:
        self._hide_action_banner()
        is_gui = action.kind in ("click_xy", "type_text", "press_key")
        if is_gui:
            self.root.withdraw()
            self.root.update()
            time.sleep(0.30)
        try:
            msg = execute_safe_action(action, tk_root=self.root, screen_bounds=self.last_screen_bounds)
        except Exception as exc:
            msg = f"Action failed: {exc}"
            continue_loop = False
        finally:
            if is_gui:
                self.root.deiconify()
                self.root.lift()
        self.act_step += 1
        self._append_system(f"[Step {self.act_step}] {action.label or action.kind}: {msg}")

        if continue_loop and not self.cancel_act:
            # Give browser/URL opens extra time to finish rendering before re-capturing
            delay_ms = 2800 if action.kind in ("open_url", "web_search") else 900
            follow_up = f"Continue task: {self.act_goal} (just completed: {msg})"
            self.root.after(delay_ms, lambda: self._capture_and_analyze(None, follow_up, "act", is_continuation=True))

    def _on_agent_error(self, msg: str) -> None:
        self._set_busy(False, "Error", "error")
        self._append_system(f"AI Error: {msg}", is_error=True)

    def on_capture_full(self) -> None:
        prompt = self.entry.get().strip()
        if prompt:
            self.entry.delete(0, tk.END)
            self._append_message("student", prompt)
        self._capture_and_analyze(None, prompt)

    def on_select_region(self) -> None:
        self.root.withdraw()
        self.root.update()

        def after_select(region: tuple[int, int, int, int] | None) -> None:
            if region is None:
                self.root.deiconify()
                self.root.lift()
                self.root.focus_force()
                self._set_status("Ready", "watch" if self.auto_watch else "ready")
                return
            prompt = self.entry.get().strip()
            if prompt:
                self.entry.delete(0, tk.END)
                self._append_message("student", prompt)
            self._capture_and_analyze(region, prompt)

        RegionSelector(self.root, after_select)

    def on_send(self) -> None:
        if self.busy:
            return
        prompt = self.entry.get().strip()
        self.entry.delete(0, tk.END)
        if prompt:
            self._append_message("student", prompt)
        else:
            self._append_message("student", f"[{self.mode.upper()}] Look at my screen and help.")
        # Always capture the CURRENT screen fresh so the agent sees what you are in right now
        self._capture_and_analyze(None, prompt, self.mode)

    def on_confirm_action(self) -> None:
        if not self.pending_action:
            return
        action = self.pending_action
        self._hide_action_banner()
        is_gui = action.kind in ("click_xy", "type_text", "press_key")
        if is_gui:
            # Hide overlay briefly so click/typing lands on the active window underneath
            self.root.withdraw()
            self.root.update()
            time.sleep(0.30)
        try:
            msg = execute_safe_action(action, tk_root=self.root, screen_bounds=self.last_screen_bounds)
        except Exception as exc:
            msg = f"Action failed: {exc}"
        finally:
            if is_gui:
                self.root.deiconify()
                self.root.lift()
        self._append_system(f"Action result: {msg}")

    def on_dismiss_action(self) -> None:
        self._hide_action_banner()

    def on_copy_last_reply(self) -> None:
        if not self.last_reply_text:
            return
        self.root.clipboard_clear()
        self.root.clipboard_append(self.last_reply_text)
        self.root.update()
        self._set_status("Copied!", "ready")

    def on_clear(self) -> None:
        self.cancel_act = True
        self.act_step = 0
        self.agent.clear_history()
        self.last_reply_text = ""
        self._hide_action_banner()
        self.chat.config(state=tk.NORMAL)
        self.chat.delete("1.0", tk.END)
        self.chat.config(state=tk.DISABLED)
        self._append_system("Cleared.")

    def on_toggle_watch(self) -> None:
        self.auto_watch = not self.auto_watch
        if self.auto_watch:
            self.watch_btn._base_bg = GREEN_SOFT  # type: ignore[attr-defined]
            self.watch_btn._hover_bg = "#D1FAE5"  # type: ignore[attr-defined]
            self.watch_btn.configure(text="Auto: ON", bg=GREEN_SOFT, fg=GREEN, highlightbackground=GREEN_BORDER)
            self._set_status("Auto", "watch")
            self._schedule_watch()
        else:
            self.watch_btn._base_bg = CARD  # type: ignore[attr-defined]
            self.watch_btn._hover_bg = SECONDARY  # type: ignore[attr-defined]
            self.watch_btn.configure(text="Auto: OFF", bg=CARD, fg=TEXT_BODY, highlightbackground=BORDER)
            if self.watch_after_id:
                self.root.after_cancel(self.watch_after_id)
                self.watch_after_id = None
            self._set_status("Ready", "ready")

    def _schedule_watch(self) -> None:
        if not self.auto_watch:
            return
        self.watch_after_id = self.root.after(self.watch_seconds * 1000, self._watch_tick)

    def _watch_tick(self) -> None:
        if not self.auto_watch:
            return
        is_typing = bool(self.entry.get().strip())
        if not self.busy and not is_typing:
            try:
                self.root.withdraw()
                self.root.update()
                time.sleep(0.18)
                cap = capture_screen(None)
                self.root.deiconify()
                diff = screen_diff_score(self.last_image, cap.image)
                if diff >= 6.0:
                    self.last_capture_bytes = cap.jpeg_bytes
                    self.last_image = cap.image
                    self.last_screen_bounds = (cap.left, cap.top, cap.width, cap.height)
                    self._show_thumbnail(cap.image)
                    watch_mode: AgentMode = "act" if self.mode == "act" else "watch"
                    self._run_agent_async(
                        cap.jpeg_bytes,
                        "The student moved to a new screen. Offer a brief helpful tip or action.",
                        watch_mode,
                    )
            except Exception:
                self.root.deiconify()
        self._schedule_watch()

    def run(self) -> None:
        self.root.mainloop()


if __name__ == "__main__":
    EduLensOverlay().run()
