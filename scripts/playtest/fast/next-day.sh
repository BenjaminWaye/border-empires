#!/usr/bin/env bash
# Ends a round of the local fast playtest: once every persona has played, moves
# the private world one day ahead, so everyone's manpower is full again. It goes
# in six steps of one refill window (4 h), with a pause after each so the AI
# Houses take their turn per refill, exactly as often as in a real day. A jump
# while an AI House is mid-turn would run out its turn clock, so each jump waits
# until all of them have ended their turn.
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
CLOCK="${PLAYTEST_CLOCK_FILE:-${ROOT_DIR}/.local-data/fast-playtest-clock}"
MAX_WAIT_S="${PLAYTEST_AI_TURN_S:-900}" # a step moves on sooner once every AI House has ended its turn
AI_HOUSES=20
turns_ended() { curl -sf -m 10 "http://127.0.0.1:50072/metrics" | awk '/^sim_ai_tick_throttled_total\{reason="turn_ended"\}/ {print int($2)}'; }
STEPS="${1:-6}"
[[ -f "${CLOCK}" ]] || { echo "No fast playtest world here (${CLOCK})" >&2; exit 1; }
wait_for_turns() { # <turns ended before>
  local before="$1" started="${SECONDS}" ended=0
  while ((SECONDS - started < MAX_WAIT_S)); do
    ended=$(($(turns_ended || echo "${before}") - before))
    ((ended >= AI_HOUSES)) && break
    sleep 3
  done
  echo "  ${ended} AI turns ended (want ${AI_HOUSES}) after $((SECONDS - started)) s"
}
wait_for_turns 0 # the turn they opened the world with
for ((step = 1; step <= STEPS; step++)); do
  curl -sf "http://127.0.0.1:3121/health" > /dev/null || { echo "The playtest gateway is down; stopped before step ${step}" >&2; exit 1; }
  before="$(turns_ended)"
  echo $(($(cat "${CLOCK}") + 4 * 60 * 60 * 1000)) > "${CLOCK}.next"
  mv "${CLOCK}.next" "${CLOCK}"
  echo "Step ${step}/${STEPS}: world is $(($(cat "${CLOCK}") / 3600000)) h ahead"
  wait_for_turns "${before}"
done
