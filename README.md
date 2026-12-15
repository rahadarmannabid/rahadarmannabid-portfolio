# Personal site

A research portfolio based on the Home HTML mockup. The public page is React. Content is stored by a FastAPI app, and you edit it at `/admin`.

## Run

From `backend/`:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp ../.env.example ../.env
uvicorn app.main:app --reload --port 8000
```

From `frontend/`:

```bash
npm install
npm run dev
```

Open http://localhost:5173. The editor is at http://localhost:5173/admin.

All settings live in one `.env` file in the project folder (next to `backend/` and `frontend/`). The password is `ADMIN_PASSWORD` in it. The sample value is `changeme`. Change `SESSION_SECRET` before you share the site.

The first launch copies the mockup’s text and images into the database, so the page starts out looking like the design. Replace any of it in the editor: profile, Calendly link, logos, photos, news, topics, publications, projects, recognitions, mentorship, courses, hobbies, and the message inbox.

## Backups

While the backend runs, it backs up the site within 5 minutes of any change (and at startup), into each
folder in `BACKUP_DIRS` in `.env` (default `~/Backups/portfolio-site`, on the computer's own disk).
Each backup holds the database, `backend/uploads` and `backend/storage`. Unchanged files are shared between
backups, so they take little space. Kept: everything from the last 2 days, one a day for 30 days, one a week for 6 months.

To restore, stop the backend, then in `backend/`:

    .venv/bin/python restore_backup.py           # list backups
    .venv/bin/python restore_backup.py latest    # or a date-time from the list

The current state is saved first, so a restore can itself be undone.

Each backup also contains the site's code (`code/`, without `.env`), a readable export of the content
(`site.json`), and what changed since the previous backup (`changes.json`). All changes are listed, newest
first, in `CHANGELOG.md` in the backup folder, or with `restore_backup.py --log`.

### Cloud copy (Cloudflare R2)

Fill in `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` and `BACKUP_PASSPHRASE` in `.env`.
Every backup is then also copied to R2, encrypted on this computer with the passphrase. Each file is
uploaded once, so later backups only send what changed. Keep the passphrase in a password manager:
without it the cloud copies cannot be restored.

    .venv/bin/python restore_backup.py --cloud           # list cloud backups
    .venv/bin/python restore_backup.py --cloud latest    # download and restore (backend stopped)
