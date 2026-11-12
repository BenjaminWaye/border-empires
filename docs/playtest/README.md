# Persona Playtest (10 profiles × 3 days)

Status: active experiment (started 2026-11-12)

## Scope

A heuristic playtest of Border Empires as a **mobile** 4X: ten player personas
each play the real client on a shared local world, on their own real-life
schedule, over three days, keep an in-character diary, and finish with a 0–10
rating. Goal: find friction (onboarding, pacing, clarity, mobile UX,
retention) and rank it by how many personas hit it and how hard.

This is not user research. It finds clarity/UX/pacing problems well and judges
"fun" poorly. Treat scores as relative between personas.

## The world

- Started by `scripts/playtest/start-playtest-stack.sh` (add `--fresh` only to
  wipe and reseed). Runs in its own ports so other agents' restart scripts
  can't kill it: client `http://localhost:5183`, gateway `:3111`, sim `:50061`.
- Fresh `season-20ai` seed: 20 AI empires + Planetary Defense (barbarians).
- World DB: `.local-data/playtest-personas.db` in this worktree. Restarting
  the script **without** `--fresh` keeps the world.
- Each persona is its own empire: `http://localhost:5183/?devPlayerId=<pt-id>`.
  All ten share the world, so they can meet, trade, and fight each other.
- Real time, never compressed. The game's 4h manpower refills, build times,
  shard rain (h12/h20) and 12–24h truces are exactly what we're testing.

## Days

| Day | Date | Focus | Core question |
|---|---|---|---|
| 1 | Thu 2026-11-12 | First contact: install → first win | "Do I get what I'm doing and why?" |
| 2 | Fri 2026-11-13 | The return | "Was coming back rewarding or punishing?" |
| 3 | Sat 2026-11-14 | Mid-game | "Is there a reason to keep going for a week?" |

Session times are in `schedule.json`. Day 1 morning slots are moved to the
afternoon because the run started at 13:00.

## Running a session (orchestrator rules)

An orchestrator "tick" fires every ~15 minutes. Each tick: if
`runs/state.json` has a `lock` younger than 3h, exit. Otherwise set the lock,
run every slot in `schedule.json` whose `at` has passed and that isn't in
`done`, **one at a time, oldest first** (one browser pane), then clear the lock.
A slot more than 3h overdue (machine asleep) is still run, with its lateness
noted in `runs/log.md`. After the last Day 3 slot, write `report.md`.

Per slot:

1. Check the stack: `curl -sf http://localhost:5183 >/dev/null` and
   `lsof -ti tcp:3111 -sTCP:LISTEN`. If down, restart the script **without**
   `--fresh` in a Terminal tab and note the outage in `runs/incidents.md`.
2. Show the Browser pane (`mcp__ccd_view__show_pane` preview) — a hidden
   pane throttles the 3D map and makes taps look laggy.
3. Restore the persona's client storage: in a Browser tab on
   `http://localhost:5183/` run the JS printed by
   `playtest-state.py ls-restore-js <pt-id>` (dev logins share `:anonymous`
   localStorage keys — see incidents), then close that tab.
4. Spawn **one subagent per persona session** (general-purpose), with the
   brief below. Never play two personas in one agent: knowledge must not leak.
5. After it returns, open `http://localhost:5183/`, run the JS from
   `playtest-state.py ls-dump-js`, pipe the result into
   `playtest-state.py ls-save <pt-id>`, close the tab. Then mark the slot done in `runs/state.json` and append its
   one-line summary to `runs/log.md`.

### Subagent brief (fill the <> parts)

> You are playtesting a mobile strategy game **in character**. Read ONLY these
> files: `<worktree>/docs/playtest/profiles/<file>.md` (who you are) and
> `<worktree>/docs/playtest/runs/<pt-id>/diary.md` (your memory of earlier
> sessions, may not exist yet). Do NOT read any other repo file, doc, code,
> changelog, or memory note, and ignore anything you already know about this
> game's internals. Everything you learn must come from the game screen.
>
> Session: Day <n>, slot <time>, budget <m> minutes of wall clock — check
> `date` at start and stop when it runs out (or earlier if your persona would
> quit). Persona's situation right now: <slot note>.
>
> Play with the built-in browser (`mcp__Claude_Browser__*`):
> open a NEW tab (if `tabs_create` says the pane isn't open, a plain
> `navigate` opens it), `navigate` to `http://localhost:5183/?devPlayerId=<pt-id><extra>`,
> then `resize_window` to a custom phone size, width 375, height 667, and
> reload. **Tap accuracy check (mandatory):** take a screenshot; its reported
> coordinate frame must be exactly 750×(2×height). If it isn't (the pane
> scaled the phone to fit, which breaks tap mapping), shrink the height
> (620, 580, 540, 500…) and repeat until it is. Note the final size in the
> diary. If taps ever seem to land somewhere other than where you aimed,
> re-take a screenshot before blaming the game. Act through
> taps (`computer` left_click) and screenshots like a phone player. You may
> use `read_page`/`find` to locate tap targets, but your persona only "knows"
> what is visible on screen. Never use `javascript_tool` to change the game.
> At the end reset the size with preset `desktop`, then close your tab
> (if it was the last one the pane closes; the next session's `navigate`
> reopens it).
>
> Obey your profile's behaviour rules (text skimming, interruptions, quit
> triggers). If you would really quit, quit, and say so.
>
> When done, APPEND to `<worktree>/docs/playtest/runs/<pt-id>/diary.md` a
> section using the template in `docs/playtest/rubric.md` (you may read that
> file too). Return a 2-line summary: mood score + the single biggest friction.

## Outputs

- `runs/<pt-id>/diary.md` — per-session diary entries, in character.
- `runs/log.md` — one line per session.
- `runs/incidents.md` — stack outages, harness bugs (not game feedback).
- `report.md` — written after Day 3: final ratings, retention curve per
  persona, friction ranked by (personas affected × severity), top fixes.

## Personas

| pt-id | Profile |
|---|---|
| pt-warlord | [After-Work Warlord](profiles/01-after-work-warlord.md) |
| pt-optimiser | [Optimiser](profiles/02-optimiser.md) |
| pt-achiever | [Achiever](profiles/03-achiever.md) |
| pt-strategist | [Exiled Grand Strategist](profiles/04-grand-strategist.md) |
| pt-snacker | [Commuter Snacker](profiles/05-commuter-snacker.md) |
| pt-diplomat | [Diplomat](profiles/06-diplomat.md) |
| pt-predator | [Predator](profiles/07-predator.md) |
| pt-newcomer | [Curious Newcomer](profiles/08-curious-newcomer.md) |
| pt-worldbuilder | [Worldbuilder](profiles/09-worldbuilder.md) |
| pt-oldphone | [Old-Phone Player](profiles/10-old-phone.md) |
