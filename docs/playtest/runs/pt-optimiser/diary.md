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
