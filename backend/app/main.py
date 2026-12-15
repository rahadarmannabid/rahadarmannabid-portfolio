import asyncio
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import backup, sync
from .database import ADMIN_PASSWORD, SESSION_SECRET, UPLOAD_DIR, SessionLocal, engine, add_missing_columns
from .models import Base
from .published import load_published
from .routers import admin, assistant, public
from .seed import seed_if_empty

# Set in the Docker image: the folder with the built frontend, which this app then serves itself.
FRONTEND = os.environ.get("SERVE_FRONTEND", "")
# The sample values are in the public code, so anyone could sign in with them.
SAMPLES = {"", "changeme", "replace-with-a-long-random-string", "dev-session-secret-change-me"}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if FRONTEND and (ADMIN_PASSWORD in SAMPLES or SESSION_SECRET in SAMPLES):
        raise RuntimeError("Set your own ADMIN_PASSWORD and SESSION_SECRET in .env before running the site in production.")
    Base.metadata.create_all(bind=engine)
    add_missing_columns(engine)
    db = SessionLocal()
    try:
        load_published(db)
        seed_if_empty(db)
    finally:
        db.close()
    backups = asyncio.create_task(backup.run_forever())  # saves a copy after every change
    syncing = asyncio.create_task(sync.run_forever())  # only where SYNC_URL is set
    yield
    backups.cancel()
    syncing.cancel()


app = FastAPI(title="Portfolio", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(public.router)
app.include_router(admin.router)
app.include_router(assistant.router)
app.include_router(sync.router)
app.mount("/media", StaticFiles(directory=UPLOAD_DIR), name="media")

if FRONTEND:
    app.mount("/assets", StaticFiles(directory=Path(FRONTEND) / "assets"), name="assets")

    @app.get("/", include_in_schema=False)
    @app.get("/admin", include_in_schema=False)
    def page():
        return FileResponse(Path(FRONTEND) / "index.html", headers={"Cache-Control": "no-cache"})
