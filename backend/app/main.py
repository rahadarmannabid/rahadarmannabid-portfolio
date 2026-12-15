import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import backup
from .database import UPLOAD_DIR, SessionLocal, engine, add_missing_columns
from .models import Base
from .routers import admin, assistant, public
from .seed import seed_if_empty


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    add_missing_columns(engine)
    db = SessionLocal()
    try:
        seed_if_empty(db)
    finally:
        db.close()
    backups = asyncio.create_task(backup.run_forever())  # saves a copy after every change
    yield
    backups.cancel()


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
app.mount("/media", StaticFiles(directory=UPLOAD_DIR), name="media")
