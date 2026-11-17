# Persona Playtest — Run 2 Report

Staging (`staging.borderempires.com`), season-44, 2026-11-13 15:49 → 2026-11-16 22:30 CET.
Ten simulated personas played the real client on their own schedules and kept in-character diaries
(`runs/pt-*/diary.md`). This is heuristic: it finds clarity, pacing and retention problems well and
judges "fun" poorly. Treat scores as relative.

## Final ratings

| Persona | Final | Day 1 | Day 2 | Day 3 | Status at end |
|---|---|---|---|---|---|
| Gerald — old phone, 2D, colour-blind | **7** | 6 | 7 | 7 | Still playing on Day 7 |
| Henrik — exiled grand strategist | **6** | 6 | 5 | 7 → 4 | Wiped out overnight, respawned; quit early |
| Noor — worldbuilder | **5** | 6 | — | 5 | Drifting |
| Aisha — commuter snacker | **5** | 6 | 4 → 3 → 4 | 6 | Drifting |
| Sam — curious newcomer | **4** | 6 | 4 | (did not open) | Gone |
| Tom — achiever | **4** | 5 | 3 | (did not open) | Gone |
| Lena — diplomat | **4** | 6 | 5 → 6 | 7 → 3 | Would uninstall by Day 7 |
| Priya — optimiser | **3** | 7 | 6–7 | 7 → 2 | Quit after being wiped |
| Mark — after-work warlord | **3** | 6 → 4 | (skipped) | (skipped) | Gone |
| Jay — predator | **2** | 3 → 2 | (skipped ×4) | (skipped ×2) | Gone after Day 1 |

**Mean 4.3.** Only one persona (Gerald) ends as a likely long-term player.

## Retention curve

- Day 1: 10/10 played; 2 quit mid-session (predator, achiever).
- Day 2: predator skipped all four sessions; snacker skipped one; warlord skipped bedtime.
- Day 3: 4 personas gave their final verdict **without opening the game** (predator, newcomer, achiever, warlord).
  Three of the six who did open it (strategist, diplomat, optimiser) found they had been **wiped out overnight**.

## Two ways the game lost players

1. **"Nobody to fight / nothing to do"** — predator, warlord, achiever, newcomer.
   Rivals were named but not findable; island start with no visible way off; coin ran dry after the
   opening with nothing left to decide; the guide ended (or stuck at 13/15) with no next goal.
   Nothing pulled them back between sessions.
2. **"I logged in and everything was gone"** — Aisha (Day 2), Sam, Tom, Noor, then Henrik, Lena and
   Priya on Day 3. Overnight raids took 12–129 tiles, towns, the AFC and buildings. Three personas were
   wiped out and moved to a new start with no plain explanation. For Lena and Priya it followed a truce
   that **ended while they were offline** with no warning (Lena's extension had worked; it simply ran out a day later).

Both paths share one root: **an absent player has no information and no protection**, and on return
the game doesn't say plainly what happened or what to do next.

## Friction ranked (personas affected × severity)

| # | Problem | Personas | Severity | Status at end |
|---|---|---|---|---|
| 1 | Overnight losses with no warning, no recourse, no plain summary; wipe + respawn unexplained | 7 | Quit | Chronicle fixes landed (#2771/#2774/#2787); still no headline summary or protection |
| 2 | Truces lapse silently while offline; AI attacks within minutes | 3 (wiped) | Quit | Open — no expiry alert / renew / grace window |
| 3 | Can't find or reach rivals; island start; marches die at sea | 4 | Quit | Scout drones, Show on map (#2767), dock card (#2768) shipped; untested by the combat personas (already gone) |
| 4 | Players treated coin as the only gate and sat on 2,000–5,000 manpower saying "nothing to do" (manpower pays for expanding, garrisoning, building and attacking) | 5 | Session-ending | Open (teaching: the game's own copy points them away from manpower, see below) |
| 5 | Numbers disagree across screens (coin, tiles, towns, war tallies) | 8 | Trust | Much better after #2788/#2789 (Priya's predictions matched exactly); some screens still differ |
| 6 | Food loop opaque (new towns push food negative; reason hidden) | 5 | Confusing | Partly explained (#2782); auto-garrison still starves new towns silently |
| 7 | Free truces always accepted; +10%/truce perk dominant | 2 | Design | Fixed in #2792 (distant truces priced, perk capped) |
| 8 | No way to talk to other players; offers get no reply | 1 (+ real players) | Social | Open (proposal #2772 options F/G) |
| 9 | Phone layout: buttons under bottom nav, cut-off panels | 4 | Blocking | Fixed in #2781 (beacon Confirm verified working by Aisha) |
| 10 | Popup stacking: several full-screen cards after one action | 2 | Quit (session) | Open |

## Bugs still open at the end

- ~~Truce extensions don't extend~~ — **not a bug** (investigated 2026-11-16). Lena's extensions worked (each moved +24h, to the 48h cap);
  her Day-3 session ran a day later than she believed (harness re-dating), so she read the extended end as the original.
  Real UX gaps behind it: Chronicle truce rows show only a time of day (no date), no warning before a truce ends, no return summary.
- **Lapsed empires revert to "Not met yet"**: client-only; the met set is rebuilt from currently loaded tiles and never saved
  (`client-met-players.ts`). Design gap, fixable by persisting it.
- ~~Manpower far above capacity~~ — **by design**: every new empire, and every respawn, gets a one-time landing reserve allowed above the cap, plus late-join catch-up that grows with time since season start (`grantLandingManpowerReserve` / `grantRespawnLandingReserve`, `runtime-manpower-economy.ts`). That explains Henrik's 4,626 and Priya's rise to 5,636 on respawn. The real problem is that players read it as a bug or as waste rather than as a war chest to spend.
- **Chronicle inconsistencies**: "−1 town lost" when 4 were lost; timestamps before a session where the asset still existed;
  earlier entries (Gerald's alliance, Konrad's counter) vanished; coordinates differ from the map.
- **AFC lost per Chronicle but still paying +10/day** (Priya); AFC loss not named so players think a town was lost (Aisha).
- **Diplomacy**: banner lets you accept a counter you can't pay, then fails with raw `DIPLOMACY_SETTLEMENT_FAILED`;
  no counter from the banner; no notification when an ally accepts; empires revert to "Not met yet" when a truce lapses;
  "Pleased / armies are spent" on an empire that just attacked you.
- **Popup stacking** on capture/waystation; survey cards re-shown after dismissal.
- **Map**: drone-revealed land re-fogs within seconds; teal tint over sea/fog; owned vs unclaimed hard to tell in 2D;
  "Show" on a loss flies into fog; Relay Beacon card icon blank.
- **Coin per day** still differs between the town page and Economy (Aisha: +6 vs +11.2).
- #2780 (grey map after Chronicle) unmerged; guide "Show me" misfire unreproduced.

## Fixed during the run (merged to develop, deployed to staging)

Day-1 round: #2742–#2749, #2752. Overnight Day 2→3: #2758–#2765, #2767, #2768, #2771, #2772 (proposal),
#2774, #2775, #2777–#2779, #2781–#2789. Owner: #2792 (truce pricing, error explanations, Chronicle gaps,
resource navigation, CI line-limit check).
Personas noticed: reach explained, economy lines add up, Integrity bonus now paid (Priya's prediction exact),
beacon Confirm reachable, capture card says "you", photo mode findable and clean, Break Truce reachable.

## Top recommendations

1. **Return summary + absence protection.** On open, one plain card: "While you were away: Linnea took 129 tiles
   and all your towns; you've been given a new start at (x, y)". Plus a truce-expiry alert with one-tap renew and a
   short grace window after a truce lapses. Every Day-3 quit traces back here. *(Asked for by strategist, optimiser, snacker.)*
2. **Make truce timing legible**: date on Chronicle truce rows, an expiry warning, and persist "met" empires.
3. **Teach that manpower is the action currency.** Personas quit with "nothing to do" while holding thousands of manpower,
   because the game's copy steers them away from it: the guide's last step says "Your manpower refills every 4 hours… Come back"
   even to a player far over the cap (`tutorial-guide-steps.ts`, `turn-finish`); "How manpower works" says it "gates attacks" only
   (`client-manpower-panel-info.ts`); and the over-cap callout reads as a warning ("Over cap · no regen") rather than "spend this".
   Coin is shown as the gate on every Manifest/alliance card. *(Earlier drafts of this report repeated the personas' misreading
   as a coin-balance problem; that was wrong.)*
4. **Rivals findable for combat players**, then re-test with a warlord/predator-style session on a fresh season.
5. **Bring players back**: confirm new players know email alerts exist and opt in; consider an in-game prompt.
6. **One card at a time**: queue post-action popups; never re-show dismissed survey cards.

## Caveats (harness, not game)

- The pane sends **mouse clicks, not touch**: one-click claims and silent waypoints are partly harness.
- Personas used `@example.com`, so **email alerts never reached them** — "nothing pulled me back" is overstated.
- Phone emulation reset to 800×600 on most loads; screens often lagged one action behind.
- Weekly usage limit stopped the run 2026-11-15 14:13; 11 Day-3 sessions were re-dated to 2026-11-16 (personas told
  they returned a day late, which lengthened the absence before the final sessions).
- Staging deployed many times mid-run (see `runs/incidents.md`); personas played a moving build.
- Cross-persona contact happened (Gerald ↔ Lena alliance; Lena's offers to Sam, Noor, Jay, Mark) alongside real
  human players on staging.

## Owner decisions after Run 2 (design discussion, 2026-11-17)

| Gap | Decision |
|---|---|
| Absence protection beyond truces (grace window after a truce lapses, offline-loss cap, slower AFC/town siege, newbie protection) | **No.** Protection stays: truces + garrisoned (SETTLED) tiles fight back + attack/truce-ending/empire-fell emails (#2830). |
| Gap 2, proposal A: teach discovery after the guide | **Expanded: rebuild the onboarding guide around the scout drone** (branch `agent/guide-scout-drone`). New Explore step; with nothing known, foothold steps ask for a drone flight before a Relay Beacon; drone-found towns/food survive fog; first-contact waits and the last step point to Explore. |
| Gap 2, proposal C: small value for simply holding land | **Recommended: park until Run 3 (awaiting owner OK).** Valuable land (towns, food, resources, docks, waystations) already exists and the drone finds it; revisit only if players still sit on manpower. |
| Gap 3 respawn: avoid landing near the empire that wiped you | **Recommended: no special rule (awaiting owner OK).** Respawns use the same closest-qualifying-site rule; watch Run 3. |
