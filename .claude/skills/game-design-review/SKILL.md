---
name: game-design-review
description: Grounded game design review of Border Empires' first session (or another stretch of play) from playtest diaries. Every finding is checked against the code before it is proposed, and no proposal takes things for the player to do out of the session. Use when asked for a "game design review", "design expert", "why are scores low", or "why aren't players enjoying it". Invoke as /game-design-review [playtest round dir, e.g. docs/playtest/first15/r5].
---

# game-design-review

The owner rejected a generic review (2026-11-30) because it did not understand the game. It proposed moving Manifest to session 2, which would gut town improvement, the main thing to do in session one. It also suggested a coin grant that buys nothing without Manifest, hiding penalties, and a "fast camp fight", which already exists. This skill exists so that never happens again.

## Facts the owner has stated (do not contradict them)

- **Manifest is town improvement.** It is the core activity of session one. Never propose deferring, hiding or trimming it.
- **Manpower is the power.** Manpower, not coin, decides how much a player can do. Coin only matters through Manifest research and builds, so a coin grant without a Manifest step to spend it on does nothing.
- **Never hide or delay penalties.** A soft intro followed by a sudden penalty is worse than an early, explained one. Teach a penalty at the moment it bites; don't postpone it.
- **The first camp fight already works the way it should.** Check what exists before proposing anything near it.
- **Owner decisions in `docs/gdd.md` and `docs/core-loop.md` §1 are settled.** Design inside them. Don't list "tensions with owner decisions" and don't recommend overriding them.
- **Finding rivals is part of exploring.** Don't propose leading players to a House.

## Method

1. **Build a session-one ledger from the code first, not the docs.** For each minute bucket (0–2, 2–5, 5–10, 10–15), record:
   - what the player can do;
   - what each action costs (manpower, coin, drone charges, time);
   - what limits it, with file:line.

   Read `docs/game-mechanics.md`, then confirm each number in `packages/shared/src` and `apps/simulation/src`. Where a doc and the code disagree, the code wins; note the stale doc.
2. **Map the diaries onto the ledger.** For each persona, find the minute their engagement dropped, the exact screen or number on screen, and a short quote. Group drop points by minute and cause. Ignore asks that are outside scope or that owner decisions already settled.
3. **Find what's missing or broken in the ledger at each drop point.** Typical causes:
   - nothing worth spending manpower on;
   - a timer wall;
   - an unclear next step;
   - a reward that doesn't feel like one;
   - a bug.

   Be concrete: "At 6:40 the drone is at 0/8 and the next reachable town is 9 tiles away, so the only action left is X."
4. **Propose changes, and verify each one before writing it down.** Spawn one read-only subagent per proposal, or one for all of them. It must answer, with file:line:
   - Does this already exist?
   - What does it remove from session one? Proposals that leave the player less to do are rejected.
   - Which constraint does it relieve? Proposals that don't touch manpower usefulness, things to do, or clarity are rejected.
   - What exactly changes: which constant, which value, which guide step, which screen?

   Drop every proposal whose premise the code contradicts.
   The "already exists?" check covers every screen the player already sees, not just the code path: the Next/Ahead panel, the guide card, tooltips, price lines and notices. In 2026-11-30 the review proposed telling coin-short players to build Manufactories, but the Next panel already does that.
5. **Give each surviving proposal an observable check.** Name the diary signal or sim counter that would show it worked in the next round, for example "predator diaries name a fight result before 12:00".

## Output (`docs/playtest/<loop>/design-review-<date>.md`)

- **Session-one ledger:** a table of minute bucket, actions, costs, limits, and file:line.
- **Drop points:** minute, cause, how many personas, and one quote each.
- **Proposals, ranked by expected effect on the drop points:**
  - the concrete change with numbers;
  - the file(s) involved;
  - what it adds for the player to do;
  - the check for next round.
- **Claims removed during verification:** one line each, so the owner can see what was checked.

Leave out:
- any critique of the playtest method, unless the owner asked for one;
- doubts about the audience;
- lists of owner-decision tensions;
- generic genre advice.

Keep it short and concrete, in plain English with no unexplained internal terms.

Open every proposal with one or two sentences in player terms: what the player does today, what goes wrong, and what they'd see instead. Put the code detail after that. The owner couldn't follow the 2026-11-30 proposals, which led with function names.
