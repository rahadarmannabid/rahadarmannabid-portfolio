import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

BASE_DIR = Path(__file__).resolve().parent.parent
# One settings file for the whole project, in the project folder (next to backend/ and frontend/).
load_dotenv(BASE_DIR.parent / ".env")

# Everything that must be kept lives in three folders. DATA_ROOT puts them together, e.g. on one volume when hosted.
DATA_ROOT = Path(os.environ.get("DATA_ROOT", "").strip() or BASE_DIR)
DATA_DIR = DATA_ROOT / "data"
UPLOAD_DIR = DATA_ROOT / "uploads"
DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
STORAGE_DIR = DATA_ROOT / "storage"
STORAGE_DIR.mkdir(parents=True, exist_ok=True)

ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "changeme")
SESSION_SECRET = os.environ.get("SESSION_SECRET", "dev-session-secret-change-me")

OPENROUTER_API_KEY = os.environ.get("OPENROUTER_API_KEY", "")
OPENROUTER_MODEL = os.environ.get("OPENROUTER_MODEL", "") or "openrouter/free"
# Used for the rest of a request after the main model has failed several times in a row. Empty = no fallback.
OPENROUTER_FALLBACK_MODEL = os.environ.get("OPENROUTER_FALLBACK_MODEL", "openai/gpt-oss-120b").strip()
SITE_URL = os.environ.get("SITE_URL", "").strip() or "http://localhost:5173"
TAVILY_API_KEY = os.environ.get("TAVILY_API_KEY", "").strip()
BRAVE_SEARCH_API_KEY = os.environ.get("BRAVE_SEARCH_API_KEY", "").strip()
ASSISTANT_MAX_STEPS = max(5, int(os.environ.get("ASSISTANT_MAX_STEPS", "40") or 40))
# Visitor chat: anyone can ask questions about the site's content (no password, read-only).
VISITOR_CHAT_ENABLED = os.environ.get("VISITOR_CHAT_ENABLED", "true").strip().lower() in {"1", "true", "yes"}
VISITOR_CHAT_PER_HOUR = max(1, int(os.environ.get("VISITOR_CHAT_PER_HOUR", "20") or 20))  # messages per visitor per hour
VISITOR_CHAT_PER_DAY = max(1, int(os.environ.get("VISITOR_CHAT_PER_DAY", "300") or 300))  # messages from all visitors per day
VISITOR_USE_FALLBACK = os.environ.get("VISITOR_USE_FALLBACK", "true").strip().lower() in {"1", "true", "yes"}
ASSISTANT_UNLOCK_MINUTES = int(os.environ.get("ASSISTANT_UNLOCK_MINUTES", "30") or 30)
ASSISTANT_PASSWORD_EVERY_CHANGE = os.environ.get("ASSISTANT_PASSWORD_EVERY_CHANGE", "false").strip().lower() in {"1", "true", "yes"}

engine = create_engine(
    f"sqlite:///{DATA_DIR / 'site.db'}",
    connect_args={"check_same_thread": False},
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def add_missing_columns(bind) -> list[str]:
    """create_all makes new tables but never adds a new field to a table that already exists. Add those here."""
    from sqlalchemy import inspect, text

    added = []
    inspector = inspect(bind)
    for table in Base.metadata.sorted_tables:
        if not inspector.has_table(table.name):
            continue
        have = {column["name"] for column in inspector.get_columns(table.name)}
        for column in table.columns:
            if column.name in have:
                continue
            kind = column.type.compile(dialect=bind.dialect)
            default = column.default.arg if column.default is not None and not callable(column.default.arg) else None
            if isinstance(default, bool):
                default = int(default)
            clause = f" NOT NULL DEFAULT {default!r}" if isinstance(default, (int, float, str)) else ""
            with bind.begin() as conn:
                conn.execute(text(f'ALTER TABLE "{table.name}" ADD COLUMN "{column.name}" {kind}{clause}'))
            added.append(f"{table.name}.{column.name}")
    return added
