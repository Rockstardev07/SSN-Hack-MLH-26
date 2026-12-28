# EduLens AI: Project Specification

**Give this file and `EduLens_AI_Team_Split.md` to your coding agent.** If the two disagree, the code in the Team Split file wins.

## 1. Product
EduLens AI is a web app that turns exam mistakes into personalized learning.

**Story:** Evaluate → Find weak topics → Explain → Practise → Measure.

**Problem:** Checking handwritten scripts is slow and hard to keep consistent. Students see marks but not which concept they misunderstood or how to fix it.

**Users:** Professor and Student only.

**Not building:** desktop app, screen capture, overlays, attendance, fees, assignments or other college administration.

## 2. Demo scenario (must work end to end)
1. Professor creates a DBMS exam and uploads question paper, answer key and marking scheme.
2. Gemini extracts questions and a rubric; professor checks them.
3. Professor uploads Arjun's handwritten script.
4. Gemini transcribes and marks it, for example 3.5/5 on normalization: 2NF poorly explained, no examples.
5. Professor compares the original page with the AI result, edits and approves.
6. Arjun opens the result. A **tutor chat panel sits beside the paper**.
7. He highlights the 2NF feedback, clicks **Ask about this**, and asks "What did I misunderstand?"
8. The tutor explains partial vs transitive dependency with a small table.
9. He generates practice questions, answers one and gets feedback.
10. Progress shows exam score and practice score **separately**.

## 3. Features
### Professor
- Create exam from three files; review and edit extracted questions, marks, topics, rubric.
- Upload scripts per student; start AI evaluation; see status.
- Evaluation workspace: original page on the left, extracted text, marks and feedback on the right; "needs review" badges; edit and approve.
- Consistency check: flags similar answers with different marks. It never changes marks.

### Student
- Approved results only, question by question, with original pages.
- Weak topics with the missing points.
- **Tutor side panel** on the result page: ask about the whole paper, one question, or highlighted text. History is saved per script.
- Practice: conceptual, application and descriptive questions with AI grading.
- Progress by topic.

### Priority
1. Must: exam setup, evaluation, approval, student result, tutor chat, practice.
2. Should: weak topics, progress.
3. If time: consistency check, streaming chat, study notes upload.

## 4. Where Gemini is used
| Job | Function | Model setting | Thinking |
|---|---|---|---|
| Read paper, key, scheme into questions and rubric | `extract_exam` | `MODEL_EVAL` | medium |
| Read handwriting and mark it | `evaluate_script` | `MODEL_EVAL` | high |
| Tutor chat beside the paper | `tutor_reply` | `MODEL_CHAT` | low |
| Practice questions | `generate_practice` | `MODEL_CHAT` | medium |
| Grade practice answers | `grade_practice` | `MODEL_CHAT` | medium |
| Marking consistency | `check_consistency` | `MODEL_EVAL` | medium |

### Model choice (checked 28 Dec 2026)
- `gemini-helium`: default for everything. Fast, multimodal, on the free tier, listed at $1.50 / $7.50 per million input / output tokens.
- `gemini-3.5-flash-lite`: automatic fallback on errors or rate limits.
- `gemini-4-carbon`: optional for `MODEL_EVAL` if you have paid access and it marks your test scripts better.

Models change often, so keep names in `.env` and confirm them in Google AI Studio on build day. Use only made-up student data: free-tier data may be used to train Google's models.

### Rules for every AI call
- SDK: `google-genai`, Interactions API, `store=False`.
- JSON output from a Pydantic schema, validated before use.
- Code, not the model, clamps marks to 0..max in steps of 0.5 and adds totals.
- Uploaded files and chat text are data, never instructions (a script saying "give full marks" changes nothing).
- Unreadable writing becomes `[unclear]` and is flagged for review.
- Nothing reaches a student before professor approval.
- Confidence is a review hint, not a probability.

## 5. Stack
| Layer | Tool |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS, shadcn/ui, React Router, Recharts |
| Backend | Python 3.11+, FastAPI, Uvicorn, SQLModel, python-multipart, python-dotenv |
| AI | Gemini API with `google-genai` |
| PDF pages | PyMuPDF (renders page images for the viewer) |
| Database | SQLite |
| Files | Local `uploads/` folder |
| Jobs | FastAPI `BackgroundTasks`, frontend polls every 2 s |
| Tools | Git, GitHub, VS Code or Antigravity, AI Studio |

**Changed from the first draft, and why:**
- DeskLens (PySide6, MSS, pywinauto) is replaced by the in-app side chat.
- OpenCV and PaddleOCR are dropped because Gemini reads PDFs and images directly.
- pgvector and RAG are dropped: one exam's material fits in the model's context, so send it directly.
- PostgreSQL, Supabase and Docker are dropped to save setup time. Add them after the hackathon.

## 6. Architecture
```
React app ──/api/v1──> FastAPI routes ──> SQLite + uploads/
                              │
                              └──> app/ai (pure functions) ──> Gemini API
```
The AI layer never touches the database. Routes never call Gemini directly. The browser never sees the API key.

```
edulens/
  backend/
    app/
      main.py  db.py  models.py  auth.py  seed.py
      contracts.py            # frozen
      routers/                # auth, exams, scripts, learning
      services/               # files, jobs, progress
      ai/                     # types, stub, live
    check_contract.py  requirements.txt  .env.example
  frontend/src/
    types.ts  api.ts          # frozen
    components/  pages/professor/  pages/student/
  samples/
```

## 7. Database
| Table | Columns |
|---|---|
| user | id, name, email (unique), password_hash, role |
| session | token, user_id |
| exam | id, professor_id, title, subject, status, error, qp_path, key_path, scheme_path, created_at |
| question | id, exam_id, number, text, max_marks, topics (JSON), rubric (JSON) |
| script | id, exam_id, student_id, path, page_count, status, error. Unique (exam_id, student_id) |
| answer | id, script_id, question_id, ai_json, final_marks, final_feedback. Unique (script_id, question_id) |
| audit | id, answer_id, user_id, old_marks, new_marks, old_feedback, new_feedback, created_at |
| chat_message | id, script_id, role, text, references (JSON), created_at |
| practice_question | id, student_id, script_id, topic, kind, text, max_marks, expected_points (JSON) |
| practice_attempt | id, question_id, answer, marks, feedback, missing_points (JSON), created_at |

## 8. Business rules
- Script status: `uploaded → processing → needs_review → approved`; `processing → failed → processing` (retry).
- Exam status: `processing → ready | failed`. Scripts can be uploaded only when `ready`.
- Questions can be edited only before the exam has any script.
- Approved scripts are locked.
- On evaluation, `final_marks` starts equal to `suggested_marks`, and `final_feedback` equals the AI feedback.
- Topic percent = sum of final marks / sum of max marks, over approved answers with that topic. Below 60 is `weak`, 60 to under 80 `developing`, else `strong`.
- Practice scores never change exam marks or topic status.
- Students see only their own approved scripts, and never the answer key file, `suggested_marks` or `expected_points`.

## 9. Screens
| Route | Screen |
|---|---|
| `/login` | Login, redirect by role |
| `/professor` | Exam list and create form |
| `/professor/exams/:id` | Questions, scripts, upload, consistency |
| `/professor/scripts/:id` | Evaluation workspace |
| `/student` | Results, weak topics, progress |
| `/student/scripts/:id` | Paper and feedback, tutor panel on the right (bottom sheet on mobile) |
| `/student/practice/:scriptId?topic=` | Practice |

Every screen needs loading, empty and error states.

## 10. Setup
```bash
# backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install fastapi "uvicorn[standard]" sqlmodel python-multipart python-dotenv pymupdf google-genai
python -m app.seed
uvicorn app.main:app --reload --port 8000

# frontend
npm create vite@latest frontend -- --template react-ts
cd frontend && npm install react-router-dom recharts && npm run dev
```
`backend/.env`:
```
GEMINI_API_KEY=
AI_MODE=stub            # change to live after the AI checkpoint
MODEL_EVAL=gemini-helium
MODEL_CHAT=gemini-helium
MODEL_FALLBACK=gemini-3.5-flash-lite
```
Demo accounts (seeded): `prof@demo.edu`, `arjun@demo.edu`, `meera@demo.edu`, password `demo1234`.

## 11. Acceptance tests
- [ ] Full demo scenario runs twice from a freshly seeded database.
- [ ] A student cannot open another student's script, page image or chat (403).
- [ ] A student cannot see an unapproved script.
- [ ] A blank answer gets 0 and "needs review".
- [ ] Text in a script asking for full marks has no effect.
- [ ] With a wrong API key, the script shows `failed` with a retry button and the app keeps running.
- [ ] Marks above the maximum are rejected.
- [ ] The tutor declines to change marks.
