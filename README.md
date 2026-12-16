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

Commits everything, builds the image for Intel/AMD (linux/amd64, for Koyeb and most VPS), tests it, and pushes it to Docker Hub
(`rahadarmannabid/rahadarmannabid-portfolio`) and the code to GitHub, with the same new tag: v1, v2, v3…
Both are public. The image contains the code and the content visitors see, never `.env`, messages,
visitor questions or the assistant's chats.

On the server, put `docker-compose.yml` and a `.env` in one folder. Set your own `ADMIN_PASSWORD` and
`SESSION_SECRET` there: the site will not start with the sample values. Then, for every new version:

    docker compose pull && docker compose up -d

The site is on port 8000. A new image updates the code; the live site keeps its own content.

To edit the live site by chatting, open the assistant there, click the lock at the top and enter `ADMIN_PASSWORD`
(or add `?edit` to the address). After that, this browser shows the Edit tab. Visitors can't edit without the password.

### Koyeb

Create a Web Service from the Docker image `rahadarmannabid/rahadarmannabid-portfolio:<tag>`, port 8000, one
instance. There is no `.env` there: add `ADMIN_PASSWORD`, `SESSION_SECRET`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`
and `SYNC_TOKEN` as environment variables (secrets). Attach a volume at `/data` to keep messages, visitor questions
and live edits. Free instances cannot have one: their disk is wiped on every deploy, so there the two-way sync only
saves content edits made while your computer was syncing, and messages and questions are lost.

### Two-way sync

Edit here or on the live site: changes go both ways every hour (`SYNC_EVERY_MINUTES`) while the backend runs on your
computer, and catch up at the next start if it was off. To sync right away: `cd backend && .venv/bin/python -m app.sync`

1. Make a token: `openssl rand -hex 32`
2. Put `SYNC_TOKEN=<token>` in both `.env` files, and `SYNC_URL=https://your-site` only in the one on your computer.
3. Restart both.

Edits to different things are merged. If the same field was changed on both sides, the live site wins; the old
content is saved first. Messages, visitor questions and the assistant's chats are not synced. Both sides must run
the same version of the code: if the data fields differ, syncing waits until the server is updated.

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
