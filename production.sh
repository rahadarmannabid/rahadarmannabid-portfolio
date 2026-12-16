#!/usr/bin/env bash
# Publishes the site as a new version: the image to Docker Hub and the code to GitHub, with the same tag.
# The number goes up by one every time: v1, v2, v3…
#
#   ./production.sh                     publish
#   ./production.sh "What I changed"    publish, with this commit message
#
# Both places are public. The image holds the code and the content visitors see, never .env, messages,
# visitor questions or the assistant's chats.

set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

IMAGE="rahadarmannabid/rahadarmannabid-portfolio"
PLATFORMS="linux/amd64" # Koyeb (and most VPS) are amd64; skip arm64 to cut build/push time
BUILDER="portfolio-builder"
TEST_NAME="portfolio-release-test"

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
fail() { printf '\n\033[31mStopped: %s\033[0m\n' "$*" >&2; exit 1; }

# ---- 1. Checks ----
LOCK=".git/release.lock" # two releases at once would fight over the number and the upload
if ! mkdir "$LOCK" 2>/dev/null; then
  if kill -0 "$(cat "$LOCK/pid" 2>/dev/null || echo 0)" 2>/dev/null && [ -s "$LOCK/pid" ]; then fail "Another release is already running."; fi
fi
echo $$ > "$LOCK/pid"
trap 'rm -rf "$LOCK"' EXIT
docker info >/dev/null 2>&1 || fail "Docker is not running. Open Docker Desktop and try again."
[ -x backend/.venv/bin/python ] || fail "Run ./start.sh once first, to set up the backend."
BRANCH="$(git symbolic-ref --short HEAD)" || fail "Not on a git branch."
git fetch --quiet --tags origin || fail "Could not reach GitHub."
if git rev-parse --verify --quiet "origin/$BRANCH" >/dev/null; then
  git merge-base --is-ancestor "origin/$BRANCH" HEAD || fail "GitHub has commits you don't have. Run: git pull"
fi

# ---- 2. Next number: one more than the highest on GitHub or Docker Hub ----
HUB_TAGS="$(curl -fsS "https://hub.docker.com/v2/repositories/$IMAGE/tags?page_size=100")" || fail "Could not read the tags on Docker Hub."
LAST="$( { git tag --list 'v*'; printf '%s' "$HUB_TAGS" | grep -oE '"name": ?"v[0-9]+"' | grep -oE 'v[0-9]+' || true; } \
  | sed -nE 's/^v([0-9]+)$/\1/p' | sort -n | tail -1)"
TAG="v$(( ${LAST:-0} + 1 ))"
say "Publishing $TAG"

# ---- 3. Commit, after checking that no secret from .env is in the files ----
git add -A
python3 - <<'PY' || { git reset --quiet; fail "Take the secret out of the files above first. Nothing was published."; }
import pathlib, re, subprocess, sys
samples = {"changeme", "replace-with-a-long-random-string", "dev-session-secret-change-me"}
env = pathlib.Path(".env")
bad = False
tracked = subprocess.run(["git", "ls-files"], capture_output=True, text=True).stdout.splitlines()
for name in tracked:
    if pathlib.PurePath(name).name == ".env":
        print(f"{name} would be published"); bad = True
for line in env.read_text().splitlines() if env.exists() else []:
    found = re.match(r"\s*(\w*(?:KEY|SECRET|PASS|TOKEN)\w*)\s*=\s*(.+)", line)
    value = found[2].strip().strip("\"'") if found else ""
    if len(value) < 6 or value in samples:
        continue
    # the value goes in through stdin, so it never shows up in the process list
    hits = subprocess.run(["git", "grep", "--cached", "-lF", "-f", "-"], input=value, capture_output=True, text=True).stdout.split("\n")
    for name in filter(None, hits):
        print(f"{name} contains the value of {found[1]}"); bad = True
sys.exit(bad)
PY
if git diff --cached --quiet; then
  echo "No code changes to commit."
else
  git commit --quiet -m "${1:-Release $TAG}"
  echo "Committed: ${1:-Release $TAG}"
fi

# ---- 4. Build, and try the image before anyone else gets it ----
(cd backend && .venv/bin/python -m app.sync) || fail "Could not sync with the hosted site first, so its latest edits would be missing. Fix that, or empty SYNC_URL in .env."
(cd backend && .venv/bin/python -m app.published)
docker buildx inspect "$BUILDER" >/dev/null 2>&1 || docker buildx create --name "$BUILDER" --driver docker-container >/dev/null
say "Building and testing the image"
docker buildx build --builder "$BUILDER" --load -t "$IMAGE:$TAG" .
trap 'docker rm -f "$TEST_NAME" >/dev/null 2>&1 || true; rm -rf "$LOCK"' EXIT
docker rm -f "$TEST_NAME" >/dev/null 2>&1 || true
docker run -d --name "$TEST_NAME" -p 127.0.0.1::8000 -e ADMIN_PASSWORD=release-test -e SESSION_SECRET=release-test "$IMAGE:$TAG" >/dev/null
ADDRESS="http://$(docker port "$TEST_NAME" 8000 | head -1)"
OK=""
for _ in $(seq 1 30); do
  if curl -fs "$ADDRESS/api/site" >/dev/null 2>&1 && curl -fs "$ADDRESS/" 2>/dev/null | grep -q 'id="root"'; then OK=1; break; fi
  sleep 1
done
[ -n "$OK" ] || { docker logs --tail 30 "$TEST_NAME"; fail "The image does not work. Nothing was pushed."; }
docker rm -f "$TEST_NAME" >/dev/null
echo "The image works."

# ---- 5. Push both ----
say "Pushing to Docker Hub"
PUSHED=""
for TRY in 1 2 3 4; do # a slow connection can drop; what was already uploaded is not sent again
  if docker buildx build --builder "$BUILDER" --platform "$PLATFORMS" -t "$IMAGE:$TAG" -t "$IMAGE:latest" --push .; then PUSHED=1; break; fi
  echo "The upload failed (try $TRY of 4)."; sleep 5
done
[ -n "$PUSHED" ] || fail "Could not push to Docker Hub. If it says access denied, run: docker login. Then run this again."

say "Pushing to GitHub"
git tag -a "$TAG" -m "Release $TAG"
git push --atomic origin "$BRANCH" "$TAG" || fail "Docker Hub has $TAG, but GitHub does not. Try again with: git push --atomic origin $BRANCH $TAG"

say "Published $TAG"
echo "Docker Hub: https://hub.docker.com/r/$IMAGE/tags"
echo "GitHub:     $(git remote get-url origin | sed 's/\.git$//')/tree/$TAG"
