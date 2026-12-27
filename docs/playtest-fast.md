# Fast playtest

The staging playtest needs real days, because manpower refills over 24 hours. This one runs in a private
local world whose clock jumps a day once every persona has played. The game's rules are unchanged: only the
waiting is skipped. It never touches staging.

## Run a round

1. `scripts/playtest/fast/stack.sh --fresh` starts a new world (leave out `--fresh` to continue the last one,
   add `--no-build` to skip the build). Client `http://localhost:5193`, gateway 3121, simulation 50071,
   metrics 50072. Data is in `.local-data/fast-playtest.db`, the clock in `.local-data/fast-playtest-clock`.
2. Each persona plays its session, one subagent per persona. For each:
   - `brief.py restore-js <run> <persona>`: run the output in the lane's tab, so the persona gets its own guide
     and tips state back.
   - `brief.py brief <run> <day> <persona> <lane> [--final]`: the subagent's prompt.
   - `brief.py save-js`: run it in the tab afterwards, and pipe the result to `brief.py save <run> <persona>`.
   - Lanes `a` (`localhost`) and `b` (`127.0.0.1`) have separate browser storage, so two can play at once.
3. `scripts/playtest/fast/next-day.sh` moves the world one day ahead.
4. `scripts/playtest/fast/world.py` shows how the Houses stand and what the AI Houses ordered.

Diaries land in `docs/playtest/fast/<run>/pt-<persona>/diary.md`. Profiles and the rubric are the staging
playtest's, unchanged, so scores can be compared.

## How the clock works

`clock.cjs` is preloaded into the servers and adds the offset in the clock file to `Date`. The browser client
gets the same offset. When the offset grows, timers of a minute or longer are re-armed so they fire when due.
Time never goes back.

A day is six steps of 4 hours, one per manpower refill. After each step the script waits until all 20 AI Houses
have ended their turn (`sim_ai_tick_throttled_total{reason="turn_ended"}`), so they play as often as in a real
day. A jump during a turn would run out its two hour limit and cost that House its refill.

## What it can't show

- Being attacked while asleep happens in minutes, not over a night.
- Alert emails aren't sent.
- Personas meet at the same hour of the game's day.
- A persona's "I'd come back tomorrow" is a judgement, not a real return. Confirm a good score on staging.
