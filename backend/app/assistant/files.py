"""Files given to the assistant: stored privately in backend/storage, read and searched by the model."""

import base64
import re
import shutil
import uuid
import zipfile
from pathlib import Path, PurePosixPath

from sqlalchemy.orm import Session

from ..database import STORAGE_DIR, UPLOAD_DIR
from ..models import StoredFile

IMAGE = {".png", ".jpg", ".jpeg", ".gif", ".webp"}
PUBLISHABLE = IMAGE | {".svg", ".pdf"}
TEXT = {
    ".txt", ".md", ".markdown", ".rst", ".csv", ".tsv", ".json", ".yaml", ".yml", ".toml", ".ini", ".cfg",
    ".html", ".htm", ".css", ".scss", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".vue", ".svelte",
    ".py", ".ipynb", ".r", ".jl", ".java", ".kt", ".c", ".h", ".cpp", ".hpp", ".cs", ".go", ".rs", ".rb",
    ".php", ".swift", ".m", ".sh", ".sql", ".tex", ".bib", ".xml", ".svg", ".env.example", ".gitignore",
}
MAX_UPLOAD = 25 * 1024 * 1024
MAX_ZIP = 50 * 1024 * 1024
MAX_UNZIPPED = 200 * 1024 * 1024
MAX_ZIP_ENTRIES = 5000
SKIP_DIRS = {"node_modules", ".git", "__pycache__", ".venv", "venv", "dist", "build", ".next", ".DS_Store", "__MACOSX"}


class FileError(ValueError):
    pass


def kind_for(name: str) -> str:
    suffix = Path(name).suffix.lower()
    if suffix in IMAGE:
        return "image"
    if suffix == ".pdf":
        return "pdf"
    if suffix == ".zip":
        return "archive"
    if suffix in TEXT or Path(name).name.lower() in {"readme", "license", "makefile", "dockerfile"}:
        return "text"
    return ""


def _safe_name(name: str) -> str:
    keep = "".join(ch if ch.isalnum() or ch in "._- " else "_" for ch in Path(name).name)
    return keep.strip() or "file"


def save_upload(db: Session, filename: str, data: bytes) -> StoredFile:
    kind = kind_for(filename)
    if not kind:
        raise FileError("Use an image (PNG, JPG, GIF, WEBP), a PDF, a ZIP of a project, or a text/code file.")
    limit = MAX_ZIP if kind == "archive" else MAX_UPLOAD
    if len(data) > limit:
        raise FileError(f"That file is larger than {limit // (1024 * 1024)} MB.")

    folder = STORAGE_DIR / uuid.uuid4().hex
    folder.mkdir(parents=True)
    target = folder / _safe_name(filename)
    target.write_bytes(data)
    note = ""
    try:
        if kind == "pdf":
            note = _extract_pdf(target)
        elif kind == "archive":
            note = _extract_zip(target, folder / "files")
        elif kind == "text":
            target.read_bytes().decode("utf-8")
    except UnicodeDecodeError:
        shutil.rmtree(folder, ignore_errors=True)
        raise FileError("That file is not readable text.")
    except FileError:
        shutil.rmtree(folder, ignore_errors=True)
        raise

    row = StoredFile(
        original_name=filename[:300],
        kind=kind,
        path=str(target.relative_to(STORAGE_DIR)),
        size=len(data),
        note=note,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _extract_pdf(path: Path) -> str:
    from pypdf import PdfReader

    try:
        reader = PdfReader(str(path))
        pages = []
        for number, page in enumerate(reader.pages, start=1):
            pages.append(f"--- page {number} ---\n{page.extract_text() or ''}")
    except Exception as err:  # pypdf raises many kinds of errors on broken files
        raise FileError(f"Could not read that PDF: {err}")
    text = "\n".join(pages)
    path.with_suffix(".txt").write_text(text, encoding="utf-8")
    return f"{len(reader.pages)} pages" + ("" if text.strip() else ", no extractable text (scanned?)")


def _extract_zip(path: Path, dest: Path) -> str:
    try:
        archive = zipfile.ZipFile(path)
    except zipfile.BadZipFile:
        raise FileError("That ZIP file is damaged.")
    with archive:
        entries = archive.infolist()
        if len(entries) > MAX_ZIP_ENTRIES:
            raise FileError(f"That ZIP has more than {MAX_ZIP_ENTRIES} files.")
        if sum(entry.file_size for entry in entries) > MAX_UNZIPPED:
            raise FileError("That ZIP is larger than 200 MB once unpacked.")
        dest.mkdir(parents=True)
        root = dest.resolve()
        count = 0
        for entry in entries:
            parts = PurePosixPath(entry.filename).parts
            if entry.is_dir() or any(part in SKIP_DIRS for part in parts):
                continue
            out = (dest / Path(*parts)).resolve()
            if not out.is_relative_to(root):  # a path that tries to escape the folder
                continue
            out.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(entry) as src, open(out, "wb") as dst:
                shutil.copyfileobj(src, dst)
            count += 1
    return f"{count} files unpacked"


def _base(row: StoredFile) -> Path:
    return STORAGE_DIR / row.path


def get_file(db: Session, file_id) -> StoredFile:
    row = db.get(StoredFile, file_id) if isinstance(file_id, int) else None
    if row is None:
        raise FileError(f"No file with id {file_id!r}. Call list_files.")
    return row


def describe(row: StoredFile) -> dict:
    return {
        "id": row.id,
        "name": row.original_name,
        "kind": row.kind,
        "size_kb": round(row.size / 1024, 1),
        "note": row.note,
        "uploaded": row.created_at.strftime("%Y-%m-%d %H:%M"),
        "source": source_url(row),
    }


def source_url(row: StoredFile) -> str:
    """The web address a file was downloaded from, or "" for files the owner uploaded."""
    match = re.search(r"from (https?://\S+)", row.note or "")
    return match.group(1) if match else ""


def content_path(row: StoredFile) -> Path:
    """The stored file itself, for showing it in the chat."""
    if row.kind == "archive":
        raise FileError("A project archive can't be previewed.")
    return _base(row)


MIME = {
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
    ".svg": "image/svg+xml", ".pdf": "application/pdf",
}


def mime_for(path: Path) -> str:
    return MIME.get(path.suffix.lower(), "text/plain; charset=utf-8")


def archive_tree(row: StoredFile, limit: int = 300) -> list[str]:
    root = _base(row).parent / "files"
    if not root.exists():
        return []
    paths = sorted(str(p.relative_to(root)) for p in root.rglob("*") if p.is_file())
    return paths[:limit] + ([f"… and {len(paths) - limit} more"] if len(paths) > limit else [])


def _text_path(row: StoredFile, inner: str | None) -> Path:
    if row.kind == "archive":
        if not inner:
            raise FileError("This is a project archive: give a path from list_archive.")
        root = (_base(row).parent / "files").resolve()
        target = (root / inner).resolve()
        if not target.is_relative_to(root) or not target.is_file():
            raise FileError(f"No file {inner!r} in that archive.")
        return target
    if row.kind == "pdf":
        return _base(row).with_suffix(".txt")
    if row.kind == "text":
        return _base(row)
    raise FileError("Images have no text to read. They are shown to you when attached to a message.")


def read_text(row: StoredFile, inner: str | None = None, offset: int = 0, limit: int = 12000) -> dict:
    path = _text_path(row, inner)
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError as err:
        raise FileError(str(err))
    offset = max(0, int(offset or 0))
    limit = max(500, min(int(limit or 12000), 30000))
    chunk = text[offset : offset + limit]
    result = {"file_id": row.id, "path": inner or row.original_name, "offset": offset, "total_chars": len(text), "text": chunk}
    if offset + limit < len(text):
        result["next_offset"] = offset + limit
    return result


def search(db: Session, query: str, file_id: int | None = None, limit: int = 40) -> list[dict]:
    needle = (query or "").lower().strip()
    if not needle:
        raise FileError("Give some text to search for.")
    rows = [get_file(db, file_id)] if file_id is not None else list(db.query(StoredFile).order_by(StoredFile.id.desc()))
    hits: list[dict] = []
    for row in rows:
        if row.kind == "image":
            continue
        if row.kind == "archive":
            root = _base(row).parent / "files"
            candidates = [(str(p.relative_to(root)), p) for p in root.rglob("*") if p.is_file() and p.stat().st_size < 2_000_000]
        else:
            try:
                candidates = [(None, _text_path(row, None))]
            except FileError:
                continue
        for inner, path in candidates:
            try:
                lines = path.read_text(encoding="utf-8").splitlines()
            except (UnicodeDecodeError, OSError):
                continue
            for number, line in enumerate(lines, start=1):
                if needle in line.lower():
                    hits.append({"file_id": row.id, "path": inner or row.original_name, "line": number, "text": line.strip()[:200]})
                    if len(hits) >= limit:
                        return hits
    return hits


def attachment_excerpt(row: StoredFile, limit: int = 15000) -> str:
    """What the model sees when a file is attached to a message (besides the image itself)."""
    head = f"[Attached file #{row.id}: {row.original_name} ({row.kind}, {round(row.size / 1024, 1)} KB{', ' + row.note if row.note else ''})]"
    if row.kind == "archive":
        return head + "\nFiles in the project:\n" + "\n".join(archive_tree(row, 200)) + "\nUse read_file with a path to read one."
    if row.kind in {"pdf", "text"}:
        data = read_text(row, None, 0, limit)
        more = f"\n[… {data['total_chars'] - limit} more characters: use read_file with offset {limit}]" if "next_offset" in data else ""
        return f"{head}\n{data['text']}{more}"
    return head


def image_data_url(row: StoredFile) -> str | None:
    if row.kind != "image" or row.size > 5 * 1024 * 1024:
        return None
    suffix = Path(row.path).suffix.lower().lstrip(".")
    mime = "image/jpeg" if suffix in {"jpg", "jpeg"} else f"image/{suffix}"
    return f"data:{mime};base64,{base64.b64encode(_base(row).read_bytes()).decode()}"


def publish(row: StoredFile, inner: str | None = None) -> str:
    """Copy a stored image or PDF into the public media folder and return its URL."""
    if row.kind == "archive":
        if not inner:
            raise FileError("Give the path of the image inside the archive.")
        root = (_base(row).parent / "files").resolve()
        source = (root / inner).resolve()
        if not source.is_relative_to(root) or not source.is_file():
            raise FileError(f"No file {inner!r} in that archive.")
    else:
        source = _base(row)
    suffix = source.suffix.lower()
    if suffix not in PUBLISHABLE:
        raise FileError("Only images and PDFs can be put on the site.")
    if suffix == ".svg" and source_url(row):
        # An SVG can carry scripts; one from an unknown website is not put on the public site.
        raise FileError("SVG images downloaded from the web can't be put on the site, for safety. Find a PNG or JPG version instead.")
    name = f"{uuid.uuid4().hex}{suffix}"
    shutil.copy(source, UPLOAD_DIR / name)
    return f"/media/{name}"


def remove(db: Session, row: StoredFile) -> None:
    shutil.rmtree(_base(row).parent, ignore_errors=True)
    db.delete(row)
    db.commit()
