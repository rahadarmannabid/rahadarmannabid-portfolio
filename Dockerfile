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
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ ./
COPY --from=frontend /site/dist /app/frontend/dist
# Backups are off here: they are made for the computer the site is edited on.
ENV PYTHONUNBUFFERED=1 SERVE_FRONTEND=/app/frontend/dist BACKUP_DIRS=off
RUN useradd --create-home site && mkdir -p data uploads storage && chown site data uploads storage
USER site
# Keep these three between versions: the database, images and PDFs, and the assistant's files.
VOLUME ["/app/backend/data", "/app/backend/uploads", "/app/backend/storage"]
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/site/version')"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
