import os
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import event
from sqlalchemy.engine import Engine
from sqlmodel import Session, SQLModel, create_engine

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

raw_db_url = os.getenv("DATABASE_URL", "sqlite:///./edulens.db").strip()
if raw_db_url.startswith("sqlite:///./"):
    rel_path = raw_db_url[len("sqlite:///./"):]
    DATABASE_URL = f"sqlite:///{(BASE_DIR / rel_path).as_posix()}"
elif raw_db_url.startswith("postgres://"):
    DATABASE_URL = "postgresql+psycopg://" + raw_db_url[len("postgres://"):]
elif raw_db_url.startswith("postgresql://") and not raw_db_url.startswith("postgresql+"):
    DATABASE_URL = "postgresql+psycopg://" + raw_db_url[len("postgresql://"):]
else:
    DATABASE_URL = raw_db_url

UPLOADS_DIR = Path(os.getenv("UPLOADS_DIR", "./uploads"))
if not UPLOADS_DIR.is_absolute():
    UPLOADS_DIR = (BASE_DIR / UPLOADS_DIR).resolve()
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

is_sqlite = DATABASE_URL.startswith("sqlite")
if is_sqlite:
    connect_args = {"check_same_thread": False}
    engine = create_engine(DATABASE_URL, echo=False, connect_args=connect_args)
else:
    # PostgreSQL / Supabase: pool_pre_ping + keepalives prevent dropped SSL connections during long AI calls;
    # prepare_threshold=None ensures compatibility with Supabase PgBouncer pooler (port 6543).
    connect_args = (
        {
            "prepare_threshold": None,
            "keepalives": 1,
            "keepalives_idle": 30,
            "keepalives_interval": 10,
            "keepalives_count": 5,
        }
        if "+psycopg" in DATABASE_URL
        else {}
    )
    engine = create_engine(
        DATABASE_URL,
        echo=False,
        pool_pre_ping=True,
        pool_recycle=180,
        pool_size=5,
        max_overflow=10,
        connect_args=connect_args,
    )


@event.listens_for(Engine, "connect")
def _set_sqlite_pragma(dbapi_connection, _connection_record):
    if is_sqlite:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()


def _ensure_migrations() -> None:
    with engine.begin() as conn:
        if is_sqlite:
            exam_cols = [row[1] for row in conn.exec_driver_sql("PRAGMA table_info(exam)").fetchall()]
            if "subject_id" not in exam_cols:
                conn.exec_driver_sql(
                    "ALTER TABLE exam ADD COLUMN subject_id INTEGER REFERENCES subject(id) ON DELETE SET NULL"
                )
            if "source_hash" not in exam_cols:
                conn.exec_driver_sql("ALTER TABLE exam ADD COLUMN source_hash TEXT")
            script_cols = [row[1] for row in conn.exec_driver_sql("PRAGMA table_info(script)").fetchall()]
            if "source_hash" not in script_cols:
                conn.exec_driver_sql("ALTER TABLE script ADD COLUMN source_hash TEXT")
            user_cols = [row[1] for row in conn.exec_driver_sql("PRAGMA table_info(user)").fetchall()]
            if "class_name" not in user_cols:
                conn.exec_driver_sql("ALTER TABLE user ADD COLUMN class_name TEXT")
        else:
            conn.exec_driver_sql(
                "ALTER TABLE exam ADD COLUMN IF NOT EXISTS subject_id INTEGER REFERENCES subject(id) ON DELETE SET NULL"
            )
            conn.exec_driver_sql("ALTER TABLE exam ADD COLUMN IF NOT EXISTS source_hash TEXT")
            conn.exec_driver_sql("ALTER TABLE script ADD COLUMN IF NOT EXISTS source_hash TEXT")
            conn.exec_driver_sql(
                'ALTER TABLE "user" ADD COLUMN IF NOT EXISTS class_name TEXT'
            )

        # Backfill demo students' classes if unset
        conn.exec_driver_sql(
            """UPDATE "user" SET class_name = 'IOT A' WHERE email = 'arjun@demo.edu' AND (class_name IS NULL OR class_name = '')"""
        )
        conn.exec_driver_sql(
            """UPDATE "user" SET class_name = 'IOT B' WHERE email = 'meera@demo.edu' AND (class_name IS NULL OR class_name = '')"""
        )


def init_db() -> None:
    from . import models  # noqa: F401
    SQLModel.metadata.create_all(engine)
    _ensure_migrations()


def get_session():
    with Session(engine) as session:
        yield session
