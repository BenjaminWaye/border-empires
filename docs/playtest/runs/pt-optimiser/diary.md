# Priya — diary

## Day 1 · 08:50 · ~3 min (wall clock 08:54–08:56; budget 5)

Harness: viewport 375x620 (375x667 first gave 750x1334, then the pane rescaled to 800x600; 620 held at 750x1240). Renderer: 3D.

**Why I opened it:** Quick peek before work, to learn the numbers before tonight's deep session.
**What I did:**
- Loaded straight into my realm, "Bromhold Strong…" (9 tiles, 3x3). A "House charges arrived" toast said: keep 2 of 3 by Thu 08:54, tap crest → Manage charges.
- Tapped coin → Economy panel: Coin 10, +11.5/day = Automated Fabrication Complex +10.0/day + Empire Integrity +1.5/day; upkeep none. Food 0/0, "No tiles yet".
- Tapped Integrity → 100%. "9 garrisoned tiles", open sides 12, walls 0, "Show weak tiles (4)". It explains what an open side is (garrisoned tile side not touching own garrisoned land; water/mountain don't count).
- Crest (P) → Your Empire: Rank #23, manpower cap 870, attack 10 / defense 10 (base, no bonuses), rating 1,193 (−7), 1 Sector Contest, no trophies/holdings/pacts/charge cards.
- Manage charges (3 sealed charges, 2 pre-ticked): Road of Thramurforge Reservoir ↔ Durnulhall Pillar (Rare ◆◆◆, unbroken garrisoned road, both Town tier+); Elenbloom Barrens (Common ◆, garrison 75% of 35 tiles, 0/35); Seat of Thramurforge Reservoir (Common ◆, hold it and grow it to City; unticked). Didn't change anything yet.
- "Show on map" for the Seat → camera jumped to an orange bracket in fog just north of my land.
- Tapped manpower circle (2,744 / Capacity 870) → panel: over cap +1,874; cap = AFC baseline 720 + AFC 150; regen +146 per batch (96 + 50); "How manpower works": 1 batch every 4 h, no batch paid while over cap; fed towns raise cap and regen.
- Victory Race ("The Duke's Seat", hold any path past the line for 24 h): Town Control 198 towns (Milo 15/198), Economic Ascendancy ≥1000 gross coin/day + 33% lead, Resource Monopoly 80% of one resource (Rasmus 32/262 Umbrite), Maritime Supremacy 32 garrisoned docks.

**My running model:**
- Income = 10/day from AFC + Integrity bonus. 1.5 is 15% of 10, so maybe Integrity 100% = +15% on base. Check tonight whether it scales when Integrity drops.
- Manpower regen = 146 per 4 h ≈ 876/day (≈ 1 full cap per day). I'm 1,874 over cap, so regen is currently wasted. Spend at least ~1,900 tonight to restart batches.
- Long-term goal: Economic Ascendancy. I'm at 11.5 of 1,000/day, roughly 87x short. I need to learn what actually multiplies coin (towns? food?).
- Charge choice leaning: Seat + Barrens (tall, local) over the Rare road. Need to see where the Barrens are first.

**Confusion points:**
- "Manage charges" button: after tapping the crest and scrolling, I never saw it on screen. Scrolled past Attack/Defense down to Charge Cards and couldn't find it (~30 s). It turned out to be higher up, just above Career. Recovered.
- "Show on map" inside the charges panel just flipped to "Hide on map". The panel still covered the map, so I had to close it to see anything. Expected it to close and fly me there.
- Rating 1,193 (−7) with "Peak rating 1,193" below the 1,200 start. Why did I lose 7 before doing anything? Not explained where I looked.
- "Capacity 870" under a 2,744 number on the main gauge looks like a bug until you open the panel. Panel explains it fine.
- No countdown to the next manpower batch anywhere I saw. I want "next batch in 2h13m".
- Empire Integrity panel: content ended mid-screen with a blank lower half after scrolling (open sides / walls cards cut off).

**Almost-quit moments:** none. The numbers reconciled every time I checked (2744−870=1874; 720+150=870; 96+50=146; 10+1.5=11.5).
**Delights:** Every top-bar stat opens a real breakdown with sources. The Integrity explanation of "open sides" is exactly the rule-text I want. Victory paths are shown with explicit thresholds and current leaders. This is a spreadsheet person's game so far.
**Time to first meaningful action:** ~10 s (load to Economy breakdown). No gameplay action taken; reading only.
**Tech issues:** Loading screen "Drawing your map… Step 5 of 5" ~3 s, fine. Pane rescaled the viewport once mid-session (harness). The first tap on coin seemed to lag one screenshot behind (possibly harness).
**Mood:** 7
**Open it again tomorrow?** Y. Transparent numbers. Tonight I'll spend the over-cap manpower and pick charges.

## Day 1 · 12:45 · ~3 min (wall clock 13:04–13:07; budget 5)

Harness: viewport 375x580 (620 held at 750x1240 for one screenshot, then the pane rescaled to 800x600 during load; 580 held at 750x1160 for the rest). Renderer: 3D.

**Why I opened it:** Lunch check-in. Check my income model against the clock, and look for the "next manpower batch" timer.
**What I did:**
- Loaded in: Coin 11, a few seconds later 12. Manpower still 2,744 / Capacity 870. That's what I predicted: 4 h × 11.5/day ≈ +1.9 coin, and no batch while over cap.
- Tapped "Dev 0/3" twice. Nothing visible changed either time.
- Tapped a tile at the edge of my land to inspect it. It **claimed the tile immediately** (Expand, −10 manpower, 2,744 → 2,734) with no confirmation. A "Territory Claimed (541, 153)" toast showed up later.
- Manpower panel: 2734/870, over cap +1,864, +146 per batch. Still no countdown to the next batch.
- Opened the new tile: "Luxury biota (541,153), Your frontier, Beyond your reach ⓘ". The ⓘ says reach = within 3 tiles of my towns (more with Dominion) and 5 of my Relay Beacons. Outside reach I can claim but not garrison or build, and I lose the tile if its supply route is cut. Garrison button: "Outside your reach". Build Relay Beacon greyed out.
- Details: after development it supplies 2 biota slots, and each slot gives a City, Great City or Metropolis one more tier of manpower. Needs a Cultivation Estate, and the Build menu says that needs a Frontier Export Charter.
- Prompt: "Garrison luxury biota tiles automatically from now on?" I tapped Yes (automation!). It became a ticked checkbox.
- Then I noticed Integrity 100% → 92%, Food 0 → 2, Manpower 2,734 → 2,574 (−160).
- Integrity panel: garrisoned tiles **18** (was 9), open sides 26 (was 12), walls 2, tile-to-tile borders 22, weak tiles 8 (was 4). Check: 18×4 = 72 = 26 + 2 + 2×22. That reconciles.
- Chronicle "Since you left" lists only "+1 tile claimed 13:04". Nothing about 9 garrisons or −160 manpower.
- Economy: coin +11.3/day = AFC +10.0 + Integrity +1.3. Food 0/2, from "Fish site +2", used by nothing yet.

**My running model:**
- Income prediction held: +~1 coin/session-gap at 11.5/day.
- Integrity bonus ≈ 15% of AFC × integrity%: 0.15 × 0.92 × 10 = 1.38, and it shows 1.3, so either it rounds down or it's a different curve. 100% → 1.5 matches. I'll test again at a lower %.
- Garrisons seem to cost manpower: 160 for 9 tiles ≈ 17.8 each? Doesn't divide cleanly, so maybe it varies by terrain, or some of it was something else. I don't know what triggered them.
- Reach: claimed land outside 3 tiles of a town is a liability (can't garrison, can be cut off). Don't expand past reach without a Relay Beacon.

**Confusion points:**
- **One tap on a frontier tile = claim, no confirmation, costs manpower.** I wanted to inspect it. As a consolidate-first player, I didn't want that land. Recovered (only 10 manpower), but now I'm scared to tap the map.
- **9 tiles got garrisoned and 160 manpower was spent with no action from me that I could see** (maybe the "Yes" to auto-garrison luxury biota? But that should only cover biota, and the biota tile itself still says "Outside your reach"). Integrity dropped 8 points as a result. Nothing in the Chronicle explains it. ~1 min trying to reconcile, partly recovered: the Integrity maths adds up, but the *cause* doesn't.
- "Dev 0/3" chip: tapping did nothing visible (twice, possibly harness lag). Later it was a "Tracker / DEV SLOTS ◇◇◇ 0/3 · 3 free" bar, but dev slots still read 0/3 after 9 garrisons. Do garrisons not use dev slots?
- The auto-garrison prompt doesn't state a cost per tile.
- Still no "next manpower batch in Xh" timer.

**Almost-quit moments:** Close one: the silent −160 manpower / +9 garrisons with no log entry. "Numbers that don't reconcile" is my quit trigger. The totals reconcile; the cause is hidden. Not quitting yet, because the Integrity panel let me verify the geometry.
**Delights:** The "Beyond your reach" tooltip is exactly the rule text I want (3 tiles from towns, 5 from beacons, supply cut = loss). Tile Details tell me what developing it gives. A per-resource "garrison automatically from now on" toggle is the automation I asked for.
**Time to first meaningful action:** ~20 s (the accidental claim). First deliberate one ~60 s (auto-garrison Yes).
**Tech issues:** The pane rescaled the viewport during loading (harness); fixed with 580 height. The "Securing session → Preparing shaders, step 4 of 5" load was ~8 s. The first tap on "Dev 0/3" seemed to register nothing (possibly harness). The Territory Claimed toast showed up ~2 screenshots after the claim (lag).
**Mood:** 6
**Open it again tomorrow?** Y. The rule text is great, but I need the Chronicle to log garrisons and manpower spending, and I need a confirm (or inspect-first) on map taps before I trust it.

## Day 1 · 16:30 · ~3 min (wall clock 17:56–17:59; budget 5)

Harness: viewport 375x540 (580 held at 750x1160 during load, then the pane rescaled to 800x600 again; 540 held at 750x1080 for the rest). Renderer: 3D.

**Why I opened it:** Afternoon check-in. Check the coin prediction, see if the Chronicle explains lunch's −160 manpower, and find something worth spending coin on.
**What I did:**
- Loaded in: Coin 14, Manpower 2,574 / 870, Integrity 92%. I predicted 12 + 5 h × 11.3/day ≈ 14.4. **Correct.**
- Chronicle → Yours: Last 24 h "+1 claimed, −0 lost, 0 towns lost, 0 built". Only entry is still "13:04 +1 tile claimed". Still nothing about the 9 garrisons.
- Manpower panel: 2574/870, "Over cap · spend to refill +1,704" (2574−870 = 1704 ✓), +146 per batch, "refills every 4h". **Still no countdown to the next batch.**
- Economy: unchanged (AFC +10.0, Integrity +1.3 = 11.3/day; Food 0/2 "2 free", Fish site +2, used by nothing).
- AFC tab (first visit): "Campaign Loadout, 0 of 5 upgrades installed, None ready. Continue progressing your Manifest."
- Manifest ("Research · paid in coin", next 10 Coin, 0/42, tier I "Opens AFC I · 6"). Compared Hyperfeed Seedstock (unlocks Hydrogarden: "build on a garrisoned grain tile", no output numbers) with Industrial Tooling (unlocks Manufactory + Reclamation Works). Tapped the Manufactory chip and got a proper card: **instant +10 coin once, +1 coin/day, +10% town coin production per Manufactory, stacks additively.** "Next after this: 40 Coin."
- **Commissioned Industrial Tooling, 10 coin** (14 → 4). Instant, no confirm, which is fine since the button said the price. Manifest now 1/42, "AFC I ✓", and the AFC tab got a "1" badge.
- AFC → "Upgrade I · Choose one" from 6: Pacification Routines (+100% attack vs Planetary Defense, +25 coin per tile taken), Citadel Reserves (towns grow during nearby war, +25% defense on fortified towns), Relay Fabrication Line (relays −67% manpower, instant, 10 food-free instead of 5), Founding Concession (first 3 towns +50% coin, −2 food slots each), Starter Resonance Cell (first Aether Tower needs no crystal slot), Envoy Accreditation (+10% coin with an active truce/alliance). Expanded Founding Concession: "Free · included with your Manifest tier" and "Install upgrade". **Didn't install.** Nothing says whether the pick is permanent.
- Towns: 1 town, Bromhold S…, **Coin/day 0.0**, Pop 22,675 / 100,000, Growth 0.0/min, Slots 0. So +50% town coin would be +50% of zero right now.
- Opened the town: Fertile Town, Growth to City 22,675/100,000, Coin "—", Manpower cap **+300** ("Base town · +100 per batch regen"). Build: Military · 1 (Fortify: Palisade 1.35x, Forts 2.5x+), Infrastructure · 1 (Relay Beacon: first 5 instant, 50 manpower each, "70 m.p. (20 garrison + 50 build)"). The **Garrison** button says "0 coin, 160 manpower (town + 7 arou…)".

**My running model:**
- Coin: 11.3/day held exactly over 5 h. AFC is my only real income; the town makes 0.
- **Garrison = 20 manpower per tile.** The lunch mystery: 160 = 8 × 20 = "town + 7 around". So the −160 was a town-block garrison. Integrity went from 9 to 18 garrisoned tiles, which is 9 not 8, so one tile is still off (maybe the biota tile garrisoned free via the auto toggle?). I still don't know what *triggered* it. My guess is that the auto-garrison "Yes" garrisoned the town block, not just biota.
- Manpower cap: the town says +300 and +100 regen, but the Manpower panel lists the cap as AFC baseline 720 + AFC 150 = 870, and regen as 96 + 50. **The town's +300 isn't in the cap breakdown.** Either it only applies once the town is fed or garrisoned, or one of the two panels is wrong. Check tonight.
- Research costs escalate 10 → 40. At 11.3/day, 40 coin is ~3.5 days. Manufactory's +10 instant refund makes the first research effectively free *if* I can build one.
- Town 0 coin and 0 growth: my guess is it isn't fed (Food 0 used, "Slots 0"). Feeding the town is probably the real economy unlock and what Economic Ascendancy needs.

**Confusion points:**
- **Researched Manufactory ("build from a town's Build tab"), but the town's Infrastructure tab lists only Relay Beacon.** No reason shown (tier? food? cost?). Stuck ~20 s, not recovered.
- AFC Upgrade I is "choose one" with no word on whether it's permanent or swappable. For an optimiser that's the most important fact on the card. Not installed for that reason.
- The town shows Manpower cap +300 that doesn't appear in the Manpower panel's cap modifiers. Numbers don't reconcile across panels.
- Town Coin/day 0.0 and Growth 0.0/min with no "why" (unfed? unconnected?). I expected a blocker line like "Needs 1 FOOD".
- Garrison cost per tile (20) is only visible inside a Relay Beacon cost breakdown, not in the auto-garrison prompt or the Chronicle.
- Chronicle still silent on garrisons and manpower spend.
- Still no next-batch timer (third session asking).

**Almost-quit moments:** Mild. The town's "+300 cap" not appearing in the cap breakdown is exactly "numbers that don't reconcile". The 160 = 8 × 20 discovery pulled me back.
**Delights:** The Manufactory card is the best thing so far: instant, per-day and percent effects, with stacking rules. The Manifest tells me the next cost (40) up front. The AFC choices have crisp one-line effects. I solved most of the lunch mystery from in-game numbers.
**Time to first meaningful action:** ~60 s (commissioning Industrial Tooling). Prediction check at ~5 s.
**Tech issues:** The pane rescaled the 580 viewport to 800x600 after load (harness); 540 held. The first Chronicle tap showed nothing for one screenshot, then opened (lag, possibly harness). The first Manufactory card close-tap also lagged a screenshot. Load ~6 s.
**Mood:** 6
**Open it again tomorrow?** Y. Tonight's deep session: work out why the town makes 0 coin and isn't growing, why Manufactory isn't buildable, and whether the AFC pick is permanent before I choose (leaning Founding Concession, unless my town stays at 0 coin, in which case Relay Fabrication Line).

## Day 1 · 22:10 · ~12 min (wall clock 22:14–22:26; budget 30)

Harness: started at 375x540 (750x1080 for one screenshot, then the pane rescaled to 800x600 during load), 375x500 held at 750x1000 through load; after load, switched to 375x667, which held at 750x1334 for the rest of the session. Renderer: 3D. Stopped early because my evening plan was done and nothing else was worth buying without exploring blind.

**Why I opened it:** Deep evening session. Find out why my town makes 0 coin, get Manufactory built, decide the AFC pick, and lock in my charges.
**What I did:**
- Load: Coin 6. Prediction 4 + 4.3 h × 11.3/day ≈ 6 ✓. Manpower 2,574 / 870.
- Towns → Bromhold: the tile reads **"Your frontier: yours, but it has no real defense yet and produces nothing. Garrison it."** So the town was never garrisoned. Tapped **Garrison** ("0 coin, 160 manpower (town + 7 around) · Instant"). The tracker then queued garrisons 3 at a time, ~5 s each.
- Result: **Capacity 870 → 1,170** (Town +300 now listed under cap modifiers), regen +246/batch (96 + 100 + 50 ✓). Food 0/2 → 4/10 (Fish sites ×5). **Coin 11.3 → 22.5/day** (Towns +10). City in ~7 d.
- The town now has a **Town Support** tab (Farm Plot, Manufactory) and 7 build plots. Manufactory: 150 manpower, 1 min, +10 coin on completion, +1/day, +10% town coin, upkeep 1 FOOD. Built **5** (2 of them by accident, see below).
- AFC → expanded Founding Concession: "first three towns… earn 50% more Coin and each needs 2 **fewer** FOOD slots". **Installed it.** Food freed +2 ✓. No uninstall or swap button afterwards, so I'm treating it as permanent.
- Military → Fortify → Place opens a tier table with costs: Palisade ×1.35 (30 manpower, 1 FOOD), Fort ×2.50 (300, 1 TITANIUM, needs Titanium Forge), Titanium Bastion ×4.00 (480, 2 TITANIUM), Thunder Bastion ×6.50 (960, 4 TITANIUM). **Built a Palisade** on the town (queued behind the Manufactories automatically).
- Manifest: compared Hyperfeed (Hydrogarden +2 FOOD, grain only; I only have fish) with Titanium Forge (Fort, Titanium Weapons Factory, reveals Titanium). **Commissioned Titanium Forge, 40 coin.** Next research is 70 coin. Titanium 0/0, "Garrison a titanium deposit".
- Charges: unticked the Rare Road ("Will be dropped") and ticked the Seat. Now keeping **Seat of Thramurforge Reservoir + Elenbloom Barrens**. "Show on map" for the Barrens put me in pure fog at (568,167). My town is at (539,154), so that's ~29 tiles east.
- Integrity: weak tiles (11), each listed with its open sides ("north and west (your ungarrisoned land)…"). Used **Garrison Many** to select 3 of my own grass tiles (20 each). It refused non-own tiles with "Not your land". **Integrity 92% → 100%** for 60 manpower.
- End state: Coin 16, **+43.1/day** (Towns 27.5, AFC 10, Integrity 5.6). Food 8/10. Manpower 1,774 / 1,170. Chronicle shows "6 built" with each Manufactory "+10 coin".

**My running model (and how it did):**
- Town coin = base 10 × (1 + 0.5 Concession) × (1 + 0.1 × Manufactories), + 1 flat per Manufactory. **The percentages multiply, not add.** With 1 Manufactory, 10 × 1.5 × 1.1 + 1 = 17.5 ✓ (additive would give 17). With 5, 10 × 1.5 × 1.5 + 5 = 27.5 ✓.
- Integrity bonus = 15% × (Integrity − 50)/50 of base income. 92% → 12.6–12.8% (the panel's "+13% INCOME" badge confirms it). 100% → 15%: 0.15 × 37.5 = 5.6 ✓.
- Integrity % = open sides vs a "perfect blob" (24 for me). 100% while ≤ 30 (= 1.25 × blob). 34 open sides → 92%. The exact curve isn't shown ("3–4 open sides hurt extra").
- Garrison = 20 manpower/tile (Garrison Many: 3 = 60 ✓). Manufactory/Farm Plot = 150. Palisade = 30.
- Research costs 10 → 40 → 70 (+30 each?). Tracker: "Next Manifest 70 Coin, +42.3/day, ready in 30h 41m". My maths: (70 − 16)/42.3 = 30h39m ✓.
- **Predictions hit tonight: 6/6** (load coin, 22.5→28.2 split, coin 26, coin 56, 42.3/day, 43.1/day).
- Lunch mystery: solved in part. The town *wasn't* garrisoned before tonight, so lunch's −160 wasn't the town block. Tonight Integrity went 18 → 34 garrisoned tiles (+16 = 320 manpower at 20 each), but the button said 160 and my manpower went 2,574 → **2,614** (up 40). That's ~+200–360 manpower I can't account for. Possibly a batch landed, or a grant, but nothing in the Chronicle or Manpower panel says so.

**Confusion points:**
- **The town made 0 coin all day because it wasn't garrisoned**, and the only place that said so was the tile-status line inside the town sheet. The Towns list showed "0.0" with no reason. The Economy panel said nothing. The "+300 cap" on the town card was a promise that only applies once garrisoned. Stuck since 16:30, recovered at ~30 s tonight. I'd want a "⚠ Not garrisoned: produces nothing" badge on the town row.
- **Manufactory double-placed.** After "Place", the Place bar stays live and the screen lags ~3–4 s before food or plots update. My retry tap built a second one (150 manpower + 1 food I didn't plan). It turned out fine (they stack), but I'd want the bar to disappear or show "Placed ✓". Partly harness lag.
- **Towns list Coin/day disagrees with everything else.** It showed "—", then 10.0, while the town card said +20 and the Economy panel said Towns +27.5. Stale or base-only. Not recovered.
- Manifest tree: the viewport shows ~2 rows at once and sideways scroll is laggy. One tap landed on a Tier III locked node (possibly harness). It took ~1 min to find all the Tier I nodes. I never found "Reserve Custody Cadre", which I'd seen named somewhere.
- Fortify card says "pick a tier", but the tier names aren't tappable. You have to tap Place first, and then the picker appears. Fine once known (~20 s).
- **"Find on map" for titanium** just closes the panel. No camera move, no "none in sight" message. Tried twice.
- **"Show on map" / weak-tile buttons** still leave the panel covering the map (third time I've noted this).
- Charge targets in fog show only an empty bracket. No distance, terrain or estimated cost. Explore has no price on the button, so I didn't tap it.
- The Integrity panel rendered blank for ~3 s after scrolling up (same as this morning).
- Chronicle logs builds (great) but still not garrisons, research or the AFC install.

**Almost-quit moments:** none tonight. The one sour note is the unexplained manpower (+40 net when I expected −160 or −320). It's the third session in a row where garrison manpower doesn't reconcile. If it happens again, my trust in the manpower number is gone.
**Delights:** The whole evening was a spreadsheet payoff: six predictions, six hits. Income nearly **4×** (11.3 → 43.1/day) through consolidation alone, without claiming a tile. Garrison Many with a "Not your land" guard is exactly the safe bulk tool I wanted (5 taps instead of 3 sheets). The weak-tiles list tells me which side is open and why. The Fortify tier table has every number. The Founding Concession long text resolved the "−2 FOOD" ambiguity. The tracker finally gives me a **countdown** (to the next Manifest), and builds queue on their own when dev slots are full.
**Time to first meaningful action:** ~35 s (Garrison on the town). Prediction check at ~5 s.
**Tech issues:** Viewport rescaled during load again (harness); 500 held, then 667 held after load. At 500 px tall, the town sheet's scroll areas wouldn't wheel-scroll and the build list showed one card (fixed by going to 667). The screen lags 1–4 s behind taps, which caused the Manufactory double-place and one Manifest mis-tap (possibly harness). Integrity panel was blank for ~3 s once. Load ~4 s.
**Tap count (repetitive):** 5 Manufactories took ~2 taps each after the first (card + Place), fine. Garrison Many: 5 taps for 3 tiles, fine. Nothing over 10.
**Mood:** 8
**Open it again tomorrow?** Y. My economy finally works, and I have a 30 h research countdown to plan around. Tomorrow: find titanium for Forts, look at a Farm Plot (food is my next cap at 8/10), and plan a relay-beacon chain toward the Barrens. I need a straight answer on where that extra manpower came from.

## Day 2 · 08:50 · ~3 min (wall clock 08:59–09:03; budget 5)

Harness: viewport 375x667. It gave 750x1334 on the first screenshot, the pane rescaled it to 800x600 during load, and after re-applying 667 post-load it held at 750x1334 for the rest. Renderer: 3D.

**Why I opened it:** Morning check before work. Check the overnight coin prediction and see whether any builds finished.
**What I did:**
- Load: Coin **34**. I predicted 16 + 10.5 h × 43.1/day ≈ 34.9. **Correct.** Manpower 1,774 / 1,170, unchanged as predicted (over cap, so no batch). Integrity 100%. Diplomacy tab had a "1" badge. Striped red/green tiles sat on my eastern and southern edges.
- Chronicle → Yours, Last 24 h: **+3 claimed, −6 lost**, 0 towns lost, 6 built. "**Hugo** took 6 of your tiles · you took 2 tiles · you held off 3 attacks." 08:41: Hugo attacked 7 times (2 repelled, 5 lost, seized 1 of theirs). 04:37: Hugo attacked 2 times (1 repelled, 1 lost, seized 1), and "Captured muster flag from Hugo · +0 manpower (1 on flag, at cap)".
- "Show" on 08:41 → tile sheet for Grassland (538,160): Hostile, Hugo, Frontier territory, Odds 100%, "Attack Connected Region (24)", Launch Attack. **Didn't attack.**
- Diplomacy: Hugo = **WAR**, 252 garrisoned tiles (I have ~35). 36 empires not met yet. Request: a resource trade offer from Hugo.
- Deal with Hugo: "Cautious. Hugo feels they're winning and wants to keep fighting." Merchant (cheaper truces). "−10 Our borders are contested." Hugo has 91 coin.
- Priced truces: **12 h ≈ 52 coin, 24 h ≈ 78 coin.** Both read "more than you can offer" (I have 34). A "Coin per hour · From future income" option appeared under Goods after I picked a truce. Ran out of time to price it. Cancelled.
- Hugo's trade offer: he gives 1 FOOD supply slot for 7 days, I pay 4 coin lump sum. Left it unanswered (I have 2 food free, so I don't need it).
- Economy: still **+43.1/day** (Towns 27.5, AFC 10, Integrity 5.6). Food 8/10: Manufactory ×5 (5) + Town support (4) + Palisade (1) − waived by upgrades (2) = 8 ✓.

**What happened while I was away:** The game told me plainly, in the Chronicle summary and with per-raid lines, that I was at war with Hugo and lost 6 tiles in two raids (04:37, 08:41). I noticed on my own that income and Integrity didn't drop at all, so the lost tiles must have been ungarrisoned outer frontier. No push notification or toast on load. I only found out because I always open the Chronicle first.

**My running model:**
- Coin: 43.1/day held exactly overnight (7th straight hit). Losing 6 frontier tiles cost **0 income**, so income comes only from the town, AFC and Integrity, never from raw tiles.
- Integrity stays at 100% after the losses, so lost tiles weren't garrisoned. Garrisoned land seems to be what holds.
- Truce price ≈ 26 coin per 6 h at the margin (52 for 12 h, 78 for 24 h), about 1.2 days of my income for 24 h of safety. The "Merchant: cheaper truces" trait suggests other empires charge more.
- Manpower: still no batch while over cap. The muster flag gave "+0 (at cap)". So being over cap also wastes captured manpower, which is another reason to spend down.

**Confusion points:**
- **When/why did I go to war with Hugo?** I never declared anything. Diplomacy just says WAR. I had no warning before the first raid and no "Hugo declared war" entry in what I saw. That's the "losing to something I couldn't defend against" fear. Not recovered.
- Chronicle "Show" didn't respond on the first tap. On the second it opened the tile sheet but left the Chronicle covering the map, so I still couldn't see *where* the losses were (4th session noting panels that hide the map they point at).
- The tile sheet's Diplomacy button and "Review trade" both seemed to tap through to the map underneath and select a hostile tile (540,161) instead. Retried; possibly harness lag.
- The truce price only appears as one line after you add the truce to the deal. There's no price on the Truce 12h/24h buttons themselves.
- The deal sheet jumps scroll position after each tap, so I tapped empty space twice.

**Almost-quit moments:** Close one: an enemy 7× my size raiding me overnight, with no warning and a truce I can't afford. No core loss yet, and income is untouched, which is why I'm still here. If he takes the town, that's a quit.
**Delights:** The prediction landed again (34 vs 34.9). The Chronicle's 24 h summary card is exactly the right morning briefing: claimed/lost/towns lost/built and a one-line rival summary. The diplomacy screen reads Hugo's mood and tells me a truce price before I commit. Food breakdown reconciles to the unit.
**Time to first meaningful action:** ~10 s (Chronicle, learning I was at war). First decision ~90 s (pricing a truce).
**Tech issues:** Load ~6 s ("Drawing your map… step 5 of 5"). Viewport rescaled during load (harness). Several taps landed on the layer under a closing sheet, or one screenshot late (Show, Diplomacy, Review trade, Manifest instead of Diplomacy), possibly harness. Deal sheet scroll position resets after each tap.
**Tap count (repetitive):** nothing over 10.
**Mood:** 6
**Open it again tomorrow?** Y, but nervously. Tonight I need to know how the war started, whether garrisoned/palisaded tiles actually hold against Hugo's raids, and whether the "coin per hour from future income" truce is affordable. Spending my 1,774 over-cap manpower on garrisoning the attacked edges is now the obvious move.

## Day 2 · 12:45 · ~3 min (wall clock 12:49–12:52; budget 5)

Harness: viewport 375x667. It gave 750x1334 on the first screenshot, the pane rescaled it to 800x600 during load, and after re-applying 667 post-load it held at 750x1334 for the rest. Renderer: 3D.

**Why I opened it:** Lunch check-in. Check the coin prediction, see whether Hugo hit me again, and spend my over-cap manpower garrisoning the edges he attacks.
**What I did:**
- Load: Coin **41**. I predicted 34 + 3.8 h × 43.1/day ≈ 40.8. **Correct** (8th straight hit). Manpower 1,774 / 1,170, unchanged. Integrity 100%.
- Chronicle, Last 24 h: +4 claimed, **−12 lost**, 0 towns lost, 6 built. "Hugo took 12 of your tiles · you took 3 · you held off 5 attacks." New since breakfast: 12:39 "Your tile held: repelled 2 attacks from Hugo · seized 2 of their tiles". 12:40 "**Lost 8 tiles to Hugo**" (537,160).
- Integrity → "Great shape! For **37 garrisoned tiles**…" (34 last night + 3 from Garrison Many = 37 ✓). So none of the 8 lost tiles was garrisoned. Show weak tiles (9): worst is (542,157), "3 open sides: east and south (rival land) and west (your ungarrisoned land)".
- Tapped the (542,157) chip twice. Nothing changed while the panel was open. After closing it, the camera *had* moved to that edge.
- Tapped my ungarrisoned frontier tile (541,158) to garrison it. Tag: "Inside Hugo Reach ⓘ". The Garrison button is greyed. The ⓘ says: **"Can't garrison inside another empire's reach."**
- Stage Muster card: "Moves up to 150 manpower from your pool onto this tile over time. Clear Muster returns it to your pool. Set Advance or March To… to attack." It says nothing about defending, and I captured Hugo's own flag at 04:37, so a flag on a contested tile could feed *him*. **Cancelled.**
- Towns list (mis-tapped on the way to Manifest): Bromhold, **Coin/day 27.5** (finally matches Economy), Pop **31,182** / 100,000, Growth **0.0/min**, Slots 2.
- Diplomacy: Hugo **WAR**, 235 garrisoned tiles (was 252), "you have 37". Hugo has 99 coin. 12 h truce: "Hugo wants about **43** coin" (52 this morning). I have 41. **Suggest deal** proposed: I give **41 coin + 1 Food supply slot for 7 days** ("binding: only war between you ends it early"). Hugo would accept. **Didn't offer.** Cancelled and closed.

**What happened while I was away:** The Chronicle told me clearly: one raid repelled at 12:39, then 8 tiles lost at 12:40, five minutes before I opened the game. I noticed on my own (via the garrison count) that every lost tile was ungarrisoned and that income didn't move. Still no toast or push for any of it.

**My running model:**
- Coin: 43.1/day, 8/8 predictions. Losing 12 frontier tiles in 24 h cost **0 coin**. Raw land is worth nothing to me. Only garrisoned land counts.
- **Garrisoned tiles have held 100%** (37 → 37 through three raids). Ungarrisoned tiles fall. So the right defence is to garrison, and Hugo's reach blocks exactly that on the contested edge.
- New rule: **you can't garrison your own tile if it sits inside a rival's "reach."** I don't know what reach is (radius from his garrisons? his relays?), how far it extends, or how to push it back. It isn't drawn on the map that I can tell.
- Truce price fell 52 → 43 for 12 h as Hugo's garrison count fell (252 → 235). My guess is that the price scales with his strength or his winning streak. The suggested deal is ~1 day of income plus a food slot for 7 days, in exchange for 12 h of peace. A bad trade while losses cost me nothing.
- Population grew 22,675 → 31,182 since yesterday afternoon, but the Towns list says Growth 0.0/min. One of those numbers is wrong (or Growth is a snapshot, not a rate).
- Manpower: still 1,774 over cap, still unspendable on defence here. That's ~600 regen I'm wasting by sitting over cap.

**Confusion points:**
- **"Can't garrison inside another empire's reach"** is a rule I only found by trying, on the exact tiles I most need to defend. There's no reach overlay and no hint in the weak-tiles list. The list told me to fix a tile ("west: your ungarrisoned land") that the game then won't let me fix. Not recovered.
- Weak-tile chip: no visible response while the panel is open. The camera only moves once the panel is closed (5th session noting panels that cover the map they point at).
- Towns Growth 0.0/min vs. population +8.5k in ~20 h.
- Muster: no statement on whether a flag defends or can be captured from me. With Hugo's flag captured earlier, I assume it can be, so I won't risk it.
- The Diplomacy deal sheet won't wheel-scroll. I had to jump to elements.

**Almost-quit moments:** Mild. Losing land I'm *forbidden* to garrison is close to "rules you can only discover by losing". What keeps me here is that the core is untouched: garrisoned land holds, the town is safe, and income is exact.
**Delights:** 8th straight coin prediction. The Chronicle's 24 h card and the per-event lines are a perfect lunch briefing. The Integrity copy explains open sides precisely, and the garrison count let me prove which tiles fell. "Suggest deal" builds an acceptable offer for me and states the binding terms in plain words.
**Time to first meaningful action:** ~10 s (Chronicle). First decision ~90 s (trying to garrison (541,158)).
**Tech issues:** Load ~5 s. Viewport rescaled during load (harness). Integrity and Chronicle taps landed one screenshot late. The Manifest tap opened Towns (possibly harness). The deal sheet doesn't scroll with the wheel. No errors.
**Tap count (repetitive):** nothing over 10.
**Mood:** 6
**Open it again tomorrow?** Y. My economy and core are solid, but tonight I need to find out what "reach" is and how to push it back. If my own edge can never be garrisoned, then Hugo can nibble forever and the 1,774 manpower is dead weight. I'd rather research toward Forts or titanium than pay 41 coin for 12 h of peace.

## Day 2 · 16:30 · ~2 min (wall clock 16:44–16:46; budget 5)

Harness: viewport 375x667. The first screenshot gave 750x1334, the pane rescaled to 800x600 during load, and re-applying 667 after load held at 750x1334 for the rest. Renderer: 3D.

**Why I opened it:** Afternoon check-in between meetings. Check the coin prediction, see if Hugo hit again, and see what the red "1" on Diplomacy is.
**What I did:**
- Load: Coin **44**. Predicted 41 + 3.9 h × 43.1/day ≈ **48**. Off by 4 until the Chronicle explained it (below). Manpower 1,774 / 1,170, unchanged. Integrity 100%. Food 2.
- Chronicle, Last 24 h: +4 claimed, **−17 lost**, 0 towns lost, 6 built. "Hugo took 17 of your tiles · you took 4 · you held off 6 attacks". New: **16:40** "Hugo attacked 7 times: 1 repelled, 6 tiles lost · seized 1 of their tiles · **−4 coin raided from you**" (536,159). 48 − 4 = 44, so the prediction **reconciles exactly** (9th straight).
- Diplomacy: Requests · 1, Hugo, "Resource trade · offer received". Header now says "War · 241 garrisoned tiles · **you have 34**" (37 at lunch). Hugo's mood: "Cautious. Hugo is looking for peace: their armies are spent." Merchant trait. "−10 Our borders are contested."
- Offer: "Hugo pays 1 FOOD supply slot; you pay 4 coin lump sum. Supply lasts 7 days from acceptance."
- Before deciding I checked Economy (top-bar food). Coin 44, +43.1/day = Towns 27.5 + AFC 10.0 + Integrity 5.6. Food **8 / 10, 2 free**: Fish sites ×5 = +10; used by Manufactory ×5 = 5, Town support 4, Palisade 1, waived by upgrades −2. That adds up.
- **Declined** the trade: I already have spare food and nothing to spend it on, so 4 coin buys me nothing. (Also, he raided exactly 4 coin from me five minutes earlier.)
- Integrity: "+15% INCOME". "For **34 garrisoned tiles**…". Show weak tiles (8): worst is still (542,157), 3 open sides.

**What happened while I was away:** The Chronicle told me clearly: a raid at 16:40 cost 6 tiles and 4 coin. What it didn't say, and I only spotted through the Diplomacy header and Integrity, is that **3 of those 6 tiles were garrisoned** (37 → 34). No toast or push again.

**My running model:**
- Coin: 43.1/day, 9/9 predictions once raids are counted. Integrity's +5.6 = 15% of the 37.5 base, which reconciles. **Raids can now steal coin directly**, so my forecast has to subtract raids.
- **Model broken: garrisoned tiles do NOT always hold.** At lunch I had 37 garrisoned, all held through three raids. Today 3 fell. I don't know whether that's attack count (7 attacks this time), Hugo's strength, or which edge. The Chronicle doesn't say which lost tiles were garrisoned.
- Losing 3 garrisoned tiles still left Integrity at 100% and income at 43.1. So my income is still protected by the town, but my Integrity cushion is shrinking.
- Hugo's garrison count rose 235 → 241 since lunch while he says his "armies are spent." I can't tell if "spent" means his manpower or something else.
- Food: Economy says "2 free" but the deal sheet lists "Food · 1 spare". Same resource, two numbers. Possibly one is net of a pending supply, but nothing says so.

**Confusion points:**
- **Food 2 free (Economy) vs. 1 spare (Diplomacy deal sheet).** Unexplained, and I'm about to trade on that number. Not recovered.
- The Chronicle mentions "6 tiles lost" but not that some were garrisoned. I had to cross-check the garrison count myself.
- Hugo raids me, then offers to sell me food for exactly the coin he took. I can't tell whether accepting a trade affects the war (no statement either way).
- The Chronicle didn't open for the first 3 taps (or the screenshot lagged ~3 actions). Diplomacy "Decline" took one extra screenshot to show.

**Almost-quit moments:** Small one: seeing "you have 34". My one reliable defence rule ("garrison and it holds") just failed, and I learned it by losing. Core and income are still intact, so I'm staying.
**Delights:** 9th straight coin prediction, with the Chronicle giving me the exact −4 raid line that closes the gap. The Economy food breakdown adds up to the unit. Hugo's mood line ("armies are spent") is a useful hint that a cheap truce may be coming.
**Time to first meaningful action:** ~15 s (the Chronicle, after retries). First decision ~60 s (declining the trade).
**Tech issues:** Load ~5 s ("Securing session" spinner). Viewport rescaled during load (harness). The Chronicle needed 3 taps or the screenshot lagged (possibly harness). scroll_to in the deal sheet didn't move the view until the next screenshot. No errors, no 2D prompt.
**Tap count (repetitive):** nothing over 10.
**Mood:** 6
**Open it again tomorrow?** Y. Tonight's deep session: find out what makes a garrisoned tile fall, and whether Hugo's "spent armies" mean a cheap truce now. If garrisoning doesn't reliably hold and I can't garrison inside his reach, I have no counter, and that's the quit path.

## Day 2 · 21:00 · ~10 min (wall clock 21:14–21:24; budget 30)

Harness: viewport 375x667. The first screenshot gave 750x1334, the pane rescaled to 800x600 during load, and re-applying 667 after load held at 750x1334 for the rest. Renderer: 3D. I stopped early because my evening plan was done and the only thing left to buy is research, which needs 7 more coin.

**Why I opened it:** Deep evening session. Find out what makes garrisoned tiles fall, whether Hugo's "spent armies" means a cheap truce, and finally spend my over-cap manpower.
**What I did:**
- Load: Coin **52**. I predicted 44 + 4.5 h × 43.1/day ≈ 52.1. **Correct** (10th straight). Manpower 1,774 / 1,170. Integrity 100%, **34 garrisoned**. No garrisoned tile was lost since 16:30.
- Chronicle: 20:39 "Hugo attacked 4 times: 1 repelled, 3 tiles lost, seized 1". 20:39 "repelled 3, seized 3". 20:37 "Captured muster flag from Hugo, +0 manpower (**52 on flag, at cap**)". Being over cap wasted another 52.
- Weak tiles → (542,157) → map. The tile sheet's "Your garrisoned land" tooltip says garrisoned tiles are "defended", with no number. Build → Military → Fortify → Place → **Palisade** on (542,157): −30 manpower, −1 food, Dev 1/3, 1 min ✓. The Fortify card says "Forts stop failed attacks from costing the origin tile."
- Diplomacy → Hugo: "looking for peace: their armies are spent". Hugo has 112 coin and 6 spare food. Truce 24h → "Hugo would accept a 24h truce on these terms", **for nothing**. **Offered it, accepted.** Chronicle: "Truce with Hugo began · 24h · ends tomorrow 21:16".
- (541,155): Garrison is now enabled. **Garrison Many** on 2 tiles = 40 ✓ (a brown tile was refused: "Not your land").
- (541,158) still says "**Inside Hugo Reach ⓘ**" and Garrison is greyed. ⓘ: "Can't garrison inside another empire's reach." The truce doesn't lift it.
- Tested the reach rule: built a **Relay Beacon** on (541,156), 2 tiles away. 50 manpower, placement step with Confirm ✓. It shows "Active · Reach 5 tiles · Local vision +5". Re-checked (541,158): **still "Outside your reach" and still Inside Hugo Reach.** The new vision revealed Hugo's own beacons on his red tiles right next to my edge.
- Manifest: finally found **Reserve Custody Cadre** (Manpower branch, Tier I) → Ancillary Depot: +150 manpower cap, 150 manpower, 1 FOOD upkeep, "build from a town's Build tab". Tier I also has Hyperfeed (needs grain I don't have), Umbrite Rigging (War) and Aether Resonance.
- Town: Growth **+12.8/min**, 36,630 / 100,000, "City in ~4d". Built a **Farm Plot** (+1 FOOD, 150) and a **6th Manufactory** (150, +10 instant). That fills both plots. A "Server update in progress, reconnecting" banner covered the screen for ~1 min mid-build. The Farm Plot I'd tapped just before it went through once the game reconnected.
- Garrisoned (542,155) and (542,151) by hand (20 each). Those were the "your ungarrisoned land" sides listed for three weak tiles.
- End state: Coin **63**, **+46.0/day** (Towns 30.0, AFC 10.0, Integrity 6.0). Food 10/11. Manpower **~1,294** / 1,170. **38 garrisoned**, weak tiles 8 → 4. Truce has 24 h left.

**What happened while I was away:** The Chronicle told me about one more raid at 20:39 (3 tiles lost, 4 seized back) and a captured muster flag whose 52 manpower was thrown away because I'm over cap. I noticed on my own that the garrisoned count held at 34, so this time Hugo only took frontier. The 24h summary card still reads "+4 claimed / −17 lost", exactly what it said at 16:44, so tonight's raid never made it into the counters.

**My running model (and how it did):**
- Coin: 52 vs 52.1 (10th hit). After tonight's builds I predicted town coin = 10 × 1.5 × (1 + 0.6) + 6 = **30.0**, total = (30 + 10) × 1.15 = **46.0**. The game says **46.0** ✓. The Manufactory's +10 instant: 53 → 63 ✓.
- Integrity bonus is confirmed by the panel's own text: linear from −15% at 0% to +15% at 100% (so 0 at 50%), plus a growth effect of −10%…+10%. My Day 1 formula was right.
- Integrity geometry: 35 garrisoned × 4 = 140 = 22 open + 10 walls + 2 × 54 borders ✓. Blob 24, 100% threshold 30 (= 1.25 × blob) ✓.
- Manpower ledger tonight: 1,774 −30 palisade −20 (?) −40 Garrison Many −50 beacon −150 farm −150 manufactory −20 −20 = 1,294. **Every step reconciled except one −20** that happened on its own between the palisade and the truce. The garrison count went 34 → 35 at the same time, so it was an automatic garrison of (541,156). I don't know what triggered it.
- Food: Fish 10 + Farm 1 = 11. Used: Manufactory 6 + Town support 4 + Palisade 2 − waived 2 = 10 ✓.
- **Reach model, now broken:** The Day 1 tooltip says my reach is 3 tiles from towns and 5 from my beacons. A beacon 2 tiles away didn't make (541,158) reachable. Either Hugo's reach overrides mine, or reach is measured differently from what the tooltip says. I can't tell which from the screen.
- Truce price has dropped steadily: 52 → 43 → **0**, which tracks Hugo's mood ("armies are spent"). So it's mood-driven, not size-driven (his garrison count barely moved: 241 → 237).
- Next: Reserve Custody Cadre in ~3.7 h (70 coin at 46/day). But my town has no free plot for an Ancillary Depot, so the research may unlock something I can't place until the town becomes a City (~4 days).

**Confusion points:**
- **Food flashed 1 → −1 and Economy showed "11/10, Short 1"** right after the Palisade went in. The breakdown relabelled AFC as "Other +10.0/day", added a food line "Other 2", and the "Waived by upgrades −2" line disappeared. ~10 s later it was back to 9/10 with the waiver. A scary half-minute: a deficit I didn't cause, on the resource that gates my builds. Recovered.
- **Relay Beacon doesn't extend reach the way the rule text says.** It's Active, "Reach 5 tiles", 2 tiles from the target, and the target is still "Outside your reach". 50 manpower spent to learn the rule text is incomplete. No reach overlay, and nothing in the beacon's info says Hugo's reach wins. Not recovered.
- **"Inside Hugo Reach" still undefined** (3rd session asking). The tooltip only repeats the ban.
- The Chronicle's **24h counters didn't update** for the 20:39 raid (still +4/−17). "Held off 10 attacks" and "10 built" did update, so it's specifically claimed/lost that are stuck.
- Manifest said "+43.4/day" while the Economy said +43.1. Small, but two numbers for one thing.
- A garrison happened on its own (−20). It's still not in the Chronicle (5th session noting garrisons aren't logged).
- The floating charge-card button (0/2) sits on top of tile-sheet text and even the Build modal, hiding the first letters of tooltips and tile names.
- After "Build here", the town sheet reopens with the "Build Farm Plot · Place" bar still live, the same double-place trap as Day 1. I left it alone this time.
- Diplomacy layout jumped when Hugo's mood text loaded and my first truce tap missed (possibly harness timing).

**Almost-quit moments:** Mild, twice. (1) The food "Short 1" flash. A deficit I hadn't caused looked like the start of a starvation spiral, and it fixed itself 10 s later. (2) Spending 50 manpower on a beacon to test the reach rule and finding the rule text doesn't hold. That is "rules you can only discover by losing" on a small scale. What keeps me in: the core is untouched, garrisoned land held all day, income reconciled to the decimal, and the free truce gives me 24 h of breathing room.
**Delights:** A **free 24h truce**. The mood line ("armies are spent") told me exactly when to ask, and the deal screen said "Hugo would accept" before I committed. Income prediction **46.0 = 46.0**, to the decimal, after a multi-step build. The new placement flow ("Plot (539,155) · 1 more open · Build here", and the Relay Beacon's Confirm step) killed the double-place problem. Weak tiles went 8 → 4 for 80 manpower, and the list told me exactly which neighbour to garrison. The build queue survived a server update.
**Time to first meaningful action:** ~10 s (Chronicle, coin prediction). First deliberate action ~60 s (Palisade on the worst weak tile).
**Tech issues:** Load ~5 s; viewport rescaled during load (harness). **Server update / reconnect banner ~1 min** mid-session; the build I tapped just before it was kept. Food/Economy showed a wrong transient state for ~10 s after a build. Several taps landed one screenshot late (Integrity close, Diplomacy) and one `find`-ref tap only scrolled the sheet (possibly harness). No 2D prompt, no errors.
**Tap count (repetitive):** Garrisoning 4 tiles took ~3 taps each (find tile, tap, Garrison), ~12 taps total. Garrison Many would have been better, but I had to find each tile on a tilted 3D map first, because the weak-tile chips only move the camera after the panel is closed. Borderline. A "Garrison all fixable weak-tile neighbours" button would remove it.
**Mood:** 7
**Open it again tomorrow?** Y. Economy is +7% tonight, defence is the tidiest it's been, I have 24 h of peace, and research lands overnight. My open questions for tomorrow: what Hugo's reach actually is, and whether I can ever garrison my own south-east edge. If the truce ends and Hugo keeps nibbling tiles I'm forbidden to defend, that's my quit path.

## Day 3 · 09:30 · ~3 min (wall clock 09:44–09:47; budget 5)

Harness: viewport 375x667. The first screenshot gave 750x1334, the pane rescaled to 800x600 during load, and re-applying 667 after load held at 750x1334 for the rest. Renderer: 3D.

**Why I opened it:** Morning check. Verify the overnight coin prediction, make sure the truce held, and buy the Reserve Custody Cadre research I've been saving for.
**What I did:**
- Load: Coin **86**. Predicted 63 + 12.3 h × 46.0/day ≈ **86.6**. **Correct** (11th straight). Manpower 1,294 / 1,170. Integrity 100%. Food 1 free. Town 47k.
- Chronicle: nothing since last night's builds and the truce. Quiet night. Last-24h card: +3 claimed, −12 lost, 0 towns lost, 4 built, "held off 7 attacks".
- Diplomacy: truce **11h 32m** left (ends 21:16 ✓). Hugo 221 garrisoned (237 last night), "**you have 39**". Hugo's mood has flipped: "Cautious. Hugo feels they're winning and wants to keep fighting." He has 164 coin.
- Hugo's offer: "Hugo pays 2 FOOD supply slots; you pay 8 coin lump sum. Supply lasts 7 days." **Declined.** Temporary food that I'd build upkeep on is a 7-day cliff, and I wanted the coin for research.
- Manifest → Reserve Custody Cadre (Manpower, Tier I) → **Commission · 70 coin**. Instant: 86 → 16 ✓. Ancillary Depot unlocked.
- Towns: Bromhold 30.0 coin/day, **47,047 / 100,000**, Growth **+16.5/min**, Slots **0**. Town sheet: "City in ~3d". Manpower cap "+300, Base town · +100 per batch regen".
- Town Support → **Build Ancillary Depot** (150 manpower, 1 m, +150 cap + 10% of base, Upkeep 1 FOOD). The card did **not** say "No open build plot" (Farm Plot and Manufactory below it did). Tapped it → **Error: "No open build plot next to this town."**
- Integrity: "For **39 garrisoned tiles**…", weak tiles **3** (4 last night).

**What happened while I was away:** The game said: nothing, and that's accurate for raids. The truce held, no Chronicle events overnight. I noticed on my own that garrisons went 38 → 39 and weak tiles 4 → 3 with no log line. That's another automatic garrison, the 6th session I've seen garrisons go unlogged. Hugo's mood turned from "armies are spent" to "wants to keep fighting", and the truce ends tonight.

**My running model:**
- Coin: 46.0/day, 11/11 predictions. Research is paid instantly and up front (70 → done), and the Manifest's "Next" price is now 100.
- Population: 36,630 → 47,047 in ~12.3 h = ~14.1/min average, between last night's 12.8 and today's 16.5. **Reconciles.** At 16.5/min the remaining 52,953 takes ~2.2 days. The game says "~3d". Last night 63k left at 12.8/min was ~3.4 days and it said "~4d". So the estimate either rounds up or assumes growth slows. Either way City (and new plots) lands ~day 5–6.
- The Depot is blocked until City brings plots, so my **70 coin is parked for ~2–3 days**. Being over cap means manpower regen is wasted until then. My mistake, partly. I knew last night the plots were full, but the Depot card gave me no warning.
- Last-24h card: −12 lost. My own count of losses since 09:44 yesterday is 8 (12:40) + 6 (16:40) + 3 (20:39) = **17**. The card says 12. Doesn't reconcile (and last night it was stuck at −17 when it should have been higher). Either the window or the counting rule isn't what "last 24 hours" implies.
- Hugo's truce price tracks his mood. Tonight his mood says "wants to keep fighting", so I expect a renewal to be expensive and I've just spent down to 16 coin. Coin by 21:16 ≈ 16 + 11.5 h × 46/day ≈ **38**.

**Confusion points:**
- **Ancillary Depot card shows no "No open build plot" line**, while Farm Plot and Manufactory on the same list do. I found out only by tapping and getting an Error popup. Recovered in seconds, but I'd already paid 70 coin for research on the strength of that card.
- Manifest card said "**Next after this: 400 Coin**"; after commissioning, the header says "**Next 100 Coin**". Two prices for "next research". I can't plan coin on that.
- Last-24h "−12 lost" vs. my own 17.
- "City in ~3d" vs. my 2.2 d at the shown rate.
- Closing the Error popup with its X also closed the whole town sheet (possibly harness: tap passed through).
- Another unlogged automatic garrison (38 → 39).

**Almost-quit moments:** None. Mild sting at paying 70 coin for a building I can't place for days.
**Delights:** 11th straight coin prediction. Population growth reconciles across 12 hours. A quiet, truce-protected night: the Chronicle being empty actually reassured me. Research was instant and the coin deducted exactly.
**Time to first meaningful action:** ~10 s (coin check). First decision ~60 s (declining Hugo's food trade).
**Tech issues:** Load ~6 s ("Drawing your map… Step 5 of 5"). Viewport rescaled during load (harness). The Decline tap and the Manifest ref-tap showed their result one screenshot late (possibly harness). Manifest tree wheel-scroll moved diagonally. No errors, no 2D prompt.
**Tap count (repetitive):** nothing over 10.
**Mood:** 6
**Open it again tomorrow?** Y. Economy is flawless and the truce bought a quiet night, but the truce ends at 21:16 with Hugo "wanting to keep fighting" and me at 16 coin. Tonight decides it: if he resumes nibbling the edge I can't garrison, I'm on the quit path again.

## Day 3 · 13:00 · ~3 min (wall clock 13:14–13:17; budget 5)

Harness: viewport 375x667. The first screenshot gave 750x1334, the pane rescaled to 800x600 during load (same as this morning), and re-applying 667 held at 750x1334. Renderer: 3D.

**Why I opened it:** Lunch check-in. Verify the coin prediction, and find out what a truce renewal costs before tonight's 21:16 deadline.
**What I did:**
- Load: Coin **23**. Predicted 16 + 3.45 h × 46.0/day ≈ **22.6**. **Correct** (12th straight). Manpower 1,294 / 1,170 (still over cap). Integrity 100%, +15% income. Food 1. Bromhold **51k** (predicted 47,047 + 207 min × 16.5 ≈ 50.5k ✓).
- Chronicle: nothing new since last night's builds. Last-24h card: **+2 claimed, −6 lost**, 0 towns lost, 4 built, "held off 5 attacks".
- Diplomacy: truce **8h 2m** left (ends 21:16 ✓). Hugo 221 garrisoned, me 39. Mood unchanged: "Cautious. Hugo feels they're winning and wants to keep fighting." New lines for me: "**Merchant · Cheaper truces, gifts go further**" and "**−10 Our borders are contested**".
- Drafted Extend 24h. The preview said "Hugo would refuse: wants about **7 more coin**." Suggest deal → 7 coin → "Hugo would accept". **Sent. Accepted.** Coin 23 → 16 ✓. Truce now **32h 1m** (8h 1m + 24h ✓, ends Sat ~21:16).
- Integrity → weak tiles 3: (542,157) and (536,158) face rival land, and (540,158) has "east (your ungarrisoned land)". Tapped the chip, closed the panel, tapped the east neighbour (541,158): **Inside Hugo Reach, Garrison greyed out**. The ⓘ only says "Can't garrison inside another empire's reach."
- Noticed a checkbox on the tile sheet: "**Garrison towns, docks and the tiles around them automatically from now on**". It was unticked. Ticked it. No confirmation, no cost shown, and manpower stayed 1,294.

**What happened while I was away:** The game said: nothing, and that's right. A quiet morning under the truce, no new Chronicle lines, garrisons still 39, weak tiles still 3.

**My running model:**
- Coin: 46.0/day, 12/12. Truce price was 7 coin for 24 h, which is ~15% of a day's income. Hugo is a "Merchant", so truces come cheap even when he "wants to keep fighting". That contradicts my morning guess that a renewal would be expensive. Mood text ≠ price; the Merchant trait dominates. Good to know.
- Coin by tonight ≈ 16 + 8 h × 46/day ≈ **31**. Tomorrow morning (09:30) ≈ 16 + 20.2 h × 46/24 ≈ **55**.
- Last-24h card: −6 lost. My own count of losses since 13:14 yesterday is 6 (16:40) + 3 (20:39) = **9**. Card says 6. Third session in a row this card doesn't reconcile. My new hypothesis: the card counts *events* or *net per raid* differently. I still can't verify it, and the Chronicle lines don't give per-raid tile counts in one place.
- Auto-garrison: I've seen 6 unlogged automatic garrisons with this box **unticked**. So either something else garrisons for me, or the box's state isn't what's been running. Prediction for tonight: if the box works, garrisons will rise around Bromhold and manpower will drop below 1,294. I'll check.
- Reach: (541,158) is inside Hugo's reach while my Relay Beacon sits next to it. That's 4 sessions with no reach overlay and no number for Hugo's reach.

**Confusion points:**
- **Deal sheet layout jump**, again: Hugo's mood text loaded after I tapped and the sheet scrolled back to the top. My Extend 24h tap was lost ("Nothing in the deal yet"). Retried and it worked. Cost ~30 s.
- **Mood vs. price**: "wants to keep fighting" read as "truce will be dear", but it was 7 coin. The Merchant line explains it, but I only saw it on the second view.
- **"Inside Hugo Reach"** tooltip is still circular (4th session). I still can't see the reach or what decides it.
- **Auto-garrison checkbox**: no explanation of cost, range ("tiles around them" = how many?), or whether it already ran. Ticking gave no feedback at all.
- The 0/2 card button covers the first letters of the tile name ("G…LAND") and sat on Hugo's "TRUCE 8H 2M" in Diplomacy.
- Last-24h −6 vs. my 9.

**Almost-quit moments:** None. The reach wall annoys me, but the truce covers it until Saturday.
**Delights:** A **7-coin, 24-hour truce**. "Hugo would refuse: wants about 7 more coin" → "Suggest deal" → accepted is exactly the kind of transparent pricing I want. 32h 1m = 8h 1m + 24h, exact. 12th straight coin prediction. Population reconciles. And there's finally an automation checkbox for garrisons.
**Time to first meaningful action:** ~10 s (coin check). First decision ~90 s (sending the truce extension).
**Tech issues:** Load ~6 s. Viewport rescaled during load (harness). The first Diplomacy tap did nothing visible and the screen lagged one tap behind, so Diplomacy took 3 taps (possibly harness). The deal sheet jumped and swallowed one tap (probably game: late-loading mood text). Wheel-scroll on the deal sheet didn't move it (possibly harness). No errors, no 2D prompt.
**Tap count (repetitive):** nothing over 10. ~4 taps to reach a weak tile's neighbour (chip, close, Map, tap tile). The chip still doesn't close the panel.
**Mood:** 7
**Open it again tomorrow?** Y. The core is safe until Saturday evening for 7 coin, income is still flawless, and I've got two predictions to test tonight: coin ≈ 31 and whether the auto-garrison box actually does anything.
