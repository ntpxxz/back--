#!/usr/bin/env bash
# ============================================================
#  Backup Monitor v1.0.0 — deploy on a new Linux server
#  Usage: ./deploy.sh
# ============================================================
set -euo pipefail
cd "$(dirname "$0")"

IMAGE_TAR="images/backuptrack-1.0.0.tar.gz"

# ── 1. .env ─────────────────────────────────────────────────
if [ ! -f .env ]; then
  cp .env.example .env
  echo "[!] Created .env from .env.example — edit DB_PASSWORD / JWT_SECRET / DB_HOST, then re-run."
  exit 1
fi
set -a; source <(sed 's/\r$//' .env); set +a
: "${DB_MODE:=external}" "${DB_NETWORK:=db-net}" "${DB_NAME:=backup_monitor}" "${DB_USER:=rootpg}"
if grep -q "CHANGE_ME" .env; then
  echo "[!] .env still contains CHANGE_ME values — set DB_PASSWORD and JWT_SECRET first."; exit 1
fi

# ── 2. Load images ──────────────────────────────────────────
echo "[1/4] Loading images..."
if command -v sha256sum >/dev/null && [ -f "$IMAGE_TAR.sha256" ]; then
  (cd images && sha256sum -c "$(basename "$IMAGE_TAR").sha256")
fi
docker load -i "$IMAGE_TAR"

# ── 3. Network ──────────────────────────────────────────────
echo "[2/4] Network: $DB_NETWORK"
docker network inspect "$DB_NETWORK" >/dev/null 2>&1 || docker network create "$DB_NETWORK"

# ── 4. Database ─────────────────────────────────────────────
echo "[3/4] Database mode: $DB_MODE"
if [ "$DB_MODE" = "bundled" ]; then
  # schema is applied automatically from ./sql on first start
  docker compose --profile db up -d
else
  # DB_HOST may be a container name, host.docker.internal, or an IP/hostname
  if docker ps --format '{{.Names}}' | grep -qx "$DB_HOST"; then
    echo "    $DB_HOST is a running container"
    if ! docker inspect -f '{{json .NetworkSettings.Networks}}' "$DB_HOST" | grep -q "\"$DB_NETWORK\""; then
      echo "    connecting $DB_HOST to $DB_NETWORK"
      docker network connect "$DB_NETWORK" "$DB_HOST"
    fi
  else
    echo "    $DB_HOST is not a container - connecting over TCP $DB_HOST:${DB_PORT:-5432}"
  fi
  docker run --rm --network "$DB_NETWORK" --add-host host.docker.internal:host-gateway \
    -v "$PWD:/pkg:ro" \
    -e DB_HOST="$DB_HOST" -e DB_PORT="${DB_PORT:-5432}" -e DB_NAME="$DB_NAME" \
    -e DB_USER="$DB_USER" -e DB_PASSWORD="$DB_PASSWORD" \
    backuptrack-api:1.0.0 node /pkg/tools/db-init.js \
    || { echo "[x] Database init failed — check DB_HOST / DB_PORT / DB_USER / DB_PASSWORD in .env"; exit 1; }
  docker compose up -d
fi

# ── 5. Verify ───────────────────────────────────────────────
echo "[4/4] Waiting for API..."
for i in $(seq 1 30); do
  if curl -fsS http://localhost:3114/api/health >/dev/null 2>&1; then
    echo ""
    echo "=== Deploy complete ==="
    echo "  Frontend : http://<server-ip>:${UI_PORT:-3113}"
    echo "  API      : http://<server-ip>:3114/api/health"
    echo "  Logs     : docker compose logs -f"
    exit 0
  fi
  sleep 2
done
echo "[!] API not healthy yet — check: docker compose logs api"; exit 1
