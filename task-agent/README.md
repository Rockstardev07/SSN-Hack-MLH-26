# EduLens Screen-Based Learning Agent (`new/`)

Standalone desktop companion that **sees what the student is doing on screen** and **guides, explains, checks work, or suggests safe actions** — kept completely separate from the main web app in `backend/` and `frontend/`.

## Features
- **Always-on-top dark overlay** (`overlay.py`, built with Tkinter — zero heavy Qt installs).
- **Capture Screen** or **Select Region** (drag crosshair over any question, code snippet, PDF, or diagram).
- **4 Learning Modes:**
  - **Guide** — Socratic hints without spoiling the final answer.
  - **Explain** — Clear explanation with a small worked example.
  - **Check Work** — Reviews the student's solution/code on screen and points out fixes.
  - **Act** — Suggests safe actions (`copy_text`, `open_url` over HTTPS) with an explicit **Run** confirmation button.
- **Auto-Watch Mode** — Periodically checks for meaningful screen changes (diff-gated) and gives brief proactive tips.
- **Gemini Vision** — Uses `gemini-helium` with automatic fallback to `gemini-3.5-flash-lite`.

## Setup & Run (Windows PowerShell)
```powershell
cd "d:\projects\ssn mlh\new"
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
# Edit .env with your GEMINI_API_KEY (already configured locally, gitignored)
.\.venv\Scripts\python.exe overlay.py
```

## Quick Test (Capture + Gemini Vision)
```powershell
cd "d:\projects\ssn mlh\new"
.\.venv\Scripts\python.exe test_agent.py
```
