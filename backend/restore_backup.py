"""Put the site back the way it was in one of the automatic backups.

Stop the backend first, then, in the backend folder:

    .venv/bin/python restore_backup.py            list the backups
    .venv/bin/python restore_backup.py latest     restore the newest one
    .venv/bin/python restore_backup.py 20261215-013000   restore that one
    .venv/bin/python restore_backup.py --log      show what changed in each backup
    .venv/bin/python restore_backup.py --cloud            list the backups in Cloudflare R2
    .venv/bin/python restore_backup.py --cloud latest     download the newest from R2 and restore it

The site's code is in each backup's code/ folder. It is not put back automatically: copy back what you need.

Before anything is replaced, the current state is saved as one more backup, so a restore can be undone.
"""

import json
from datetime import datetime
import shutil
import socket
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app import backup  # noqa: E402
from app.database import STORAGE_DIR, UPLOAD_DIR  # noqa: E402


def all_backups() -> list[Path]:
    found = []
    for dest in backup.backup_dirs():
        if dest.exists():
            found += backup._list(dest)
    return sorted(found, key=lambda p: p.name)


def describe(path: Path) -> str:
    try:
        info = json.loads((path / "manifest.json").read_text())
    except (OSError, ValueError):
        info = {}
    size = sum(f.stat().st_size for f in path.rglob("*") if f.is_file()) / 1e6
    return f"{path.name[len(backup.PREFIX):]}  {info.get('reason', ''):<16} {size:7.1f} MB  {path.parent}"


def backend_running() -> bool:
    with socket.socket() as sock:
        sock.settimeout(0.5)
        return sock.connect_ex(("127.0.0.1", 8000)) == 0


def replace_folder(source: Path, target: Path) -> None:
    """Make target an exact copy of source (real copies, never links to the backup)."""
    if target.exists():
        shutil.rmtree(target)
    if source.exists():
        shutil.copytree(source, target, copy_function=shutil.copy2)
    else:
        target.mkdir(parents=True)


def cloud_command(args: list[str]) -> Path | None:
    """--cloud: list cloud backups, or download one. Returns the downloaded folder to restore."""
    from app import cloud

    if not cloud.configured():
        print("Cloud backups are not set up: fill in R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET and BACKUP_PASSPHRASE in .env.")
        return None
    names = cloud.snapshots()
    if not args:
        if not names:
            print("No backups in the cloud yet.")
        for name in names:
            changes = cloud.read_snapshot(name).get("changes", {}).get("changes", [])
            print(f"  {name[len(backup.PREFIX):]}  {len(changes)} change(s)" + (f": {changes[0]}" if changes else ""))
        if names:
            print("\nRestore one with:  .venv/bin/python restore_backup.py --cloud <date-time>   (or: latest)")
        return None
    wanted = args[0]
    name = names[-1] if wanted == "latest" and names else next((n for n in reversed(names) if n.endswith(wanted)), None)
    if name is None:
        print(f"No cloud backup called {wanted}.")
        return None
    print("Downloading", name, "from R2…")
    folder = cloud.download(name, backup.backup_dirs()[0])
    print("Downloaded to", folder)
    return folder


def main() -> int:
    backups = all_backups()
    args = [a for a in sys.argv[1:] if a != "--force"]
    if args[:1] == ["--log"]:
        for dest in backup.backup_dirs():
            log_file = dest / "CHANGELOG.md"
            if log_file.exists():
                print(log_file.read_text(encoding="utf-8"))
        return 0
    if args[:1] == ["--cloud"]:
        if len(args) > 1 and backend_running() and "--force" not in sys.argv:
            print("The backend seems to be running (port 8000). Stop it first, then run this again.")
            return 1
        folder = cloud_command(args[1:])
        if folder is None:
            return 0 if len(args) == 1 else 1
        backups, args = [folder], [folder.name[len(backup.PREFIX):]]
    if not args:
        if not backups:
            print("No backups found in:", ", ".join(str(d) for d in backup.backup_dirs()))
            return 1
        print("Backups (oldest first):\n")
        for path in backups:
            print(" ", describe(path))
        print("\nRestore one with:  .venv/bin/python restore_backup.py <date-time>   (or: latest)")
        return 0

    wanted = args[0]
    chosen = backups[-1] if wanted == "latest" and backups else next((p for p in reversed(backups) if p.name.endswith(wanted)), None)
    if chosen is None:
        print(f"No backup called {wanted}. Run without arguments to list them.")
        return 1
    if backend_running() and "--force" not in sys.argv:
        print("The backend seems to be running (port 8000). Stop it first, then run this again.")
        return 1

    print("Restoring:", describe(chosen))
    dest = backup.backup_dirs()[0]
    try:
        safety = backup.make_backup(dest, "before restore", backup.fingerprint())
        print("Saved the current state first:", safety.name)
    except Exception as err:  # the current data may be damaged: that is often why you are restoring
        raw = dest / f"damaged-{datetime.now().strftime(backup.STAMP)}"
        raw.mkdir(parents=True)
        if backup.DB_FILE.exists():
            shutil.copy2(backup.DB_FILE, raw / "site.db")
        print(f"The current state could not be backed up normally ({err}). A raw copy of the database is in {raw}")

    # Swap in the backup's database file whole (works even if the current file is damaged).
    temporary = backup.DB_FILE.with_name("site.db.restoring")
    shutil.copy2(chosen / "data" / "site.db", temporary)
    with sqlite3.connect(temporary) as check:
        if check.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            temporary.unlink()
            print("That backup's database is damaged. Pick an older one.")
            return 1
    for leftover in (backup.DB_FILE.with_name("site.db-journal"), backup.DB_FILE.with_name("site.db-wal"), backup.DB_FILE.with_name("site.db-shm")):
        leftover.unlink(missing_ok=True)
    temporary.replace(backup.DB_FILE)
    replace_folder(chosen / "uploads", UPLOAD_DIR)
    replace_folder(chosen / "storage", STORAGE_DIR)
    print("Done. Start the backend again.")
    print(f"(The site's code from that time is in {chosen / 'code'}, if you need it.)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
