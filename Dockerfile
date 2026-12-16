# The whole site in one image: FastAPI serves the API, the media and the built React page on port 8000.
FROM --platform=$BUILDPLATFORM node:20-slim AS frontend
WORKDIR /site
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim
WORKDIR /app/backend
COPY backend/requirements.txt ./
# playwright is only for the assistant's screenshots, which need Chrome; without it the image is much smaller
RUN grep -v playwright requirements.txt > /tmp/r.txt && pip install --no-cache-dir -r /tmp/r.txt
# Backups are off here: they are made for the computer the site is edited on.
# FORWARDED_ALLOW_IPS: private addresses, where a host's proxy is, so the chat's limits count each visitor separately.
ENV PYTHONUNBUFFERED=1 SERVE_FRONTEND=/app/frontend/dist DATA_ROOT=/data BACKUP_DIRS=off HOME=/tmp \
    FORWARDED_ALLOW_IPS=127.0.0.1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,100.64.0.0/10
RUN useradd --no-create-home site
# The big files first and on their own, the code last: a push sends only the layers from the first change on.
COPY backend/content/media ./content/media
COPY backend/seed_assets ./seed_assets
COPY backend/content/site.json ./content/
COPY backend/app ./app
COPY --from=frontend /site/dist /app/frontend/dist
# Keep this between versions: the database, images and PDFs, and the assistant's files.
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s CMD ["python", "-c", "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:%s/api/site/version' % os.environ.get('PORT', 8000))"]
# A host's volume belongs to root: hand it to the unprivileged user, then run as that user.
CMD ["sh", "-c", "mkdir -p /data && chown -R site:site /data && exec setpriv --reuid=site --regid=site --init-groups uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
