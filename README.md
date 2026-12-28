# EduLens AI

> **From Handwritten Answers to Personalized Academic Improvement.**

EduLens AI is a full-stack handwritten answer script evaluation and personalized learning platform built with **React + TypeScript + Vite + Tailwind CSS** on the frontend and **FastAPI + SQLModel + SQLite + PyMuPDF + Google Gemini Interactions API** on the backend.

```
Evaluate → Find Weak Topics → Explain → Practise → Measure
```

## Key Features

### Professor Module (`/professor`)
- **Dashboard:** KPI summary cards, subject-wise progress chart, recent examinations, and evaluation activity feed.
- **Create Examination:** Upload Question Paper, Answer Key (confidential), and Marking Scheme. AI extracts structured questions, expected answers, topics, and rubric criteria.
- **Rubric Confirmation:** Edit questions, max marks, topics, expected answers, and add/remove questions. Script upload is locked until confirmed.
- **Script Upload & Background Evaluation:** Upload student scripts (PDF/images), trigger background AI evaluation with 2-second status polling, and retry failed jobs.
- **Split-Screen Evaluation Workspace (`/professor/scripts/:id`):** Original rendered answer sheet with zoom & page navigation beside editable extracted text, criterion-wise breakdown, marks (strict 0.5 increments), feedback, confidence/OCR flags, audit history, and mandatory **Approve & Lock** workflow.
- **Consistency Check:** Flags similar student answers receiving notably different marks without ever changing marks automatically.

### Student Module (`/student`)
- **Dashboard & Results:** View only your own professor-approved examination scripts. Answer keys, internal prompts, unapproved scripts, and other students' records are never exposed.
- **Split-Screen Paper Viewer + AI Tutor (`/student/scripts/:id`):** Highlight any feedback passage and click **Ask about this** to send the exact context to the persistent AI Tutor chat panel.
- **Personalized Practice (`/student/practice/:scriptId`):** Generate conceptual, application-based, or descriptive practice questions targeting weak topics. Receive rubric-based AI grading and missing-point feedback.
- **Progress & Analytics (`/student/progress`):** Topic-wise classification (**Weak `<60%`**, **Developing `60%–79.9%`**, **Strong `≥80%`**) calculated strictly from approved exam marks, while keeping practice scores completely separate.

## Demo Accounts

| Role | Name | Email | Password |
| --- | --- | --- | --- |
| Professor | Dr. Kavitha Raman | `prof@demo.edu` | `demo1234` |
| Student | Arjun Nair (`CS24-101`) | `arjun@demo.edu` | `demo1234` |
| Student | Meera Iyer (`CS24-102`) | `meera@demo.edu` | `demo1234` |

## Windows PowerShell Setup & Run Commands

### 1. Backend (FastAPI + SQLite)
```powershell
cd edulens\backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -m app.seed
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```
API docs: `http://127.0.0.1:8000/docs`

### 2. Frontend (React + Vite)
In a second PowerShell terminal:
```powershell
cd edulens\frontend
npm.cmd install
npm.cmd run dev
```
Open: `http://localhost:5173`

## Switching Between Stub Mode and Live Gemini AI Mode

Edit `edulens/backend/.env`:
```env
GEMINI_API_KEY=your_google_ai_studio_api_key
AI_MODE=live
MODEL_EVAL=gemini-helium
MODEL_CHAT=gemini-helium
MODEL_FALLBACK=gemini-3.5-flash-lite
```
- `AI_MODE=stub` (default): Runs deterministically offline with zero API calls — ideal for development and demo fallback.
- `AI_MODE=live`: Uses the official `google-genai` SDK **Interactions API** (`client.interactions.create(..., store=False, response_format=...)`) with Pydantic JSON schema validation.
- Restart the FastAPI server after editing `.env`.

## Acceptance & Contract Checks

```powershell
cd edulens\backend
.\.venv\Scripts\python.exe check_contract.py
```

## Security & Safety Guarantees
- Only two roles: `professor` and `student` (no admin).
- Backend enforces role & ownership checks on every endpoint, including PDF page images and exam document downloads.
- Strict mark validation (`0 ≤ marks ≤ max_marks`, `0.5` increments); invalid AI outputs are rejected rather than silently clamped.
- Totals are calculated in Python, never by Gemini.
- Uploaded files and student chat messages are framed as untrusted data to resist prompt injection.
- Approved scripts are locked from further edits.
- Practice scores are stored and displayed separately from official examination marks.

## Sample Files
Generated sample PDFs are available in `edulens/samples/`:
- `dbms_question_paper.pdf`
- `dbms_answer_key.pdf`
- `dbms_marking_scheme.pdf`
- `arjun_answer_script.pdf`
- `meera_answer_script.pdf`
- `blank_and_injection_test_script.pdf`

## Known Limitations
- Stub mode parses embedded PDF text (`Q1...`, `Q2...`) and cannot OCR scanned image-only handwritten sheets; use `AI_MODE=live` with a valid `GEMINI_API_KEY` for real handwriting transcription.
- Background jobs run via FastAPI `BackgroundTasks` in-process, which is ideal for single-node local/demo deployments.
- Re-opening an already approved script is intentionally locked; add an explicit audited reopen workflow if your institution requires post-approval amendments.
