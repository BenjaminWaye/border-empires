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
# To run another world beside this one, from another worktree, shift every port:
#   REGIMENTS_TEST_PORT_OFFSET=100 pnpm dev:regiments-test
#   then open http://localhost:5273/?devPlayerId=player-1
# To fight an AI House next door instead of player-2 (planned by the worker, as
# on staging; the in-process planner never trains regiments):
#   REGIMENTS_TEST_AI_RIVAL=1 pnpm dev:regiments-test
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

OFFSET="${REGIMENTS_TEST_PORT_OFFSET:-0}"
# Each world has its own save: this script deletes the save it starts on, so a second world would wipe the first.
WORLD_SUFFIX=""
[ "${OFFSET}" = "0" ] || WORLD_SUFFIX="-${OFFSET}"
SQLITE_PATH="${SQLITE_PATH:-${ROOT_DIR}/.local-data/border-empires-regiments-test${WORLD_SUFFIX}.db}"
CLIENT_PORT=$((5173 + OFFSET))
GATEWAY_PORT=$((3101 + OFFSET))
SIM_PORT=$((50051 + OFFSET))
METRICS_PORT=$((50052 + OFFSET))

for port in "${CLIENT_PORT}" "${GATEWAY_PORT}" "${SIM_PORT}" "${METRICS_PORT}"; do
  if lsof -ti tcp:"${port}" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Port ${port} is in use; stop whatever is on it first." >&2
    exit 1
  fi
done

mkdir -p "$(dirname "${SQLITE_PATH}")"
rm -f "${SQLITE_PATH}" "${SQLITE_PATH}-shm" "${SQLITE_PATH}-wal"
cd "${ROOT_DIR}"
echo "Booting the regiments test world against ${SQLITE_PATH}"
export REGIMENTS_ENABLED=true
export GATEWAY_SQLITE_PATH="${SQLITE_PATH}"
export GATEWAY_DB_APPLY_SCHEMA=1
export SIMULATION_SQLITE_PATH="${SQLITE_PATH}"
export SIMULATION_DB_APPLY_SCHEMA=1
export SIMULATION_SEED_PROFILE=regiments-test
export SIMULATION_REQUIRE_DURABLE_STARTUP_STATE=0
export SIMULATION_ENABLE_AI_AUTOPILOT=1
export SIMULATION_AI_PLAYER_COUNT=4
export SIMULATION_AI_TICK_MS=250
export SIMULATION_ENABLE_SYSTEM_AUTOPILOT=1
export SIMULATION_SYSTEM_PLAYER_IDS=barbarian-1
export SIMULATION_SYSTEM_TICK_MS=100

if [ "${REGIMENTS_TEST_AI_RIVAL:-0}" = "1" ]; then
  export REGIMENTS_TEST_AI_RIVAL
  export SIMULATION_AI_WORKER=1
fi
# The worker threads don't load under tsx, so an AI rival's world runs the simulation compiled.
start_simulation() {
  if [ "${REGIMENTS_TEST_AI_RIVAL:-0}" = "1" ]; then
    pnpm --filter @border-empires/simulation build && cd "${ROOT_DIR}/apps/simulation" && exec node dist/main.js
  else
    exec pnpm --filter @border-empires/simulation dev
  fi
}

if [ "${OFFSET}" = "0" ] && [ "${REGIMENTS_TEST_AI_RIVAL:-0}" != "1" ]; then
  exec pnpm dev
fi

export SIMULATION_PORT="${SIM_PORT}"
export SIMULATION_METRICS_PORT="${METRICS_PORT}"
export SIMULATION_ADDRESS="127.0.0.1:${SIM_PORT}"
export PORT="${GATEWAY_PORT}"
export VITE_GATEWAY_WS_URL="ws://127.0.0.1:${GATEWAY_PORT}/ws"
export VITE_RALLY_API_ORIGIN="http://127.0.0.1:${GATEWAY_PORT}"
pnpm --filter "@border-empires/simulation^..." --filter "@border-empires/realtime-gateway^..." --filter "@border-empires/client^..." build
# The client's dev script fixes port 5173, so vite is started here with its own.
pnpm --filter @border-empires/client exec vite --host 0.0.0.0 --port "${CLIENT_PORT}" --strictPort &
VITE_PID=$!
trap 'kill "${VITE_PID}" 2>/dev/null || true' EXIT
start_simulation &
SIM_PID=$!
trap 'kill "${VITE_PID}" "${SIM_PID}" 2>/dev/null || true' EXIT
# The gateway exits for good when the simulation isn't listening yet, which it takes a while to do on a busy machine.
until lsof -ti tcp:"${SIM_PORT}" -sTCP:LISTEN >/dev/null 2>&1; do
  kill -0 "${SIM_PID}" 2>/dev/null || exit 1
  sleep 1
done
pnpm --filter @border-empires/realtime-gateway dev
