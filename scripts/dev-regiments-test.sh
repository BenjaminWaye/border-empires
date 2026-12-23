#!/usr/bin/env bash
# Local regiments test world (docs/standing-regiments-plan.md §0): the season-20ai
# world with player-1 already holding a City, an active AFC, a muster flag and
# manpower (apps/simulation/src/seed-state/regiments-test-kit.ts), and
# regiments switched on, with 4 AI Houses (the season's 20 lagged the local
# server; seed-state.ts builds the map with REGIMENTS_TEST_AI_PLAYERS, and
# SIMULATION_AI_PLAYER_COUNT keeps the roster from respawning the rest).
# Starts fresh every time: the world is kept in its own SQLite file, never
# the normal local one. Open
#   http://localhost:5173/?devPlayerId=player-1
# Stops nothing: free ports 5173, 3101 and 50051 first.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SQLITE_PATH="${SQLITE_PATH:-${ROOT_DIR}/.local-data/border-empires-regiments-test.db}"

for port in 5173 3101 50051; do
  if lsof -ti tcp:"${port}" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Port ${port} is in use; stop whatever is on it first." >&2
    exit 1
  fi
done

mkdir -p "$(dirname "${SQLITE_PATH}")"
rm -f "${SQLITE_PATH}" "${SQLITE_PATH}-shm" "${SQLITE_PATH}-wal"
cd "${ROOT_DIR}"
echo "Booting the regiments test world against ${SQLITE_PATH}"
REGIMENTS_ENABLED=true \
GATEWAY_SQLITE_PATH="${SQLITE_PATH}" \
GATEWAY_DB_APPLY_SCHEMA=1 \
SIMULATION_SQLITE_PATH="${SQLITE_PATH}" \
SIMULATION_DB_APPLY_SCHEMA=1 \
SIMULATION_SEED_PROFILE=regiments-test \
SIMULATION_REQUIRE_DURABLE_STARTUP_STATE=0 \
SIMULATION_ENABLE_AI_AUTOPILOT=1 \
SIMULATION_AI_PLAYER_COUNT=4 \
SIMULATION_AI_TICK_MS=250 \
SIMULATION_ENABLE_SYSTEM_AUTOPILOT=1 \
SIMULATION_SYSTEM_PLAYER_IDS=barbarian-1 \
SIMULATION_SYSTEM_TICK_MS=100 \
pnpm dev
