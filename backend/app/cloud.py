"""Copies of the backups in Cloudflare R2, encrypted on this computer before they are sent.

Layout in the bucket (under R2_PREFIX, default "portfolio-site"):
  meta.json                     salt for the key, and a check that the passphrase is right (no secrets)
  objects/<sha256>              each distinct file, encrypted. A file is uploaded once, however many backups contain it
  snapshots/<backup name>.enc   the list of files in one backup and what changed, encrypted

Encryption: AES-256-GCM with a key derived from BACKUP_PASSPHRASE (scrypt). Without the passphrase
the copies cannot be read, by Cloudflare or anyone else, and cannot be restored either.
Cloud copies are thinned out with the same rule as local backups.
"""

import base64
import hashlib
import json
import logging
import os
import secrets
from functools import lru_cache
from pathlib import Path

log = logging.getLogger(__name__)

MAGIC = b"PFBK1"
UPLOADED_MARK = ".uploaded-r2"


class CloudError(Exception):
    pass


def _env(name: str) -> str:
    return os.environ.get(name, "").strip()


def configured() -> bool:
    return all(_env(n) for n in ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "BACKUP_PASSPHRASE"))


def prefix() -> str:
    return (_env("R2_PREFIX") or "portfolio-site").strip("/")


@lru_cache(maxsize=1)
def client():
    import boto3
    from botocore.config import Config

    return boto3.client(
        "s3",
        endpoint_url=f"https://{_env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com",
        aws_access_key_id=_env("R2_ACCESS_KEY_ID"),
        aws_secret_access_key=_env("R2_SECRET_ACCESS_KEY"),
        region_name="auto",
        config=Config(retries={"max_attempts": 5, "mode": "standard"}, connect_timeout=15, read_timeout=120),
    )


def _bucket() -> str:
    return _env("R2_BUCKET")


def _key(*parts: str) -> str:
    return "/".join([prefix(), *parts])


def _get(key: str) -> bytes | None:
    from botocore.exceptions import ClientError

    try:
        return client().get_object(Bucket=_bucket(), Key=key)["Body"].read()
    except ClientError as err:
        if err.response.get("Error", {}).get("Code") in {"NoSuchKey", "404"}:
            return None
        raise


def _put(key: str, data: bytes) -> None:
    client().put_object(Bucket=_bucket(), Key=key, Body=data)


def _list_keys(sub: str) -> list[str]:
    keys, token = [], None
    while True:
        args = {"Bucket": _bucket(), "Prefix": _key(sub) + "/"}
        if token:
            args["ContinuationToken"] = token
        page = client().list_objects_v2(**args)
        keys += [item["Key"] for item in page.get("Contents", [])]
        if not page.get("IsTruncated"):
            return keys
        token = page.get("NextContinuationToken")


def _delete(keys: list[str]) -> None:
    for start in range(0, len(keys), 1000):
        chunk = keys[start : start + 1000]
        client().delete_objects(Bucket=_bucket(), Delete={"Objects": [{"Key": k} for k in chunk], "Quiet": True})


# ---------- encryption ----------

def _derive(passphrase: str, salt: bytes) -> bytes:
    return hashlib.scrypt(passphrase.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 * 1024 * 1024, dklen=32)


_key_cache: dict = {}


def _cipher_key() -> bytes:
    """The encryption key for this bucket. Creates meta.json the first time."""
    cache_id = (_bucket(), prefix(), _env("BACKUP_PASSPHRASE"))
    if cache_id in _key_cache:
        return _key_cache[cache_id]
    raw = _get(_key("meta.json"))
    if raw is None:
        salt = secrets.token_bytes(16)
        key = _derive(_env("BACKUP_PASSPHRASE"), salt)
        meta = {"version": 1, "salt": base64.b64encode(salt).decode(), "check": base64.b64encode(_encrypt(b"portfolio-backup", key, "check")).decode()}
        _put(_key("meta.json"), json.dumps(meta).encode())
    else:
        meta = json.loads(raw)
        key = _derive(_env("BACKUP_PASSPHRASE"), base64.b64decode(meta["salt"]))
        try:
            _decrypt(base64.b64decode(meta["check"]), key, "check")
        except CloudError:
            raise CloudError("BACKUP_PASSPHRASE does not match the one these cloud backups were made with.")
    _key_cache[cache_id] = key
    return key


def _encrypt(data: bytes, key: bytes, label: str) -> bytes:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    nonce = secrets.token_bytes(12)
    return MAGIC + nonce + AESGCM(key).encrypt(nonce, data, label.encode())


def _decrypt(blob: bytes, key: bytes, label: str) -> bytes:
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    if not blob.startswith(MAGIC):
        raise CloudError("Not an encrypted backup file.")
    try:
        return AESGCM(key).decrypt(blob[len(MAGIC) : len(MAGIC) + 12], blob[len(MAGIC) + 12 :], label.encode())
    except InvalidTag:
        raise CloudError("Could not decrypt: wrong passphrase, or the file was damaged.")


# ---------- upload ----------

_known_objects: set[str] = set()


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def upload_if_needed(backup: Path) -> bool:
    """Upload one local backup, unless it is already in the cloud. Returns True if it uploaded."""
    if (backup / UPLOADED_MARK).exists():
        return False
    key = _cipher_key()
    if not _known_objects:
        _known_objects.update(k.rsplit("/", 1)[-1] for k in _list_keys("objects"))

    files: dict[str, dict] = {}
    sent = 0
    for path in sorted(backup.rglob("*")):
        if not path.is_file() or path.name == UPLOADED_MARK:
            continue
        relative = str(path.relative_to(backup))
        digest = _sha256(path)
        stat = path.stat()
        files[relative] = {"sha256": digest, "size": stat.st_size, "mtime": int(stat.st_mtime)}
        if digest not in _known_objects:
            _put(_key("objects", digest), _encrypt(path.read_bytes(), key, digest))
            _known_objects.add(digest)
            sent += 1
    try:
        changes = json.loads((backup / "changes.json").read_text(encoding="utf-8"))
        manifest = json.loads((backup / "manifest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        changes, manifest = {}, {}
    snapshot = {"name": backup.name, "manifest": manifest, "changes": changes, "files": files}
    _put(_key("snapshots", backup.name + ".enc"), _encrypt(json.dumps(snapshot).encode(), key, "snapshot:" + backup.name))
    (backup / UPLOADED_MARK).write_text("")
    log.info("Cloud backup %s: %d new files uploaded, %d already there", backup.name, sent, len(files) - sent)
    prune()
    return True


def snapshots() -> list[str]:
    return sorted(k.rsplit("/", 1)[-1].removesuffix(".enc") for k in _list_keys("snapshots"))


def read_snapshot(name: str) -> dict:
    blob = _get(_key("snapshots", name + ".enc"))
    if blob is None:
        raise CloudError(f"No cloud backup called {name}.")
    return json.loads(_decrypt(blob, _cipher_key(), "snapshot:" + name))


def prune() -> list[str]:
    """Thin out cloud backups like local ones, then delete files no remaining backup uses."""
    from .backup import keep_names

    names = snapshots()
    keep = keep_names(names)
    drop = [n for n in names if n not in keep]
    if not drop:
        return []
    _delete([_key("snapshots", n + ".enc") for n in drop])
    used = set()
    for name in keep:
        used |= {item["sha256"] for item in read_snapshot(name)["files"].values()}
    unused = [k for k in _list_keys("objects") if k.rsplit("/", 1)[-1] not in used]
    _delete(unused)
    _known_objects.difference_update(k.rsplit("/", 1)[-1] for k in unused)
    log.info("Cloud backups: removed %d old backups and %d unused files", len(drop), len(unused))
    return drop


# ---------- download ----------

def download(name: str, target_dir: Path) -> Path:
    """Rebuild a backup folder from the cloud. Returns its path (ready for restore_backup.py)."""
    snapshot = read_snapshot(name)
    key = _cipher_key()
    out = target_dir / (name + ".downloading")
    out.mkdir(parents=True, exist_ok=True)
    for relative, info in snapshot["files"].items():
        path = out / relative
        if path.is_file() and path.stat().st_size == info["size"] and _sha256(path) == info["sha256"]:
            continue  # already downloaded (resuming)
        blob = _get(_key("objects", info["sha256"]))
        if blob is None:
            raise CloudError(f"{relative} is missing from the cloud backup.")
        data = _decrypt(blob, key, info["sha256"])
        if hashlib.sha256(data).hexdigest() != info["sha256"]:
            raise CloudError(f"{relative} came back damaged.")
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        os.utime(path, (info["mtime"], info["mtime"]))
    final = target_dir / name
    if final.exists():
        final = target_dir / (name + "-from-cloud")
    out.rename(final)
    (final / UPLOADED_MARK).write_text("")
    return final
