# First-15 design review (2026-11-30)

Sources: the round 1–5 diaries (round 5 weighted most, since it is the current build) and `final-report.md`. All code references are to `origin/develop` as of 2026-11-30. Two owner decisions in unmerged PRs are counted as coming:
- Diplomacy deals need contact first.
- The first time a town is revealed, the player gets +1 scout drone charge (capped, once per town per season).

Terms used below:
- **AFC**: the player's starting base.
- **Manifest**: research paid in coin. It is how towns get improved.
- **Reach**: land close enough to a town or Relay Beacon to garrison.
- **Integrity**: the compactness meter that scales income.

## Session-one ledger

| Minutes | What the player can do | Cost | What limits it |
|---|---|---|---|
| 0–2 | Land with a reserve; send the scout drone; Expand To the first town | Drone: 1 charge per stop. Expand: 10 MP a tile. | Landing reserve 2,000 MP on top of the AFC cap of 720 (`packages/shared/src/landing-manpower-reserve.ts:16`, `config.ts:171`). 8 drone charges, each back 4h after it is spent (`packages/shared/src/scout-drone/scout-drone-charges.ts:7-8`). 20 tiles per leg (`scout-drone-route.ts:23`). Expand 10 MP (`config.ts:150`), 7.5s a tile (`config.ts:92`). |
| 2–5 | Garrison the town and food tiles; build a Relay Beacon; first Manifest; pick the AFC loadout | Garrison: 20 MP, and the first 10 are instant. Beacon: 50 MP for each of the first five. First Manifest: 10 coin. | Garrison 20 MP (`config.ts:153`); first 10 instant (`garrison-duration.ts:10`). Beacons (`structure-costs.ts:54-56`). Starting coin 10 (`packages/game-domain/src/server-game-constants/server-game-constants.ts:46`). Manifest prices 10, 40, 70… (`packages/shared/src/tech-economy.ts:19-28`). |
| 5–10 | Build Farm Plots, Manufactories and a Palisade; set town focus; open Diplomacy and Chronicle; take a waystation | Farm Plot 150 MP. Manufactory 150 MP and 1 FOOD slot, and pays +10 coin when it finishes. Palisade 30 MP. Waystation: +1,000 MP. | Farm Plot and Manufactory costs (`structure-costs.ts:89,100`). Palisade (`structure-costs.ts:34`). +10 coin per Manufactory (`server-game-constants.ts:156`, paid in `apps/simulation/src/runtime-structure-build-completion.ts:87-94`). 3 development slots (`config.ts:127`). 8 plots per town (ring radius 1, `packages/shared/src/town-growth/town-growth.ts:54-55`). Waystation (`waystation-rewards.ts:19`). |
| 10–15 | Finish the guide (First battle or Grow your town); muster flag and march on a camp; more Manifests only if coin allows | Attack 60 MP a garrisoned tile. The flag fills at 180 MP/min. Next Manifest 40 coin. | Attack cost (`config.ts:220-221`). Muster rate (`config.ts:343`). Manpower refill every 4h (`manpower-refill.ts:6`); no batch is paid while over the cap. Integrity scales income up to ×1.15 (`config.ts:455`). Guide's last line "Spend your N manpower. No refill while full." (`packages/client/src/client-tutorial-guide/tutorial-guide-turn-finish.ts:24`). |

By minute 10 every round 5 player still held 2,500–3,100 manpower. Most held 0–20 coin, with the next Manifest at 40.

## Drop points (round 5)

| Minute | Cause | Personas | Quote |
|---|---|---|---|
| 9–13 | Plenty of manpower but no coin for the next Manifest, and no visible way to turn one into the other | 5 (citybuilder, strategist, optimiser, grandparent, diplomat) | Citybuilder: "I have plenty of manpower and no coin." |
| 8–12 | Integrity drops or red "Beyond your reach" tiles appear right after following the guide or an Expand To | 5 (newcomer, achiever, explorer, optimiser, warlord) | Newcomer: "So the guide had just told me to take land I can't keep?" |
| 4–9 | Over-cap manpower reads as an error ("2521/1035", "batch … adds nothing") | 7 (newcomer, grandparent, strategist, warlord, craftseeker, snacker, oldphone) | Grandparent: "how can I have more than the most?" |
| 6–9 | Drone out of charges | 1 (explorer) | "EXPLORE next in 3h 55m" |
| 5–13 | No fight or rival in reach | 3 (warlord, predator, strategist) | Warlord: "Minutes 5–11 were all farms … with nothing to hit." |

There are no proposals for the last row. Finding rivals is part of exploring, and the first camp fight works as intended. The coming +1 drone charge per town reveal gives these players more scouting.

## Proposals, ranked

### 1. Show Manufactories as the way to the next Manifest
- **Change:**
  - When coin is short of the next Manifest, the Manifest screen's price line reads "Short 30 Coin · up to 3 Manufactories (+10 each, 1 FOOD slot each)". The count is `ceil(short / 10)`, capped by free FOOD slots.
  - The guide's last step gets the same line when coin is short, with Show me ringing a free plot in the town.
  - Today the price line says only "Need N more Coin · +X/day". The tracker's "Build a Manufactory · +10 Coin when built" row appears only when the next Manifest is more than 12h away.
- **Files:**
  - `packages/client/src/client-hud-v2/client-hud-v2-next-step.ts` (`coinShortText`, :68-73)
  - `client-hud-v2-manifest.ts` (`manifestCoinShortHtml`, :279-283)
  - `tutorial-guide-turn-finish.ts` (:24)
  - The Show me target reuses `sources.manufactoryTown`.
- **What it adds:**
  - It turns spare manpower into coin and coin into a second Manifest inside session one. That is about 450–600 MP of Manufactories, plus Farm Plots for FOOD slots.
  - It also fills more of the town's 8 plots.
  - No coin is granted: the +10 already exists on every Manufactory, with no cap.
- **Check next round:** citybuilder, strategist or optimiser diaries commission a second Manifest before 15:00. None stops on "next research 40 coin".

### 2. Grow path: expand targets that don't open holes
- **Change:**
  - `guideGrowExpandTargets` now picks neutral land exactly 3 tiles out that touches none of the player's land (`tutorial-guide-grow-input.ts:19,77-90`). That builds a spike, and reach is not checked.
  - Replace it with targets 1–2 tiles out that lie inside reach (the `reach` set `guideGrowOf` already gets, :170).
  - Rank targets by fewest new open sides, preferring a tile that fills a hole.
  - Keep the "2 tiles or more" completion rule (`tutorial-guide-grow-steps.ts:66`).
- **Files:** `packages/client/src/client-tutorial-guide/tutorial-guide-grow-input.ts`, `tutorial-guide-grow-steps.ts`.
- **What it adds:** the step still asks for an Expand To, but it now teaches good shape. Integrity is still shown, and still drops when a player grows in lines.
- **Check next round:** no diary reports an Integrity drop or "Beyond your reach" tiles straight after the guide's Expand To step.

### 3. Warn about reach before an Expand To is sent
- **Change:**
  - Before the order is queued, if the destination is outside reach (and the tile isn't one that ignores reach), show a confirm: "Ends outside your reach: can't garrison it". Reuse the `confirmWaypointAttacks` pattern.
  - Today the "Beyond your reach" tip fires only after the order has been sent (`client-waypoint-action-handlers.ts:88-110`).
  - True-3D already draws the reach boundary (`client-map-3d.ts:679-690`). The 2D map has none while planning, so add one there, guarded by `isTrue3DRendererActive()`.
- **Files:** `packages/client/src/client-waypoint-action-handlers.ts`, `client-map-render-2d-route-overlays.ts`.
- **What it adds:** manpower goes to land the player can garrison and build on, instead of a relic or tile they can't use. The penalty is explained at the moment it would bite, not hidden.
- **Check next round:** no diary reports spending manpower on a tile that then shows "Outside your reach" (optimiser lost 40 MP and 6 Integrity points this way in round 5).

### 4. Integrity "Show" opens the hole's tile menu
- **Change:**
  - "Show (x, y)" already centres the map and selects the tile (`client-hud-weak-defensibility-toggle.ts:80-87`), but no menu opens.
  - When the cause is a hole, call `focusTileAndOpenMenu` (`client-hud-v2-focus-tile.ts:11-17`) so Expand To is one tap away. Relabel the button "Take (x, y)".
  - The camera state is shared, so 2D and true-3D are both covered.
- **Files:** `client-hud-weak-defensibility-toggle.ts` (add `actionFlow` to its deps), `client-integrity-drop-card.ts`.
- **What it adds:** an immediate action to fix the penalty the player just met.
- **Check next round:** every diary that sees "Hole at (x, y)" takes the hole within 30 seconds. Nobody reports tapping neighbours to find it.

### 5. Plain wording for manpower over the cap
- **Change:**
  - When manpower is above the cap, the manpower panel's line "Reserve · batch in 2h 13m adds nothing" becomes "Reserve · refill resumes below 1,035".
  - That matches the Ahead tab, which already says "No batch until you spend below {cap}" (`client-visit-agenda.ts:85-87`).
  - Keep "adds nothing" only for exactly full.
- **Files:** `packages/client/src/client-manpower-panel-info/client-manpower-panel-info.ts` (:32-35).
- **What it adds:** it reads as "spend this", not as an error, so players spend the reserve instead of parking it.
- **Check next round:** no diary calls the over-cap number a mistake or quotes "adds nothing" as confusing.

### 6. Name the coming drone-charge reward
- **Change:**
  - When the coming town-reveal rule grants a charge, the drone report shows a chip "+1 charge: new town" next to the town chip (`scoutReportChips`, `client-scout-drone-hud.ts:54-77`).
  - The Explore pill pulses "+1" (:224-234).
  - This needs a `chargesGranted` field on the report from that feature. No client text announces a charge back today.
- **Files:** `packages/client/src/client-scout-drone/client-scout-drone-hud.ts`, `client-scout-drone-find-labels.ts`.
- **What it adds:** the player sees that finding towns keeps the drone flying, which steers scouting toward towns.
- **Check next round:** explorer's diary names the +1 charge, and the drone isn't empty before minute 10.

## Claims removed during verification

- "'Insurgents Discovered!' marker sits at the drone's position": **dropped**. The pin is on the first newly seen Insurgent tile (`client-discovery-tips.ts:149,182-190`; `client-discovery-tip-overlay.ts:85-89`). It can be a picket tile near the camp, not the camp itself.
- "Integrity Show doesn't select the hole tile": **corrected**. It does select the tile; what's missing is the tile menu (proposal 4).
- "Grow-path targets just need a reach filter": **corrected**. The rule that a target must touch none of the player's land is what creates the spike, so it has to be replaced (proposal 2).
- "Manufactory coin could be stated as a fixed count": **corrected**. Each Manufactory needs a free FOOD slot, so the line says "up to N" (proposal 1).
