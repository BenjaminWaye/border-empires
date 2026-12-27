#!/usr/bin/env bash
# Boots the fast playtest: a private local world whose clock can jump a day
# ahead (next-day.sh), so personas play round after round without waiting for
# manpower. Own ports and own database; never points at staging. The world
# survives restarts unless --fresh is passed. See docs/playtest-fast.md.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
DB="${ROOT_DIR}/.local-data/fast-playtest.db"
SIM_PORT=50071
METRICS_PORT=50072
GATEWAY_PORT=3121
CLIENT_PORT=5193
export PLAYTEST_CLOCK_FILE="${ROOT_DIR}/.local-data/fast-playtest-clock"

mkdir -p "$(dirname "${DB}")"
if [[ " $* " == *" --fresh "* ]]; then
  echo "Fresh world: removing ${DB}"
  rm -f "${PLAYTEST_CLOCK_FILE}" "${DB}" "${DB}-shm" "${DB}-wal"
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
[[ " $* " == *" --no-build "* ]] || pnpm --filter "@border-empires/simulation..." --filter "@border-empires/realtime-gateway..." --filter "@border-empires/client^..." build

[[ -f "${PLAYTEST_CLOCK_FILE}" ]] || echo 0 > "${PLAYTEST_CLOCK_FILE}"
CLOCK_PRELOAD="--require=${ROOT_DIR}/scripts/playtest/fast/clock.cjs"

# Staging's own rules and limits (muster flags, integrity, map, AI count), minus what ties them to that server.
while IFS= read -r line; do export "${line?}"; done < <(
  grep -E '^[A-Z_]+=' "${ROOT_DIR}/deploy/env/staging.env" |
    grep -vE '^(NODE_ENV|NODE_OPTIONS|HOST|PORT|DEPLOY_APP_NAME|PLAY_ORIGIN|HOSTED_|HOSTING_|DISCORD)|^[A-Z_]*(ADDRESS|_PORT|_HOST|SQLITE_PATH|EMAIL|ORIGIN|URL)[A-Z_]*='
)
export GATEWAY_SQLITE_PATH="${DB}"
export SIMULATION_SQLITE_PATH="${DB}"
# Same AI decisions, made quicker: staging spaces them out for real time, and next-day.sh waits for them.
export SIMULATION_AI_TICK_MS=500
export SIMULATION_AI_MIN_COMMAND_INTERVAL_MS=1000
export SIMULATION_PORT="${SIM_PORT}"
export SIMULATION_METRICS_PORT="${METRICS_PORT}"
export SIMULATION_ADDRESS="127.0.0.1:${SIM_PORT}"
export PORT="${GATEWAY_PORT}"
export VITE_GATEWAY_WS_URL="ws://127.0.0.1:${GATEWAY_PORT}/ws"

# The built servers, as staging runs them: the AI and login workers only load from a build.
NODE_OPTIONS="${CLOCK_PRELOAD}" node "${ROOT_DIR}/apps/simulation/dist/main.js" &
SIM_PID=$!
# The gateway needs the simulation up, and a new world takes a minute or more to generate.
until curl -s -m 2 "http://127.0.0.1:${METRICS_PORT}/metrics" >/dev/null; do
  kill -0 "${SIM_PID}" 2>/dev/null || { echo "The simulation stopped while starting"; exit 1; }
  sleep 1
done
NODE_OPTIONS="${CLOCK_PRELOAD}" node "${ROOT_DIR}/apps/realtime-gateway/dist/realtime-gateway/src/main.js" &
GW_PID=$!
pnpm --filter @border-empires/client exec vite --config "${ROOT_DIR}/scripts/playtest/fast/vite.fast.config.mjs" --host 127.0.0.1 --port "${CLIENT_PORT}" --strictPort &
CLIENT_PID=$!

trap 'kill ${SIM_PID} ${GW_PID} ${CLIENT_PID} 2>/dev/null || true' EXIT INT TERM
echo "Playtest stack up: client http://localhost:${CLIENT_PORT}/?devPlayerId=<pt-id>  gateway :${GATEWAY_PORT}  sim :${SIM_PORT}"
wait
