"""Keeps the site on this computer and the hosted site the same, in both directions.

The hosted site cannot reach this computer, so this computer does the work: while it runs with SYNC_URL
set, it compares three versions when it starts and then every hour (SYNC_EVERY_MINUTES): the content here, the content there, and how both were
at the last sync. Whatever changed on only one side is copied to the other, field by field, so an edit to
a paper here and an edit to another paper (or another field) there are both kept. If the same field was
changed on both sides, the hosted site wins. If one side deleted an item and the other edited it, it stays.
Each side saves its old content first, so a sync can be undone.

Some hosts wipe the disk on every deploy. The hosted site then starts again from the content packed in its
image. This computer notices that (the site's start id changed) and compares with that packed content, so old
content is never mistaken for new edits: the hosted site gets the latest content back.

Synced: everything visitors see, with its images and PDFs. Not synced: messages, visitor questions, and the
assistant's chats and files.

`python -m app.sync` syncs once.
"""

import asyncio
import hashlib
import hmac
import json
import logging
import os
import re
import sys
import threading
import time
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .assistant.content import SNAPSHOT_MODELS, _trim_revisions, restore_snapshot, take_snapshot
from .database import DATA_DIR, UPLOAD_DIR, SessionLocal, get_db
from .models import Revision

log = logging.getLogger(__name__)

SYNC_URL = os.environ.get("SYNC_URL", "").strip().rstrip("/")
SYNC_TOKEN = os.environ.get("SYNC_TOKEN", "").strip()
EVERY = 60 * max(1.0, float(os.environ.get("SYNC_EVERY_MINUTES", "").strip() or 60))
RETRY = min(EVERY, 5 * 60)  # after a failure, such as being offline
BASE_FILE = DATA_DIR / "sync-base.json"
MEDIA_NAME = re.compile(r"[\w-]+\.(?:png|jpe?g|gif|webp|svg|pdf|txt|md)", re.IGNORECASE)
MAX_MEDIA = 60 * 1024 * 1024
# Both sides must store the same fields, or a sync could lose some.
FIELDS = {model.__tablename__: sorted(c.name for c in model.__table__.columns) for model in SNAPSHOT_MODELS}
_lock = threading.Lock()


class SyncError(Exception):
    pass


def read_content(db: Session) -> dict:
    return json.loads(json.dumps(take_snapshot(db)))


def version_of(content: dict) -> str:
    rows = {table: sorted(content.get(table, []), key=lambda row: row["id"]) for table in FIELDS}
    return hashlib.sha256(json.dumps(rows, sort_keys=True).encode()).hexdigest()


def media_in(content: dict) -> set[str]:
    return {name for name in re.findall(r"/media/([\w.-]+)", json.dumps(content)) if MEDIA_NAME.fullmatch(name)}


def replace_content(db: Session, expected: str, content: dict, label: str) -> None:
    """Put new content in place, unless the content changed since it was read."""
    current = read_content(db)
    if version_of(current) != expected:
        db.rollback()
        raise SyncError("The content changed during the sync; trying again.")
    db.add(Revision(label=label, snapshot=current))
    restore_snapshot(db, content)
    _trim_revisions(db)
    db.commit()


# ---------- merging ----------

_GONE = object()


def merge_value(base, here, there):
    if here == there or there == base:
        return here
    if here == base:
        return there
    if isinstance(here, dict) and isinstance(there, dict):
        old = base if isinstance(base, dict) else {}
        merged = {key: merge_value(old.get(key, _GONE), here.get(key, _GONE), there.get(key, _GONE)) for key in {**there, **here}}
        return {key: value for key, value in merged.items() if value is not _GONE}
    return there if there is not _GONE else here  # changed on both sides: the hosted site wins, an edit beats a deletion


def merge(base: dict, here: dict, there: dict) -> dict:
    here = json.loads(json.dumps(here))
    by_id = lambda content, table: {row["id"]: row for row in content.get(table, [])}
    # An item added on each side may have got the same number: give the one from here a new number.
    for table in FIELDS:
        old, mine, theirs = by_id(base, table), by_id(here, table), by_id(there, table)
        free = max([0, *old, *mine, *theirs]) + 1
        for item_id, row in mine.items():
            if item_id in old or item_id not in theirs or row == theirs[item_id]:
                continue
            if table in ("profile", "theme"):
                continue  # there is only one of these
            row["id"] = free
            if table == "publications":
                for person in here.get("mentorships", []):
                    for paper in person.get("papers") or []:
                        if paper.get("publication_id") == item_id:
                            paper["publication_id"] = free
            free += 1
    result = {}
    for table in FIELDS:
        old, mine, theirs = by_id(base, table), by_id(here, table), by_id(there, table)
        rows = [merge_value(old.get(i, _GONE), mine.get(i, _GONE), theirs.get(i, _GONE)) for i in sorted({*mine, *theirs})]
        result[table] = [row for row in rows if row is not _GONE]
    slugs = set()  # topic addresses must be unique: the same topic added on both sides becomes one
    result["topics"] = [t for t in result["topics"] if not (t["slug"] in slugs or slugs.add(t["slug"]))]
    return result


# ---------- the hosted side ----------

router = APIRouter(prefix="/api/sync")


def require_token(request: Request) -> None:
    if len(SYNC_TOKEN) < 24:
        raise HTTPException(status_code=404, detail="Sync is off")
    if not hmac.compare_digest(request.headers.get("authorization", "").encode(), f"Bearer {SYNC_TOKEN}".encode()):
        raise HTTPException(status_code=401, detail="Wrong sync token")


class ContentIn(BaseModel):
    expected: str
    content: dict[str, list[dict]]


@router.get("", dependencies=[Depends(require_token)])
def get_content(db: Session = Depends(get_db)):
    from .published import ORIGIN, START_ID

    content = read_content(db)
    db.rollback()
    return {
        "fields": FIELDS,
        "content": content,
        "media": sorted(p.name for p in UPLOAD_DIR.iterdir() if p.is_file()),
        "start_id": START_ID.read_text().strip() if START_ID.is_file() else "",
        "origin": json.loads(ORIGIN.read_text(encoding="utf-8")) if ORIGIN.is_file() else None,
    }


@router.put("", dependencies=[Depends(require_token)])
def put_content(body: ContentIn, db: Session = Depends(get_db)):
    if set(body.content) != set(FIELDS) or not body.content["profile"]:
        raise HTTPException(status_code=400, detail="That is not the site's whole content")
    try:
        replace_content(db, body.expected, body.content, "Before a sync from the owner's computer")
    except SyncError as err:
        raise HTTPException(status_code=409, detail=str(err))
    return {"ok": True}


@router.put("/media/{name}", dependencies=[Depends(require_token)])
async def put_media(name: str, request: Request):
    if not MEDIA_NAME.fullmatch(name):
        raise HTTPException(status_code=400, detail="Not an allowed file name")
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > MAX_MEDIA:
            raise HTTPException(status_code=413, detail="That file is too large")
    if not (UPLOAD_DIR / name).exists():
        (UPLOAD_DIR / name).write_bytes(data)
    return {"ok": True}


# ---------- this computer ----------


def sync_once() -> str:
    address = urlparse(SYNC_URL)
    if address.scheme != "https" and address.hostname not in ("localhost", "127.0.0.1"):
        raise SyncError("SYNC_URL must start with https://, so nobody can read the token on the way.")
    if len(SYNC_TOKEN) < 24:
        raise SyncError("Set SYNC_TOKEN (at least 24 characters, the same here and on the server).")
    with _lock, httpx.Client(timeout=120, headers={"Authorization": f"Bearer {SYNC_TOKEN}"}) as client, SessionLocal() as db:
        reply = client.get(f"{SYNC_URL}/api/sync")
        if reply.status_code in (401, 404):
            raise SyncError("The hosted site refused: check that SYNC_TOKEN is the same there, and that it runs the latest version.")
        reply.raise_for_status()
        remote = reply.json()
        if remote["fields"] != FIELDS:
            raise SyncError("The hosted site runs another version of the code. Publish and update it, then syncing continues.")
        there = remote["content"]
        here = read_content(db)
        db.rollback()
        last = json.loads(BASE_FILE.read_text(encoding="utf-8")) if BASE_FILE.is_file() else {}
        same_start = last.get("start_id") == remote["start_id"] and last.get("url") == SYNC_URL
        merged = merge((last["content"] if same_start else remote["origin"]) or {}, here, there)
        if not merged["profile"]:
            raise SyncError("One side has no content; nothing was changed.")

        for name in media_in(merged):
            if not (UPLOAD_DIR / name).exists() and name in remote["media"]:
                file = client.get(f"{SYNC_URL}/media/{name}")
                file.raise_for_status()
                (UPLOAD_DIR / name).write_bytes(file.content)
            elif name not in remote["media"] and (UPLOAD_DIR / name).exists():
                client.put(f"{SYNC_URL}/api/sync/media/{name}", content=(UPLOAD_DIR / name).read_bytes()).raise_for_status()

        done = []
        new = version_of(merged)
        if new != version_of(here):
            replace_content(db, version_of(here), merged, "Before a sync from the hosted site")
            done.append("changes from the hosted site are now here")
        if new != version_of(there):
            sent = client.put(f"{SYNC_URL}/api/sync", json={"expected": version_of(there), "content": merged})
            if sent.status_code == 409:
                raise SyncError("The hosted site changed during the sync; trying again.")
            sent.raise_for_status()
            done.append("changes from here are now on the hosted site")
        if done or not same_start:
            temporary = BASE_FILE.with_suffix(".tmp")
            temporary.write_text(json.dumps({"url": SYNC_URL, "start_id": remote["start_id"], "content": merged}, ensure_ascii=False), encoding="utf-8")
            temporary.replace(BASE_FILE)
        return "Synced: " + "; ".join(done) if done else "Already the same"


async def run_forever() -> None:
    if not SYNC_URL or os.environ.get("SERVE_FRONTEND"):
        return  # the hosted site only answers, even if it got a copy of this computer's .env
    last = ""
    while True:
        wait = EVERY
        try:
            result = await asyncio.to_thread(sync_once)
            if result.startswith("Synced") or last:
                log.warning(result)
            last = ""
        except Exception as err:  # offline, or the server is restarting: say it once, keep trying
            wait = RETRY
            if str(err) != last:
                last = str(err)
                log.error("Sync with the hosted site failed: %s", err)
        due = time.time() + wait  # by the clock, so time the computer spends asleep counts too
        while time.time() < due:
            await asyncio.sleep(min(30, wait))


if __name__ == "__main__":
    if not SYNC_URL:
        print("Two-way sync is not set up (SYNC_URL is empty in .env).")
        sys.exit()
    try:
        print(sync_once())
    except Exception as err:
        sys.exit(f"Sync failed: {err}")
