import hmac
import time

from fastapi import HTTPException, Request
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

from .database import ADMIN_PASSWORD, ASSISTANT_UNLOCK_MINUTES, SESSION_SECRET

COOKIE = "admin_session"
serializer = URLSafeTimedSerializer(SESSION_SECRET, salt="admin-session")
MAX_AGE = 60 * 60 * 24 * 14

ASSISTANT_COOKIE = "assistant_session"
assistant_serializer = URLSafeTimedSerializer(SESSION_SECRET, salt="assistant-session")
ASSISTANT_MAX_AGE = 60 * ASSISTANT_UNLOCK_MINUTES

# Failed password attempts per client address: after 5 in a row, wait 5 minutes.
_FAILS: dict[str, tuple[int, float]] = {}
MAX_FAILS = 5
LOCKOUT_SECONDS = 300


def issue_token() -> str:
    return serializer.dumps({"admin": True})


def require_admin(request: Request) -> None:
    token = request.cookies.get(COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Not signed in")
    try:
        serializer.loads(token, max_age=MAX_AGE)
    except (BadSignature, SignatureExpired):
        raise HTTPException(status_code=401, detail="Not signed in")


def check_password(password: str) -> bool:
    if not ADMIN_PASSWORD:
        return False
    return hmac.compare_digest(password.encode(), ADMIN_PASSWORD.encode())


def _client(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def verify_password(request: Request, password: str) -> None:
    """Check the password with a lockout after repeated failures. Raises 401 or 429."""
    key = _client(request)
    count, since = _FAILS.get(key, (0, 0.0))
    if count >= MAX_FAILS and time.time() - since < LOCKOUT_SECONDS:
        wait = int(LOCKOUT_SECONDS - (time.time() - since)) + 1
        raise HTTPException(status_code=429, detail=f"Too many wrong passwords. Try again in {wait} seconds.")
    if not check_password(password or ""):
        count = count + 1 if count < MAX_FAILS else 1
        _FAILS[key] = (count, time.time())
        raise HTTPException(status_code=401, detail="Wrong password")
    _FAILS.pop(key, None)


def issue_assistant_token() -> str:
    return assistant_serializer.dumps({"assistant": True})


def assistant_unlocked(request: Request) -> bool:
    token = request.cookies.get(ASSISTANT_COOKIE)
    if not token:
        return False
    try:
        assistant_serializer.loads(token, max_age=ASSISTANT_MAX_AGE)
    except (BadSignature, SignatureExpired):
        return False
    return True


def require_assistant(request: Request) -> None:
    if not assistant_unlocked(request):
        raise HTTPException(status_code=401, detail="The assistant is locked. Enter your password.")
