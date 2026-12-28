import os
from contextlib import asynccontextmanager
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

from .ai import get_ai_mode
from .db import init_db
from .routers import auth, exams, learning, reevaluations, scripts, subjects


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    # Auto-seed demo data if database is fresh and empty
    from .seed import seed_if_empty
    seed_if_empty()
    yield


app = FastAPI(
    title="EduLens AI API",
    description="AI-powered handwritten answer script evaluation and personalized learning platform.",
    version="1.0.0",
    lifespan=lifespan,
)

raw_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
origins = [o.strip() for o in raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

API_PREFIX = "/api/v1"
app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(subjects.router, prefix=API_PREFIX)
app.include_router(exams.router, prefix=API_PREFIX)
app.include_router(scripts.router, prefix=API_PREFIX)
app.include_router(reevaluations.router, prefix=API_PREFIX)
app.include_router(learning.router, prefix=API_PREFIX)


@app.get("/api/v1/health")
def health():
    return {
        "status": "ok",
        "service": "EduLens AI",
        "ai_mode": get_ai_mode(),
        "model_eval": os.getenv("MODEL_EVAL", "gemini-helium"),
        "model_chat": os.getenv("MODEL_CHAT", "gemini-helium"),
    }
