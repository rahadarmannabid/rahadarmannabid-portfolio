"""The site's public content, packed into the Docker image.

`python -m app.published` writes backend/content/: the same tables the site shows (site.json) and the
images and PDFs they use (media/). Messages, visitor questions, the assistant's chats and files, and .env
are never included, because the image is public.

In the container, load_published() fills a new database with it. Later images leave the database alone,
so edits made on the live site are kept, unless CONTENT_FROM_IMAGE=true: then each new image's content
replaces the live content once (messages and questions always stay; the old content can be undone).
"""

import json
import os
import re
import shutil
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from .assistant.content import restore_snapshot, take_snapshot
from .database import BASE_DIR, DATA_DIR, UPLOAD_DIR, SessionLocal
from .models import Profile, Revision

CONTENT_DIR = BASE_DIR / "content"
# The packed content this database started from, and a random name for that start. The two-way sync uses them
# to notice that the hosted site was reset (some hosts wipe the disk on every deploy) instead of edited.
ORIGIN = DATA_DIR / "published.json"
START_ID = DATA_DIR / "published-id"


def export() -> None:
    with SessionLocal() as db:
        text = json.dumps(take_snapshot(db), ensure_ascii=False, indent=1, sort_keys=True)
        db.rollback()
    shutil.rmtree(CONTENT_DIR, ignore_errors=True)
    (CONTENT_DIR / "media").mkdir(parents=True)
    (CONTENT_DIR / "site.json").write_text(text, encoding="utf-8")
    names = sorted(set(re.findall(r"/media/([\w.-]+)", text)))
    for name in names:
        if (UPLOAD_DIR / name).is_file():
            shutil.copy2(UPLOAD_DIR / name, CONTENT_DIR / "media" / name)
        else:
            print(f"Warning: the site uses {name}, but it is missing from uploads")
    print(f"Packed the site's public content: {len(names)} images and PDFs")


def load_published(db: Session) -> None:
    source = CONTENT_DIR / "site.json"
    if not os.environ.get("SERVE_FRONTEND") or not source.is_file():
        return  # only in the Docker image
    text = source.read_text(encoding="utf-8")
    is_new = db.scalar(select(Profile.id).limit(1)) is None
    refresh = os.environ.get("CONTENT_FROM_IMAGE", "").strip().lower() in {"1", "true", "yes"}
    applied = ORIGIN.read_text(encoding="utf-8") if ORIGIN.is_file() else ""
    if not is_new and not (refresh and applied != text):
        return
    for path in (CONTENT_DIR / "media").iterdir():
        if not (UPLOAD_DIR / path.name).exists():
            shutil.copy2(path, UPLOAD_DIR / path.name)
    if not is_new:
        db.add(Revision(label="Before the content from a new Docker image", snapshot=take_snapshot(db)))
    restore_snapshot(db, json.loads(text))
    db.commit()
    ORIGIN.write_text(text, encoding="utf-8")
    START_ID.write_text(uuid.uuid4().hex)


if __name__ == "__main__":
    export()
