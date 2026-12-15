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

## Publish a new version

    ./production.sh "What I changed"

Commits everything, builds the image for Intel/AMD and ARM, tests it, and pushes it to Docker Hub
(`rahadarmannabid/rahadarmannabid-portfolio`) and the code to GitHub, with the same new tag: v1, v2, v3…
Both are public. The image contains the code and the content visitors see, never `.env`, messages,
visitor questions or the assistant's chats.

On the server, put `docker-compose.yml` and a `.env` in one folder. Set your own `ADMIN_PASSWORD` and
`SESSION_SECRET` there: the site will not start with the sample values. Then, for every new version:

    docker compose pull && docker compose up -d

The site is on port 8000. The content of each new image replaces the live content, so edit on your own
computer and publish. If you edit on the live site at `/admin` instead, set `CONTENT_FROM_IMAGE=false` in `.env`.
Behind a reverse proxy, set `FORWARDED_ALLOW_IPS` so the chat's limits count each visitor separately.
Automatic backups and the assistant's screenshots do not run in the container.

## Visitor questions

Every question a visitor asks the chat is saved with its answer, and listed at `/admin` under Questions.
Questions are saved even when the chat could not answer. No name or address is stored.
Questions refused by the hourly or daily limit are not saved.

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
