# Priya (The Optimiser) — first 15 minutes (round 5)

**Score: 7/10.** I'll come back tonight. Nearly every number I checked added up, and that's rare. What stops it reaching 8 is a few rules I only found out by doing the wrong thing: reach, relic activation and the food slots on fortify.

**Minutes played:** ~11 of 15. I stopped because my dev slots were empty, I had 20 coin against a 40-coin Manifest, and food was "5 / 5 used, Full". There was nothing left worth doing until the next coin or manpower tick.
**Phone size used:** 375x667 (frame confirmed 750x1334)

## What I did, minute by minute
- 0:00 Named my House "Ledger Hold", picked slate grey, tapped "Enter the map".
- 0:20 "Sector Open" card: "You land with 2,374 extra manpower (2,000 landing reserve plus 374 for the time you missed)… Difficulty: moderate. The largest House holds 274 tiles." Good, real numbers on the first screen. Tapped "Land now".
- 0:40 Tapped the manpower dial first. "3094/870 · +146 per batch", Cap modifiers AFC baseline +720 + AFC +150 = 870, regen +96 +50 = 146. "How manpower works" explains the 4-hour batch and that nothing is paid out while over cap. Model #1: *regen = 146 per 4h until I take towns.* (Small gap: 3094 − 870 = 2,224 reserve, but the landing card said 2,374 extra, so 150 is unaccounted for.)
- 1:30 Guide (17 steps). Sent the drone, tapped Arcyscrown, Expand To ("1 expand — 10 manpower, ~8s"). Manpower 3094 → 3084, as stated. Town captured card: +10.0 coin/day, +300 cap, +100 regen/batch, "Not garrisoned: No coin or manpower until you garrison it." Garrison now: −40.
- 2:30 Cap went 870 → 1,170 (+300, correct). Found a "Garrison farm tiles automatically from now on" tickbox and ticked it straight away. It garrisoned 2 grain tiles at 20 each (−40, correct).
- 3:00 Economy panel: AFC +10/day, Empire Integrity +1.5/day = 11.5/day. The town's +10 was missing because it was "1 unfed". Food "4 / 2 used, Short 2". "4 / 2 used" reads backwards to me.
- 3:30 Marked plot for Farm Plot: my tap landed on the jungle tile next to it and the Build menu only offered Fortify. The "Build 2 Farm Plot" chip on the town label worked, but didn't show the cost (150 each, 300 total; I found that out later).
- 4:00 Manifest: commissioned Industrial Tooling for 10 coin. The next one costs 40. At 11.5/day that's 3.5 days. Gulp.
- 4:30 AFC loadout: read all six. Picked Founding Concession ("First 3 towns: +50% Coin | −2 FOOD slots each"). Food went to 0 short.
- 5:00 **Economy reconciled exactly:** Towns 10 × 1.5 = 15, AFC 10, Integrity 15% of 25 = 3.75 ≈ 3.7, total 28.7/day. 
- 5:30 Towns tab is a real table (Coin/day, MP/refill, Pop, Growth), but Growth says 0.0/min while the town page says +9.14/m and "City in ~5.8d". I checked: (100,000 − 23,848) / 9.14 ≈ 5.8 days, so the town page is right and the table is wrong. The focus icons (scales/sprout/house/coin) have no labels. Tapping sprout previewed 13.5 coin / 90 MP / "Lock 45m" but still Growth 0.0.
- 6:00 Built 2 Manufactories (150 MP, 1m, +1 coin/day, +10% town coin, +10 instant coin, upkeep 1 food). The placement preview with "tap another glowing plot to move it" is lovely. For a moment the town showed "City growth paused" with no reason, then it came back.
- 7:00 Chronicle → "Ahead" tab: "+1,414 manpower reserve. No batch until you spend below 1,170". A planning tab, exactly what I want.
- 7:30 Victory race: Economic Ascendancy needs "1000 gross coin/day and 33% lead". The leader is at 304.8, I'm at 28.7. Now I have a long-term goal.
- 8:00 Claimed a Luxury biota tile and Integrity dropped 100% → 93%. A popup said "Hole at (403, 176) · Take the hole · Fix". Fix opened the panel but didn't take me to the tile. I found it by tapping neighbours and took it, and Integrity went back to 100%. The "Why it fell" card kept showing the old hole afterwards.
- 9:00 Integrity panel: land 69, garrisoned 19 · 28%, open sides 36, walls 30, "Where does the % come from?" Brilliant.
- 9:30 Garrison Many: none of the red weak tiles could be selected ("Outside your reach"). I'd never seen "reach" on the map.
- 10:00 Fortify needs a free FOOD slot, so I built a 3rd Farm Plot (150), then Palisade (30 MP, ×1.35, 1 food). The tier table (Palisade/Fort/Titanium/Thunder with defence multipliers and costs) is exactly the transparency I want.
- 10:30 Drone found a Waystation (+5,000 pop to Arcyscrown, 24k → 29k, confirmed) and a Concordance relic, "Combat-Suit Factory". Expanded 4 tiles to it (Integrity 94 → 88%), then found I can't garrison it ("Outside your reach") and can't build a beacon on it ("reserved by a relic"). The relic card never says what the factory actually gives.
- 11:00 Final economy: Towns +20.0 (15 × 1.2 + 2 = 20, correct), AFC +10, Integrity +3.4 = 33.4/day. Food 5/5. Stopped.

## The moment I was most hooked
Minute 5, when the Economy panel matched my own arithmetic to the decimal: 10 × 1.5 + 10 + 15% of 25 = 28.7. Then the Integrity panel showed exactly how the % is built (open sides vs. the most compact shape your size, a garrison penalty below 10%). A game that shows its formulas has me.

## Where I got confused or stuck (with time lost)
- **Reach.** It's never drawn on the map. Garrison Many silently refused the tiles I tapped, and I spent 40 MP plus 6 Integrity points expanding to a relic I can't activate. ~1.5 min, and it cost me resources.
- **Integrity "Fix"** takes you to the panel but doesn't select the hole tile. I had to work out (403,176) from coordinates by tapping neighbours. ~1 min.
- **Towns table Growth 0.0/min** contradicts the town page (+9.14/m). The focus icons have no labels or tooltips. ~45 s.
- **Farm Plot guide step:** the marker sat under the town label, my tap hit the next tile, and that menu had no Farm Plot. ~30 s.
- **"Food 4 / 2 used"** wording: I couldn't tell which number was supply and which was demand until I read the breakdown.
- **Integrity → income curve:** 100% = 15%, 93% = 13%, 88% ≈ 11.3%. I can't derive the formula and nothing on screen states it.

## What nearly made me quit
- Nothing came close. The relic dead end was the low point: the game let me pay to claim a tile it then wouldn't let me use, without warning me first. One more of those and I'd start distrusting the "Expand To" button.
- Pace: 40 coin for the next Manifest at 33/day means my evening session is mostly waiting. I can live with it because the 4-hour manpower batch and the "Ahead" tab make the wait plannable.

## Bugs I hit
- Towns tab Growth column shows 0.0/min while the town page shows +9.14/m (later +10.1/m).
- Integrity "Why it fell" card still showed "Hole at (403,176)" after the hole was filled and Integrity was back to 100%.
- The Dev tracker read "Dev 0/3 → 1 queued" with all slots free. It may just be the expansion queue, but it looks like something is stuck.
- The Farm Plot guide marker overlapped the town label; my tap landed on the adjacent jungle tile (possibly harness).
- "City growth paused" flashed on the town page with no reason given, then went back to normal.
- Landing card said 2,374 extra manpower, but reserve showed +2,224 at the same moment (150 unexplained, possibly something auto-spent).
- Screens sometimes lagged one action behind (possibly harness).

## The ONE change that would most raise my score
Show my **reach** on the map: a shaded boundary whenever I'm planning an Expand To or garrison. Warn me *before* I spend if the target ends up "Outside your reach". It's the one core rule I could only learn by losing manpower and Integrity.

## Other changes that would raise it
- Make Integrity "Fix" select the hole tile and offer "Expand To" right there.
- State the Integrity → income bonus formula (or a small table) in the Integrity panel.
- Give relic cards their numeric effect ("Combat-Suit Factory: +X …") before I commit to claiming one.
- Fix the Towns table Growth column and label the four focus icons (what they trade and the 45-minute lock).
- Show the total cost on one-tap chips like "Build 2 Farm Plot" (300 MP) before they fire.
- An auto-garrison option for *all* frontier tiles in reach, not just farms and town rings. On a bigger empire this would easily cross my ~10-taps line.
- Rename "4 / 2 used" to "need 4 · have 2" or similar.
