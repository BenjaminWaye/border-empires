# AI Conquest Plan

Status: Phases 0 and 1 implemented 2026-12-23, Phase 1b on its own branch. Phases 2 and 3 are proposals, to be decided from the staging numbers.

Companion docs: [`agents/topics/ai-planner.md`](agents/topics/ai-planner.md) (live
planner), [`ai-war-peace-balance-plan.md`](ai-war-peace-balance-plan.md) (war reserve
and WAR posture), [`agents/ai-guardrails.md`](agents/ai-guardrails.md) (CPU rules),
[`gdd.md`](gdd.md) §4 (AI Houses are rivals).

## Goal

An AI House with no free land left keeps growing by taking a neighbour's towns and
docks, instead of settling into rolling truces.

This plan removes blockers to conquest. It does not promise an AI victory: see
"What this can and cannot do".

## Evidence (staging season 49, day 22, 2026-12-23)

| Measure | Value |
| --- | --- |
| Best progress to a win | 14 of 44 docks; 41 of 207 towns; 12% of 55% world income |
| AIs with no neutral target at their last decision | 18 of 20 |
| AI-to-AI truces active / started in 24h | 13 / 21, all 12h |
| AI attacks on AI garrisoned land, 24h | 464 attacks, 168 won (36%), 40,980 manpower |
| AI attacks on AI frontier, 24h | 2,113 attacks, 2,100 won, 21,305 manpower |
| Manpower per garrisoned tile taken | about 244 |
| Best net gain in garrisoned tiles from other AIs, about 24h | +27 (`ai-20`) |

Two things follow:

- **Truces roll over.** `ai-17`/`ai-20` signed again one minute after expiry;
  `ai-10`/`ai-7` and `ai-19`/`ai-6` within about 45 minutes.
- **Target choice is not the main gap.** AIs already aim their garrison attacks at one or
  two neighbours (`ai-8` made all 60 on `ai-7`; `ai-20` all 76 on `ai-14`). Wars are
  interrupted by peace, and they don't aim at towns and docks.

## What already exists

| Behaviour | Where | Limit |
| --- | --- | --- |
| A spent AI doesn't seek peace when boxed in (`BOXED_IN`) | `ai-war-exhaustion.ts` | Covers one of several routes to a truce (below) |
| A boxed-in AI with an army ready refuses peace right after an attack | `ai-retaliation-readiness.ts` | Only for 30 minutes after the attack |
| An AI refuses a truce while it can win back lost land | `ai-war-outlook.ts`, `ai-diplomacy-pricing.ts` | Only for land it lost |
| A strong AI refuses fealty with a weak neighbour whose land is worth taking | `ai-conquest-worth.ts` | Alliances only, not truces |
| AIs gang up on a House close to winning | `ai-victory-focus.ts` | Starts at 70% progress; nobody is near it |
| Flags can be ordered to take towns (`TOWNS`) or hurt one House (`LOSSES`) | `packages/shared/src/muster-orders/` | The AI planner never sets a focus |

### Why boxed-in AIs still make peace

Paths are under `apps/realtime-gateway/src/`.

1. **Food shortage skips the check.** `computeAiDiplomacyStance` returns `SEEKING_PEACE`
   when `exhausted || starving`. `BOXED_IN` only affects `exhausted`. One missing FOOD
   slot counts as starving. At the snapshot, 7 of the 13 truces had a House short of
   FOOD slots (`ai-2`, `ai-13`, `ai-14`, `ai-16`).
2. **Being outmatched skips it too.** A rival with 1.25x the score gives `OUTMATCHED`, and
   every temperament except Warlike then asks for peace (`aiAsksForPeace`).
3. **Accepting an offer never checks it.** `aiDiplomacyPricing` uses `boxedIn` only inside
   the 30-minute window. An AI that is `SEEKING_PEACE` also waives its base price for a
   neighbour, so a free offer is accepted if no reparations are due.
4. **One tile turns it off.** `hasOtherExpansionInTiles` returns true for a single
   neighbouring Insurgent tile or one neutral tile in reach, whatever it is worth.

How many truces came through each route is **not measured**: the gateway event buffer had
already dropped those events. Phase 0 fixes that.

## Phase 0: Measure

- Counter `gateway_ai_truce_total{outcome,stance,front,counterparty}`. `front` is `OPEN`,
  `BOXED_IN` or `LAST_FRONT`; `counterparty` is `ai` or `human`.
- Record a 24h baseline of the evidence table above.

## Phase 1: Keep one front open (gateway only)

Rule: **a boxed-in AI does not offer or accept a free truce that would leave it with no
rival it can attack.**

- Add a pure helper beside `ai-war-exhaustion.ts`. Inputs: whether the AI is boxed in, its
  bordering rivals, and which of those are allied or truced.
- Apply it in both places: the proactive offer and the answer to an offer. `OUTMATCHED` no
  longer bypasses it.
- **Hunger is no longer a reason for peace, boxed in or not.** Remove `starving` from the
  stance. A food shortage makes the newest food users go dormant; it does not spend the
  army. The simulation already scores FARM and FISH targets twice as high when food is
  short (`frontier-scoring.ts`), so today one half of the AI goes after food while the
  other half signs the truce that puts it out of reach. AIs keep buying food by trade.
- Boxed in means no neutral land in reach worth claiming. A few plain tiles or Insurgent
  tiles no longer count as a way out. The
  threshold is `GROWTH_ROOM_TILES` = 8, a first guess to check against Phase 0 data; one
  free town, resource or dock it can get to always counts. Land is followed outward, so a
  narrow neck with a plain behind it is not boxed in.
- Exceptions, in order:
  1. `SUE_FOR_PEACE` (losing ground fast) still asks for peace, as decided by the owner on
     2026-12-14.
  2. The tutorial's welcome truce is unchanged.
  3. Forced truces and fealty are unchanged.
  4. A **paid** truce stays available at the 48h `aiWinning` price, from anyone. Attitude,
     temperament and the Chancery upgrade still scale it.
- The rule never looks at whether the other House is human.
- Known gaps: rivals and free land across a dock link aren't counted; a free offer sent earlier
  stands until it expires; two last rivals offering in the same moment can both be accepted.
- Counter for each refusal, by reason. `withheld_last_front` counts every turn an AI holds
  back, so read it as time spent in that state. An AI's own offer counts as `offered` only.

Tests that must fail first: an AI one FOOD slot short with a full army seeks peace; a
boxed-in `OUTMATCHED` AI does the same; a boxed-in AI accepts a free offer from its last
rival; one Insurgent tile hides that it is boxed in. Also keep tests for each exception.

This is the smallest useful step. Ship it alone and watch it for 48 hours.

## Phase 1b: Stop Palisades eating the food (simulation)

Forts use TITANIUM. A Palisade uses one FOOD slot for as long as it stands. On staging
(2026-12-23):

| Measure | Value |
| --- | --- |
| Palisades held by the 20 AIs | 1,105, about 23% of their FOOD demand (4,735) |
| Built that day and still standing | 191, the most of any day; AIs began on 2026-12-14 |
| Touching no other owner's land | 551 (50%) |
| No other owner within 3 tiles | 300 (27%) |
| Inside another fort's or Palisade's perimeter | 1,035 (94%) |
| Manufactories switched off by the AIs themselves | 791 of 1,010 |

In four of the five AIs short of food (`ai-2`, `ai-13`, `ai-14`, `ai-16`), the Palisades
touching no other owner outnumber the missing slots. `ai-13` has 55 Palisades and needs 64
slots in total.

Causes, all in `apps/simulation/src/ai/`:

- `defenceSiteScore` ignores the fort perimeter. A garrison next to a Palisade scores the
  same as one with no cover.
- There is no limit per front. While threatened, the AI adds Palisades as long as a site
  and a free FOOD slot exist.
- Nothing takes one down when the front moves. `food-slot-relief.ts` switches off
  factories, beacons and other buildings, never Palisades.

Changes:

- A site inside another own fort's perimeter scores 48 less under a Palisade (1.12x cover)
  and 96 less under a Fort (1.5x). A straight border gets a Palisade every other tile. Towns
  and docks are exempt.
- With FOOD full, relief removes a Palisade (`REMOVE_STRUCTURE`, one at a time) before it
  switches off a working building. It must have no other owner within 2 tiles and not stand
  on a town, dock or AFC. This distance rule replaces an earlier "for some hours" timer, so
  there is no new state to save. On the 2026-12-23 snapshot 311 of 1,047 active Palisades
  qualified.
- The last free FOOD slot only goes to a Palisade on a town or dock.
- No new gauges: they need a scan of all owned land on the main thread. Removals show in
  `sim_ai_command_total{type="REMOVE_STRUCTURE"}`; standing Palisades are counted from a
  snapshot, as above.

Trade-off: fewer Palisades make AIs easier to attack. That helps conquest between AIs, but
also helps human attackers. Compare garrisoned tiles lost before and after.

## Phase 2: Campaigns (simulation)

Each boxed-in AI holds one campaign target: a bordering House that is not allied or truced.

- **Choice.** Score each bordering House by the towns, docks and resources it holds that
  serve this AI's current victory path, against its garrison and available manpower. When
  the AI is short of food, count the rival's farmland first.
  Reuse the capped border-owner scan in `ai-defence-threat-view.ts`; add no map walk.
- **Commitment.** Keep the target for at least three refills (12h). Drop it when the
  border is gone, a bond is signed, most of its attacks are stalemated, or the AI itself is
  losing ground fast.
- **Effect.** Feed the target through the existing `victoryFocusTargets` channel at a
  weight below 0.6, so stopping a House about to win always comes first.
- **State.** One entry per AI House, in memory, bounded by the AI count, with a gauge.
  After a restart it is chosen again. Follow
  [`agents/state-and-persistence-discipline.md`](agents/state-and-persistence-discipline.md).
- **Diplomacy.** The gateway must know the target so it can refuse free truces with it.
  That needs a new field on the AI's own snapshot. It must never reach other players.

## Phase 3: Aim at towns and docks

- **Towns.** When the campaign target has a known town in reach, plant the flag as
  `ADVANCE` with focus `TOWNS` instead of plain `ADVANCE`.
- **House choice.** `SET_MUSTER` cannot name a House for `TOWNS`. The flag goes for the
  nearest known town of any bordering House or, with none known, digs into the House with
  the longest shared border. Use `LOSSES`, which does name a House, when that would be the
  wrong one.
- **Docks.** No flag order targets docks, and a march doesn't treat a dock as a siege
  target. Start with `MARCH` to a known dock. A "take docks" order would be a new player
  feature and needs its own decision.
- **Unaffordable towns.** Only human flags grow to fit a target they can't pay for; AI
  flags skip it. Let the planner issue the existing Expand Capacity action, which humans
  also use, instead of adding an AI-only rule.
- **Win rate.** Record garrison attack odds at launch. If the 36% win rate comes from poor
  odds, prefer weaker tiles on the route or build a siege battery first.

- **Towns in fog.** `TOWNS` also finds towns a House remembers in the fog, but
  `remember-tile-in-sight.ts` skips AI Houses. Expect an AI flag to know only towns in
  sight and to dig for the rest. Giving AI Houses fog memory adds stored state, so treat
  it as a separate change.

## Limits the design must keep

- **No exemption for human players.** The GDD says a human should not be able to tell from
  the rules which Houses are AI. Humans keep the protections they have: forts and
  Palisades, paid truces, fealty, and redeploying after a knock-out.
- **No hidden bonuses.** Every action is one a human can take.
- **No attacks outside an AI's turn** beyond what its flags already do.
- **CPU.** No concrete target selection in snapshot builders. Phases 2 and 3 run the
  prod-shape gate, because fresh staging has too little accumulated state.
- **Lore.** No canon change expected; review `docs/lore/README.md` before Phase 2.

## What this can and cannot do

At 244 manpower per garrisoned tile, the richest AI (`ai-11`, about 10,700 manpower a day)
could take about 44 tiles a day if it spent everything on attacks. More typical large AIs
could take about 30.

- **Towns:** the leader needs 166 more. Unlikely within one season at this rate.
- **Docks:** the leaders need 30 more. The nearest path, and the reason Phase 3 includes
  docks.
- **Income:** the leader needs over four times its share. Unlikely through conquest alone.

So Phases 1 to 3 should produce shrinking and disappearing Houses first, and a winner only
if captures snowball. If they don't, the next levers are the win thresholds, the number of
AI Houses, or the garrison attack cost. Those are balance decisions, not AI work.

FOOD still limits conquest: a captured town needs 4 to 7 slots. Phase 1b frees some, and
campaigns should take farmland before towns when food is short.

## Success measures

Compare 48h on staging before and after each phase:

| Measure | Now | Target |
| --- | --- | --- |
| Boxed-in AIs with every neighbour at peace | several | 0, apart from the exceptions |
| Garrisoned tiles changing hands between AIs per day | about 182 | at least double after Phase 3 |
| Manpower per garrisoned tile taken | 244 | under 180 after Phase 3 |
| Towns and docks taken from AIs per day | not measured | rising after Phase 3 |
| Human Houses knocked out by AIs per day | not measured | no sharp rise |

The targets are first guesses. Revert a phase if human knock-outs rise sharply or planner
CPU cost grows noticeably.

## Owner decisions

1. **Paid peace.** May a House still buy a truce from an AI that is conquering it?
   Recommended: yes, at the 48h price, so a player always has a way out.
2. **Human targets.** Campaigns can pick human Houses like any other. Recommended: yes, as
   the GDD requires, and watch knock-outs.
3. **Scope.** Recommended: approve Phases 0, 1 and 1b now, shipping 1b separately so its
   effect can be told apart, then decide on 2 and 3 from the numbers.
