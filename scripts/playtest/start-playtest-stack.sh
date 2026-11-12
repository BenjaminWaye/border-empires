#!/usr/bin/env bash
# Boots the persona-playtest world (sim + gateway + client) on its own ports so
# other agents' `rewrite:restart:*` scripts (which kill 50051/3101/5173) cannot
# take it down mid-run. Persistent: the SQLite world survives restarts unless
# --fresh is passed. See docs/playtest/README.md.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DB="${ROOT_DIR}/.local-data/playtest-personas.db"
SIM_PORT=50061
METRICS_PORT=50062
GATEWAY_PORT=3111
CLIENT_PORT=5183

mkdir -p "$(dirname "${DB}")"
if [[ "${1:-}" == "--fresh" ]]; then
  echo "Fresh world: removing ${DB}"
  rm -f "${DB}" "${DB}-shm" "${DB}-wal"
fi

for port in "${SIM_PORT}" "${METRICS_PORT}" "${GATEWAY_PORT}" "${CLIENT_PORT}"; do
  pids="$(lsof -ti tcp:"${port}" -sTCP:LISTEN || true)"
  if [[ -n "${pids}" ]]; then
    echo "Stopping old playtest listener on ${port}: ${pids}"
    kill ${pids} 2>/dev/null || true
  fi
done
sleep 1

cd "${ROOT_DIR}"
pnpm --filter "@border-empires/simulation^..." --filter "@border-empires/realtime-gateway^..." --filter "@border-empires/client^..." build

export GATEWAY_SQLITE_PATH="${DB}"
export GATEWAY_DB_APPLY_SCHEMA=1
export SIMULATION_SQLITE_PATH="${DB}"
export SIMULATION_DB_APPLY_SCHEMA=1
export SIMULATION_SEED_PROFILE=season-20ai
export SIMULATION_REQUIRE_DURABLE_STARTUP_STATE=0
export SIMULATION_ENABLE_AI_AUTOPILOT=1
export SIMULATION_AI_TICK_MS=250
export SIMULATION_ENABLE_SYSTEM_AUTOPILOT=1
export SIMULATION_SYSTEM_PLAYER_IDS=barbarian-1
export SIMULATION_SYSTEM_TICK_MS=100
export SIMULATION_PORT="${SIM_PORT}"
export SIMULATION_METRICS_PORT="${METRICS_PORT}"
export SIMULATION_ADDRESS="127.0.0.1:${SIM_PORT}"
export PORT="${GATEWAY_PORT}"
export VITE_GATEWAY_WS_URL="ws://127.0.0.1:${GATEWAY_PORT}/ws"

# Plain `tsx` (not `tsx watch`) for sim/gateway: a 3-day run must not restart on
# unrelated file writes in this worktree (diaries land under docs/playtest/).
pnpm --filter @border-empires/simulation exec tsx src/main.ts &
SIM_PID=$!
sleep 8
pnpm --filter @border-empires/realtime-gateway exec tsx src/main.ts &
GW_PID=$!
pnpm --filter @border-empires/client exec vite --host 127.0.0.1 --port "${CLIENT_PORT}" --strictPort &
CLIENT_PID=$!

trap 'kill ${SIM_PID} ${GW_PID} ${CLIENT_PID} 2>/dev/null || true' EXIT INT TERM
echo "Playtest stack up: client http://localhost:${CLIENT_PORT}/?devPlayerId=<pt-id>  gateway :${GATEWAY_PORT}  sim :${SIM_PORT}"
wait
