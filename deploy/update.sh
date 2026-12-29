#!/bin/sh
# Brings the site up to date with your repository. If the new version does not start, the one before comes back.
# Run it by hand after a change, or let cron do it: see docs/online-site.md
set -eu
cd "$(dirname "$0")"
mkdir -p state
# One at a time: a build can take longer than the wait between two runs.
if [ "${LOCKED:-}" != yes ] && command -v flock >/dev/null; then
  LOCKED=yes exec flock -n state/lock sh "$0"
fi

git pull --ff-only --quiet
VERSION=$(git rev-parse --short=12 HEAD)
export VERSION
[ "$(cat state/version 2>/dev/null || true)" != "$VERSION" ] || exit 0
echo "$VERSION" > state/version # a version that fails is not tried again: the next change is

before=$(docker image inspect --format '{{.Id}}' family-archive 2>/dev/null || true)
ok=true
docker compose build archive && docker compose up -d --wait --no-deps archive || ok=false
if [ "$ok" = false ] && [ -n "$before" ]; then
  docker image tag "$before" family-archive
  docker compose up -d --wait --no-deps --no-build archive || true
fi
printf '{"archive":{"version":"%s","at":"%s","ok":%s}}\n' "$VERSION" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$ok" > state/update.new
mv state/update.new state/update.json
if [ "$ok" = true ]; then echo "Updated to $VERSION."; else echo "Version $VERSION did not start. The site runs the one before." >&2; exit 1; fi
