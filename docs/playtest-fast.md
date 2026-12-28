# Fast playtest

Status: Active tooling guide.

The staging playtest needs real days, because manpower refills over 24 hours. This one runs in a private
local world whose clock jumps a day once every persona has played. The game's rules are unchanged: only the
waiting is skipped. It never touches staging.

## Run a round

1. `scripts/playtest/fast/stack.sh --fresh` starts a new world (leave out `--fresh` to continue the last one,
   add `--no-build` to skip the build). Client `http://localhost:5193`, gateway 3121, simulation 50071,
   metrics 50072. Data, clock and log are `.local-data/fast-playtest*`. It stops its own old servers first, and
   refuses to start if something else uses its ports.
2. `scripts/playtest/fast/brief.py <run> <day> <persona> [--final]` prints a persona's prompt. Give each to its
   own subagent. Each persona has its own port (5194 to 5199), so its browser storage is its own and several can
   play at once. Sound is off. A `--fresh` world empties that storage on the first load.
3. `scripts/playtest/fast/next_day.py` moves the world to the next day. If it stops early it says how to finish. After 8 minutes it goes on without one or two AI Houses still at war, and names them: they lose the rest of that turn.
4. `scripts/playtest/fast/world.py` shows how the Houses stand and what the AI Houses ordered.

Diaries land in `docs/playtest/fast/<run>/pt-<persona>/diary.md`. Profiles and the rubric are the staging
playtest's, unchanged. Compare scores between fast runs; against a staging run they are only a hint.

## How the clock works

`clock.cjs` is preloaded into the servers and adds the offset in the clock file to `Date`. The browser client
gets the same offset. When the offset grows, timers of a minute or longer are re-armed so they fire when due.
Time never goes back.

A day is 22 hours, in steps of one refill window (4 hours, the last one 2). The sessions and the AI turns take
up the rest: a player away for more than 24 hours stops earning coin, so keep a day's real time under two hours.
Each jump waits until every AI House has ended its turn, read from the server log. A jump during a turn would
run out its two hour limit and cost that House its refill.

## What it can't show

- Repeating work keeps its real pace: Planetary Defense camps and AI diplomacy get minutes, not a day.
- Work that follows other work moves one link per step: ten one hour builds in one slot finish about six in a day.
- AI Houses order faster than on staging (every second at most, not every five), with the same decisions.
- Being attacked while asleep happens in minutes, not over a night.
- Alert emails aren't sent.
- Each persona plays once a day, though some profiles describe several visits.
- A persona's "I'd come back tomorrow" is a judgement, not a real return. Confirm a good score on staging.
