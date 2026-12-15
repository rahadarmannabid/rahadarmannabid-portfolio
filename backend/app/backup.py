"""Automatic backups of everything the site needs, with a record of what changed.

While the backend runs, it checks every few minutes whether anything changed, and if so writes a new
backup into each folder in BACKUP_DIRS (by default ~/Backups/portfolio-site, on the computer's own disk),
then copies it to Cloudflare R2 when that is set up (see cloud.py).

A backup holds:
- data/site.db   all content, the theme and layout settings, the assistant's chats and change history
- uploads/       images and PDFs shown on the site
- storage/       files given to or downloaded by the assistant
- code/          the site's source code (frontend and backend), without .env, packages or build output
- site.json      the site's content and theme in readable form
- changes.json   what changed since the previous backup (also added to CHANGELOG.md in the backup folder)

The database is copied with SQLite's online backup, so a backup is consistent even mid-change. Files
that did not change are hard-linked to the previous backup, so only new or changed files take space.
Old backups are thinned out: all from the last 2 days, one a day for 30 days, one a week for 6 months.

Restore with:  .venv/bin/python restore_backup.py   (in the backend folder, with the backend stopped)
"""

import asyncio
import hashlib
import json
import logging
import os
import shutil
import sqlite3
import time
from datetime import datetime, timedelta
from pathlib import Path

from .database import BASE_DIR, DATA_DIR, STORAGE_DIR, UPLOAD_DIR

log = logging.getLogger(__name__)

DB_FILE = DATA_DIR / "site.db"
PROJECT_DIR = BASE_DIR.parent
PREFIX = "backup-"
STAMP = "%Y%m%d-%H%M%S"
CHECK_EVERY = max(60, int(os.environ.get("BACKUP_CHECK_SECONDS", "300") or 300))
DEFAULT_DIR = Path.home() / "Backups" / "portfolio-site"

# The site's code: these folders and files of the project, minus what can be rebuilt or must stay private.
CODE_PATHS = ["frontend", "backend", "README.md", "start.sh", "production.sh", "Dockerfile", "docker-compose.yml", ".dockerignore", ".env.example", ".gitignore"]
CODE_SKIP_DIRS = {"node_modules", "dist", ".vite", ".venv", "venv", "__pycache__", ".pytest_cache", "data", "uploads", "storage", "content", ".git"}
CODE_SKIP_FILES = {".env", ".DS_Store"}
CODE_SKIP_SUFFIXES = {".pyc", ".log"}


def backup_dirs() -> list[Path]:
    raw = os.environ.get("BACKUP_DIRS", "").strip()
    if raw.lower() in {"off", "none", "false"}:
        return []
    paths = [Path(os.path.expanduser(part.strip())) for part in raw.split(",") if part.strip()] if raw else [DEFAULT_DIR]
    return [p.resolve() for p in paths]


# ---------- what goes into a backup ----------

def code_files() -> list[tuple[Path, Path]]:
    """(source file, path inside code/) for every source file of the site."""
    found = []
    for name in CODE_PATHS:
        top = PROJECT_DIR / name
        if top.is_file():
            if top.name not in CODE_SKIP_FILES:
                found.append((top, Path(name)))
            continue
        if not top.is_dir():
            continue
        for root, dirs, names in os.walk(top):
            dirs[:] = [d for d in dirs if d not in CODE_SKIP_DIRS and not (Path(root) == BASE_DIR and d in {"data", "uploads", "storage"})]
            for file in names:
                path = Path(root) / file
                if file in CODE_SKIP_FILES or file.startswith(".env") and file != ".env.example" or path.suffix in CODE_SKIP_SUFFIXES or path.is_symlink():
                    continue
                found.append((path, path.relative_to(PROJECT_DIR)))
    return found


def _folder_files(folder: Path) -> list[tuple[Path, Path]]:
    if not folder.exists():
        return []
    return [(p, p.relative_to(folder)) for p in folder.rglob("*") if p.is_file() and not p.is_symlink()]


def fingerprint() -> str:
    """Changes whenever the content, a file, or the code changes."""
    digest = hashlib.sha256()
    if DB_FILE.exists():
        digest.update(DB_FILE.read_bytes())  # the content itself: any edit changes it
    groups = {"uploads": _folder_files(UPLOAD_DIR), "storage": _folder_files(STORAGE_DIR), "code": code_files()}
    for group, items in groups.items():
        for path, relative in sorted(items, key=lambda item: str(item[1])):
            stat = path.stat()
            digest.update(f"{group}/{relative}:{stat.st_size}:{int(stat.st_mtime)}\n".encode())
    return digest.hexdigest()


def _list(dest: Path) -> list[Path]:
    return sorted(p for p in dest.glob(PREFIX + "*") if p.is_dir() and not p.name.endswith(".partial") and (p / "manifest.json").exists())


def _copy_files(items: list[tuple[Path, Path]], target: Path, previous: Path | None) -> tuple[int, int]:
    """Copy files, hard-linking those unchanged since the previous backup. Returns (copied, linked)."""
    copied = linked = 0
    for path, relative in items:
        out = target / relative
        out.parent.mkdir(parents=True, exist_ok=True)
        old = previous / relative if previous else None
        stat = path.stat()
        if old and old.is_file():
            old_stat = old.stat()
            if old_stat.st_size == stat.st_size and int(old_stat.st_mtime) == int(stat.st_mtime):
                try:
                    os.link(old, out)
                    linked += 1
                    continue
                except OSError:
                    pass  # a file system without hard links: copy instead
        shutil.copy2(path, out)
        copied += 1
    return copied, linked


def export_site(db_file: Path) -> dict:
    """The site's content and theme, read from a database file, in readable form."""
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    from .routers.public import build_site
    from .schemas import SiteOut

    engine = create_engine(f"sqlite:///{db_file}")
    try:
        with sessionmaker(bind=engine)() as db:
            return SiteOut.model_validate(build_site(db), from_attributes=True).model_dump(mode="json")
    finally:
        engine.dispose()


# ---------- what changed ----------

def _short(value, limit: int = 80) -> str:
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _name(item: dict) -> str:
    return _short(item.get("title") or item.get("name") or item.get("caption") or item.get("label") or item.get("text") or f"#{item.get('id')}", 70)


def _field_changes(before: dict, after: dict, skip=("id", "sort_order")) -> list[str]:
    lines = []
    for key in sorted(set(before) | set(after)):
        if key in skip or before.get(key) == after.get(key):
            continue
        old, new = before.get(key), after.get(key)
        if key == "custom_css":
            old_lines, new_lines = set((old or "").splitlines()), set((new or "").splitlines())
            lines.append(f"custom CSS changed (+{len(new_lines - old_lines)} / -{len(old_lines - new_lines)} lines)")
        elif isinstance(old, (str, int, float, bool, type(None))) and isinstance(new, (str, int, float, bool, type(None))) and len(str(old)) <= 80 and len(str(new)) <= 80:
            lines.append(f"{key}: {_short(old) if old not in (None, '') else '(empty)'} → {_short(new) if new not in (None, '') else '(empty)'}")
        else:
            lines.append(f"{key} changed")
    return lines


def compare_sites(before: dict, after: dict) -> list[str]:
    changes = []
    for section in sorted(set(before) | set(after)):
        old, new = before.get(section), after.get(section)
        if old == new:
            continue
        label = section.replace("_", " ").capitalize()
        if isinstance(old, dict) or isinstance(new, dict):
            for line in _field_changes(old or {}, new or {}):
                changes.append(f"{label}: {line}")
            continue
        old_by_id = {item.get("id"): item for item in old or [] if isinstance(item, dict)}
        new_by_id = {item.get("id"): item for item in new or [] if isinstance(item, dict)}
        for key, item in new_by_id.items():
            if key not in old_by_id:
                changes.append(f"{label}: added “{_name(item)}”")
        for key, item in old_by_id.items():
            if key not in new_by_id:
                changes.append(f"{label}: removed “{_name(item)}”")
        moved = False
        for key in old_by_id.keys() & new_by_id.keys():
            fields = _field_changes(old_by_id[key], new_by_id[key])
            if fields:
                changes.append(f"{label}: edited “{_name(new_by_id[key])}” ({'; '.join(fields[:4])}{'; …' if len(fields) > 4 else ''})")
            elif old_by_id[key].get("sort_order") != new_by_id[key].get("sort_order"):
                moved = True
        if moved:
            changes.append(f"{label}: order changed")
    return changes


def _file_list(folder: Path) -> dict[str, tuple[int, int]]:
    if not folder.exists():
        return {}
    return {str(p.relative_to(folder)): (p.stat().st_size, int(p.stat().st_mtime)) for p in folder.rglob("*") if p.is_file()}


def compare_files(previous: Path | None, current: Path) -> list[str]:
    changes = []
    for group, label in (("code", "Code"), ("uploads", "Site files"), ("storage", "Assistant files")):
        old = _file_list(previous / group) if previous else {}
        new = _file_list(current / group)
        added = sorted(set(new) - set(old))
        removed = sorted(set(old) - set(new))
        edited = sorted(name for name in set(new) & set(old) if new[name] != old[name])
        for kind, names in (("added", added), ("removed", removed), ("changed", edited)):
            if not names:
                continue
            if len(names) <= 8:
                changes += [f"{label}: {kind} {name}" for name in names]
            else:
                changes.append(f"{label}: {kind} {len(names)} files (e.g. {', '.join(names[:3])})")
    return changes


def recent_assistant_changes(db_file: Path, since: datetime | None) -> list[str]:
    """Labels of changes applied through the assistant since the previous backup."""
    try:
        with sqlite3.connect(f"file:{db_file}?mode=ro", uri=True) as con:
            rows = con.execute("SELECT label, created_at FROM revisions ORDER BY id").fetchall()
    except sqlite3.Error:
        return []
    out = []
    for label, created in rows:
        try:
            when = datetime.fromisoformat(str(created))
        except ValueError:
            continue
        # revisions are stored in UTC
        if since is None or when > since - (datetime.now() - datetime.utcnow()):
            out.append(_short(label, 160))
    return out[-20:] if since is not None else []


def _append_changelog(dest: Path, name: str, created: str, reason: str, changes: list[str], via_assistant: list[str]) -> None:
    lines = [f"## {created.replace('T', ' ')} ({name}, {reason})", ""]
    lines += [f"- {change}" for change in changes] or ["- (first backup)" if reason == "first backup" else "- no visible change"]
    if via_assistant:
        lines += ["", "Applied through Shongshkar:"] + [f"- {label}" for label in via_assistant]
    log_file = dest / "CHANGELOG.md"
    existing = log_file.read_text(encoding="utf-8") if log_file.exists() else "# Site change log\n\nNewest first. One entry per backup.\n\n"
    head, _, rest = existing.partition("\n## ")
    entry = "\n".join(lines) + "\n\n"
    log_file.write_text(head.rstrip("\n") + "\n\n" + entry + ("## " + rest if rest else ""), encoding="utf-8")


# ---------- making backups ----------

def make_backup(dest: Path, reason: str = "", print_: str = "") -> Path:
    dest.mkdir(parents=True, exist_ok=True)
    existing = _list(dest)
    previous = existing[-1] if existing else None
    name = PREFIX + datetime.now().strftime(STAMP)
    final = dest / name
    work = dest / (name + ".partial")
    shutil.rmtree(work, ignore_errors=True)
    (work / "data").mkdir(parents=True)

    # A consistent copy of the database, even while the site is writing to it.
    with sqlite3.connect(DB_FILE) as source, sqlite3.connect(work / "data" / "site.db") as target:
        source.backup(target)
        if target.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise RuntimeError("the database copy failed its integrity check")

    counts = [
        _copy_files(_folder_files(UPLOAD_DIR), work / "uploads", previous / "uploads" if previous else None),
        _copy_files(_folder_files(STORAGE_DIR), work / "storage", previous / "storage" if previous else None),
        _copy_files(code_files(), work / "code", previous / "code" if previous else None),
    ]

    # What changed since the previous backup.
    site = export_site(work / "data" / "site.db")
    (work / "site.json").write_text(json.dumps(site, ensure_ascii=False, indent=1), encoding="utf-8")
    changes, via_assistant = [], []
    previous_time = None
    if previous:
        try:
            before = json.loads((previous / "site.json").read_text(encoding="utf-8"))
            changes = compare_sites(before, site)
        except (OSError, ValueError):
            changes = ["(the previous backup has no readable content to compare with)"]
        changes += compare_files(previous, work)
        previous_time = datetime.strptime(previous.name[len(PREFIX):], STAMP)
        via_assistant = recent_assistant_changes(work / "data" / "site.db", previous_time)
    else:
        reason = "first backup"
    created = datetime.now().isoformat(timespec="seconds")
    (work / "changes.json").write_text(
        json.dumps({"since": previous.name if previous else None, "changes": changes, "applied_through_assistant": via_assistant}, ensure_ascii=False, indent=1),
        encoding="utf-8",
    )
    manifest = {
        "created": created,
        "reason": reason,
        "fingerprint": print_,
        "database_bytes": (work / "data" / "site.db").stat().st_size,
        "files_copied": sum(c[0] for c in counts),
        "files_unchanged": sum(c[1] for c in counts),
        "changes": len(changes),
    }
    (work / "manifest.json").write_text(json.dumps(manifest, indent=2))
    work.rename(final)  # only complete backups get the final name
    _append_changelog(dest, name, created, reason, changes, via_assistant)
    prune(dest)
    return final


def keep_names(names: list[str], now: datetime | None = None) -> set[str]:
    """Which backups to keep: all from the last 2 days, one a day for 30 days, one a week for 26 weeks, and the newest."""
    now = now or datetime.now()
    keep: set[str] = set()
    days: set = set()
    weeks: set = set()
    for name in sorted(names, reverse=True):  # newest first
        try:
            when = datetime.strptime(name[len(PREFIX):][:15], STAMP)
        except ValueError:
            keep.add(name)  # not ours to judge
            continue
        age = now - when
        if age <= timedelta(days=2):
            keep.add(name)
        elif age <= timedelta(days=30) and when.date() not in days:
            days.add(when.date())
            keep.add(name)
        elif age <= timedelta(weeks=26) and when.isocalendar()[:2] not in weeks:
            weeks.add(when.isocalendar()[:2])
            keep.add(name)
    if names:
        keep.add(max(names))
    return keep


def prune(dest: Path, now: datetime | None = None) -> list[Path]:
    backups = _list(dest)
    keep = keep_names([p.name for p in backups], now)
    removed = []
    for path in backups:
        if path.name not in keep:
            shutil.rmtree(path, ignore_errors=True)
            removed.append(path)
    for leftover in dest.glob(PREFIX + "*.partial"):  # from a backup that was interrupted
        shutil.rmtree(leftover, ignore_errors=True)
    return removed


_last = {"fingerprint": None, "time": 0.0, "error": "", "cloud_error": ""}


def _latest_fingerprint(dest: Path) -> str | None:
    found = _list(dest) if dest.exists() else []
    if not found:
        return None
    try:
        return json.loads((found[-1] / "manifest.json").read_text()).get("fingerprint")
    except (OSError, ValueError):
        return None


def backup_if_changed(reason: str) -> list[Path]:
    dirs = backup_dirs()
    if not dirs or not DB_FILE.exists():
        return []
    current = fingerprint()
    made, errors = [], []
    if current != _last["fingerprint"]:
        for dest in dirs:
            if current == _latest_fingerprint(dest):
                continue  # this folder already has the current state (for example after a restart)
            try:
                made.append(make_backup(dest, reason, current))
            except Exception as err:  # a missing drive or a full disk must never stop the site
                errors.append(f"{dest}: {err}")
                log.error("Backup to %s failed: %s", dest, err)
        _last["error"] = "; ".join(errors)
        if not errors:
            _last["fingerprint"] = current  # otherwise try again at the next check
        if made:
            _last["time"] = time.time()
            log.info("Backup saved: %s", ", ".join(str(p) for p in made))

    # Copy the newest backup to the cloud. This also catches up after the network or R2 was down.
    from . import cloud

    if cloud.configured():
        try:
            newest = max((b for d in dirs if d.exists() for b in _list(d)), key=lambda p: p.name, default=None)
            if newest is not None:
                cloud.upload_if_needed(newest)
            _last["cloud_error"] = ""
        except Exception as err:
            _last["cloud_error"] = str(err)
            log.error("Cloud backup failed: %s", err)
    return made


def status() -> dict:
    from . import cloud

    newest = None
    for dest in backup_dirs():
        found = _list(dest) if dest.exists() else []
        if found and (newest is None or found[-1].name > newest.name):
            newest = found[-1]
    return {
        "folders": [str(d) for d in backup_dirs()],
        "latest": newest.name[len(PREFIX):] if newest else None,
        "error": _last["error"],
        "cloud": cloud.configured(),
        "cloud_error": _last["cloud_error"],
    }


async def run_forever() -> None:
    """Back up at startup if anything changed, then check every few minutes."""
    if not backup_dirs():
        log.warning("Backups are turned off (BACKUP_DIRS=off).")
        return
    reason = "startup"
    while True:
        try:
            await asyncio.to_thread(backup_if_changed, reason)
        except Exception as err:
            log.error("Backup check failed: %s", err)
        reason = "content changed"
        await asyncio.sleep(CHECK_EVERY)
