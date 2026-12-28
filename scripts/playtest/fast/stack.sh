#!/usr/bin/env bash
# Boots the fast playtest: a private local world whose clock can jump a day
# ahead (next_day.py), so personas play round after round without waiting for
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
export PLAYTEST_WORLD_FILE="${ROOT_DIR}/.local-data/fast-playtest-world" # names the world, so browsers drop the last one's storage

PERSONA_PORTS="5194 5195 5196 5197 5198 5199" # brief.py gives each persona one
LOG="${ROOT_DIR}/.local-data/fast-playtest.log"

mkdir -p "$(dirname "${DB}")"
listeners() {
  local port
  for port in "${SIM_PORT}" "${METRICS_PORT}" "${GATEWAY_PORT}" "${CLIENT_PORT}" ${PERSONA_PORTS}; do
    lsof -ti tcp:"${port}" -sTCP:LISTEN || true
  done | sort -u
}
for pid in $(listeners); do
  if [[ "$(ps -o command= -p "${pid}")" != *"${ROOT_DIR}/"* ]]; then
    echo "Port in use by something else (pid ${pid}: $(ps -o command= -p "${pid}" | cut -c1-120)); stop it first" >&2
    exit 1
  fi
  kill "${pid}" 2>/dev/null || true
done
# The simulation writes a last checkpoint as it stops, so nothing starts or gets deleted before it is gone.
for _ in $(seq 1 40); do [[ -z "$(listeners)" ]] && break; sleep 1; done
[[ -z "$(listeners)" ]] || { echo "The old playtest servers did not stop" >&2; exit 1; }
if [[ " $* " == *" --fresh "* ]]; then
  echo "Fresh world: removing ${DB}"
  rm -f "${PLAYTEST_CLOCK_FILE}" "${DB}" "${DB}-shm" "${DB}-wal"
  date +%s > "${PLAYTEST_WORLD_FILE}"
fi
exec > >(tee "${LOG}") 2>&1 # next_day.py reads the AI Houses' turns from it

cd "${ROOT_DIR}"
[[ " $* " == *" --no-build "* ]] || pnpm --filter "@border-empires/simulation..." --filter "@border-empires/realtime-gateway..." --filter "@border-empires/client^..." build

[[ -f "${PLAYTEST_CLOCK_FILE}" ]] || echo 0 > "${PLAYTEST_CLOCK_FILE}"
CLOCK_PRELOAD="--require=${ROOT_DIR}/scripts/playtest/fast/clock.cjs"

# Nothing here may mail or post anywhere, whatever the shell it starts from has set.
for name in $(env | grep -oE '^[A-Z0-9_]*(RESEND|SLACK|DISCORD|WEBHOOK|EMAIL)[A-Z0-9_]*='  | tr -d '='); do unset "${name}"; done
# Staging's own rules and limits (muster flags, integrity, map, AI count), minus what ties them to that server.
while IFS= read -r line; do export "${line?}"; done < <(
  grep -E '^[A-Z_]+=' "${ROOT_DIR}/deploy/env/staging.env" |
    grep -vE '^(NODE_ENV|NODE_OPTIONS|HOST|PORT|DEPLOY_APP_NAME|PLAY_ORIGIN|HOSTED_|HOSTING_|DISCORD)|^[A-Z_]*(ADDRESS|_PORT|_HOST|SQLITE_PATH|EMAIL|ORIGIN|URL)[A-Z_]*='
)
export GATEWAY_SQLITE_PATH="${DB}"
export SIMULATION_SQLITE_PATH="${DB}"
# Same AI decisions, made quicker: staging spaces them out for real time, and next_day.py waits for them.
export SIMULATION_AI_TICK_MS=500
export SIMULATION_AI_MIN_COMMAND_INTERVAL_MS=1000
export SIMULATION_PORT="${SIM_PORT}"
export SIMULATION_METRICS_PORT="${METRICS_PORT}"
export SIMULATION_ADDRESS="127.0.0.1:${SIM_PORT}"
export PORT="${GATEWAY_PORT}"
export VITE_GATEWAY_WS_URL="ws://127.0.0.1:${GATEWAY_PORT}/ws"

PIDS=()
trap 'kill "${PIDS[@]}" 2>/dev/null || true' EXIT INT TERM
# The built servers, as staging runs them: the AI and login workers only load from a build.
NODE_OPTIONS="${CLOCK_PRELOAD}" node "${ROOT_DIR}/apps/simulation/dist/main.js" &
SIM_PID=$!
PIDS+=("${SIM_PID}")
# The gateway needs the simulation up, and a new world takes a minute or more to generate.
until curl -s -m 2 "http://127.0.0.1:${METRICS_PORT}/metrics" >/dev/null; do
  kill -0 "${SIM_PID}" 2>/dev/null || { echo "The simulation stopped while starting"; exit 1; }
  sleep 1
done
NODE_OPTIONS="${CLOCK_PRELOAD}" node "${ROOT_DIR}/apps/realtime-gateway/dist/realtime-gateway/src/main.js" &
PIDS+=($!)
cd "${ROOT_DIR}/packages/client" && PLAYTEST_PERSONA_PORTS="${PERSONA_PORTS}" node node_modules/vite/bin/vite.js --config "${ROOT_DIR}/scripts/playtest/fast/vite.fast.config.mjs" --host 127.0.0.1 --port "${CLIENT_PORT}" --strictPort &
PIDS+=($!)

echo "Playtest stack up: client http://localhost:${CLIENT_PORT}/?devPlayerId=<pt-id>  gateway :${GATEWAY_PORT}  sim :${SIM_PORT}"
while true; do
  for pid in "${PIDS[@]}"; do
    kill -0 "${pid}" 2>/dev/null || { echo "A playtest server stopped (pid ${pid}); stopping the rest"; exit 1; }
  done
  sleep 5
done
