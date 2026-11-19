# Dev — diary

## Day 1 · 09:29 · 12 min

Harness: phone viewport 375x667 (screenshot frame 750x1334 confirmed). Wall clock 09:29–09:41. The browser lagged 1–3 actions behind the whole session, so it felt more like 25 minutes.

**Why I opened it:** Day off, coffee, and someone said this one has buildings and towns that grow. I wanted to see if it gives me a corner to tend.

**What I did:**
- Founded "Devhaven Works" (grey). Dismissed a "House charges arrived — keep 2 of 3 by Thu" popup that meant nothing to me yet.
- Tapped my big starting building (Automated Fabrication Complex). Looked at Details (only terrain modifiers), Modules (8 empty sockets, "no other unlocked modules") and AFC upgrades ("None ready").
- Towns tab: 0 towns. Manifest tab: commissioned Hyperfeed Seedstock (10 coin, all my coin), which unlocks the Hydrogarden.
- AFC upgrade tier I unlocked. Installed **Founding Concession** (first 3 towns +50% coin, −2 FOOD slots each).
- Built 2 Hydrogardens on my garrisoned grain tiles. The Build menu tells you what it does, its manpower cost and its time before you place it.
- Guide: scouted with the drone (first flight found only a waystation and grain), scouted again, found the town **Merrymerrymintworks** right next door, used Expand To, then garrisoned it.
- Built 3 more Hydrogardens (2 beside the town, 1 beside the first pair). 4 are done, 1 grain tile is stuck (see below).
- Finished the guide (manpower gauge, Chronicle). Expanded 1 tile north of the town. Checked the Manufactory card and a finished Hydrogarden's options (Disable / Remove).
- Stopped: 0 coin, the next Manifest item costs 40, my build slots were empty and there was nothing else to place.

**Base status (for next time):**
- AFC at (577,300). Hydrogardens at (574,300), (575,300), (573,301), (568,300), (567,300). (573,300) is still a plain farm because it's stuck.
- Town Merrymerrymintworks (570,300): pop 24,832 / 100,000, growth +10.3/min, "City in ~6d", +10 coin/day, 8 support plots around it (icons, no idea what they mean yet).
- Food 13, coin 0, Integrity 100 → 90% after I took the town (not explained), manpower 2,298 / cap 1,170 (over cap).
- Layout complaint: the base is a one-tile-wide strip running west to east (town … farms … AFC). It looks like a road, not a heartland. Next time I want to fill the rows north and south of it.

**Confusion points:**
- **Stuck tile.** I used Build Hydrogarden on (573,300) while it showed "Beyond your reach", because the button was lit and the main action. It failed with a raw "Error OUT_OF_REACH: tile is outside your reach". After the town extended my reach, every try gives "Build already queued for this tile", but Dev shows 0/3 and the Tracker shows no build. Tried 3 times over ~6 minutes and it never recovered. For a city builder a tile I can never build on is the worst kind of bug.
- **Reach rules contradict each other.** The "Beyond your reach" text says the land within 3 tiles of a town is in reach. A tundra tile 2 tiles from my garrisoned town still said beyond reach. The Build Hydrogarden button stays active on out-of-reach tiles, which is what caused the stuck tile.
- **Taps spent manpower without asking.** 3 times a "1 queued · Expand…" chip showed up and a tile got claimed (573,300 → fine, 573,296 and 566,298 → never chosen). Sometimes a neutral tile shows an "Expand To" confirm, sometimes it doesn't. Possibly harness: the screen lag could have put my tap on a tile under a closing panel. But no confirm means no undo, and I couldn't tell which tile had been claimed.
- **AFC upgrade list changed.** The preview list I read first (Frontier Doctrine, Dwarf Kingdom, Mercantile Charter, Clockwork Stipend…) wasn't what I got to pick from when tier I unlocked (Pacification Routines, Citadel Reserves, Founding Concession, Envoy Accreditation…). I'd planned around Mercantile Charter.
- **Stacked panels.** On the town screen a Build list sits on top of the town stats and hides them (Food upkeep and Build plots were cut off). It wouldn't scroll away and had no close button. Modules covered the Campaign Loadout panel the same way.
- **Support plots around the town.** The 8 tiles show + and × icons, but tapping one only opens the town panel again. I couldn't find what they're for or what I can put there. That's exactly the planning info I want.
- **No economic buildings until 40 coin.** At ~10–11 coin/day that's roughly 4 days before I can place a Manufactory. The Manufactory card is good, though: +10 coin on completion, +1/day, +10% town coin per copy.
- Small things: tooltips ("Unexplored — terrain unknown", "Fogged — showing last known data") sit on top of the tile title. The "Commission · 40 Coin" button sits on top of the "No requirements / Next after this: 70 Coin" text. "Captured … 24822 population remaining" is odd wording. The guide says "Guide complete" at 14/16.

**Almost-quit moments:** Mild one at the stuck tile, when a tile I own refused builds forever with a message that contradicts the Tracker. Not a quit, but if it's still stuck on Day 2 I'll be annoyed.

**Delights:**
- The Hydrogarden green domes look lovely next to the plain farms. That's visible upgrading.
- The building cards (Manufactory with a 3D model and modifiers) and the Build menu's "+2 FOOD slots · 100 m.p. · 1m" line are the planning info I want.
- The Town Captured card (population, coin, manpower cap/regen, "Coin production begins once garrisoned").
- The Manpower panel breaks the cap down by source.
- The Chronicle's "Since you left / Last 24 hours" will be great for checking growth between sessions.
- Nobody bothered me. I didn't meet another empire, and the guide parks Contest and Diplomacy until I do.

**Time to first meaningful action:** ~2–3 min (commissioning Hyperfeed Seedstock in the Manifest). First thing I *placed* on the map: ~4 min (first Hydrogarden).

**Tech issues:**
- Load about 20 s ("Securing session… Step 5 of 5", then "Entering the sector… Joining" for ~10 s). The "Entering the sector" box isn't centred (right margin smaller).
- Viewport emulation dropped once during load (frame went to 800x600), possibly harness. I re-applied 375x667 and it stayed.
- Constant 1–3 action display lag (test browser). Several taps seemed to land on stale positions, possibly harness.
- Raw error code shown to the player (`OUT_OF_REACH`). Ghost "build already queued" state on (573,300).
- No offer to switch to 2D appeared.

**Mood:** 6
**Open it again tomorrow?** Y. I want to see whether the town grew, whether the stuck tile cleared and whether I've got anywhere near 40 coin. But if Day 2 is also "nothing to place until you have coin", building depth will start to feel thin.

## Day 2 · 17:14 · 10 min

Harness: phone viewport 375x667 (screenshot frame 750x1334 confirmed). Wall clock 17:14–17:24. The emulation dropped to 800x600 once during load again (possibly harness); re-applied and it held. Constant 1-action screen lag, so it felt like ~20 minutes.

**Why I opened it:** Home early. I wanted to see if the town grew, if the stuck tile cleared and if I'm near 40 coin for the Manufactory.

**What I did:**
- Chronicle → Towns → town panel to see what changed overnight.
- Discovered the town's **Farm Plot** (Town Support tab: 150 manpower, 1m, +1 FOOD slot, no coin). Built one on every support plot: south row (569/570/571,301), then north-west, north-east, east, west and finally the north plot (569–571,299 and 569/571,300). All 8 done. The town now sits in a neat 3×3 ring of octagonal farm plots joined to it by little roads.
- Tried the stuck tile (573,300) again: **Build Hydrogarden worked this time**, and it's a dome now.
- Economy panel (tap coin): +28 coin/day (Towns 15, AFC 10, Integrity 3), no upkeep. Food 26 free.
- Manifest: Industrial Tooling (Manufactory) still 40 coin. AFC: nothing ready.
- Opened the "0/2" card icon = **House Charges** (secret season goals). Tried "Show on map" for the road charge.
- After the ring was full, the town Build list suddenly showed **Census Hall**. Upgraded one Farm Plot to a **Hydrogarden Plot** (80 m.p., +3 FOOD slots, blue pools).
- Opened **Empire Integrity**: it scores compactness (open sides). Used "Show weak tiles" and **Garrison Many** to fill the forest gap (572,300 / 572,301) between the town square and the east domes. Integrity 90 → 91%, weak tiles 14 → 12, "+12% income".
- Expanded to grain (566,300) west of my domes for 10 m.p. It turned out to be beyond reach, so I can't build on it.
- Stopped: 2 coin, every plot used, nothing else to place.

**What happened while I was away:**
- Game told me: Chronicle "Last 24 hours: +0 claimed, 0 built, no activity". No "since you left" summary.
- What I noticed: the town went from 24.8k → **53.2k** pop, growth +10.3 → +22/min, "City in ~2d", +10 → **+15 coin/day**. That's real visible growth and it made me happy.
- But coin is **2**, the same as when I left (I left with 0, and I'm earning ~20–28/day). Nothing tells me where a day's coin went. Either it didn't accrue or something took it; no log either way.
- The House Charge "keep 2 of 3 by Thu" deadline passed while I was away. The game kept two for me and marked **"Seat of Merrymerrymintworks — grow it to a City" as Not kept**. That's the one goal I'm actually on track for (City in ~2 days), and it was dropped without me choosing.

**Base status (for next time):**
- Town Merrymerrymintworks (570,300): 53.4k / 100k, +22/min, City in ~2d, +15 coin/day, Food upkeep 4, build plots 8/8 used.
- Ring: Farm Plots on (569,299) (570,299) (571,299) (569,300) (571,300) (569,301) (571,301); **Hydrogarden Plot** on (570,301).
- East strip: Hydrogardens (573,300) [the former stuck tile], (573,301), (574,300), (575,300); AFC (577,300). Garrisoned forest gap (572,300), (572,301).
- West strip: Hydrogardens (567,300), (568,300). Claimed but out of reach: grain (566,300).
- Coin 2 (+28/day), Food 26 free, manpower 868 / 1,170, Integrity 91%.
- Rearrange wish: I'd swap one Farm Plot for a Census Hall if I could demolish (see below). Next: fill the north row so the block becomes a fat rectangle.

**Confusion points:**
- **Census Hall appears only once the plots are full.** While plots were free, Town Support showed just "Farm Plot · 1". The moment the 8th plot was placed, it showed "Town Support · 2" with Census Hall ("No open build plot next to this town"). If I'd seen it first I'd have reserved a plot. A Farm Plot can only be **Disabled**, not removed (Day 1's Hydrogarden had Remove), so I can't free one up. For a planner this is the worst kind of surprise. Not recovered.
- **Coin didn't accumulate** overnight (see above). Stuck on it ~2 min; no explanation found.
- **House Charges auto-picked against me.** The deadline popup on Day 1 didn't make it clear that ignoring it means the game picks for you. No way to re-pick.
- **"Show on map" for the road charge** jumped the camera into blank fog with a faint orange line. No town markers, no idea where it sits relative to me. The overview map (magnifier) doesn't show the charge route either. ~1 min, gave up.
- **Expand To doesn't warn about reach.** It let me claim (566,300) for 10 m.p. without saying I'd be unable to garrison or build there. The Build list does now say "Outside your reach" instead of letting me queue a broken build, which is a real fix from Day 1.
- **Town label covers the north support plot.** Two taps landed on the tile beyond it (570,298 / 571,298); the third, aimed at a sliver of the plot's corner bracket, worked.
- **Plain tiles only offer military.** On plains/sand the big gold button is "Build Relay Beacon" and Build ▸ lists only Fortify. Nothing economic for ordinary land.
- Food: I'm at 26 spare FOOD slots and nothing uses them. Farm Plots and the Hydrogarden Plot upgrade were mostly for looks; I couldn't see an economic reason to build them.
- The floating "0/2" cards icon draws over the town panel's BUILD heading and over the dimmed Build sheet.
- The town panel's stats behind the Build list *can* scroll (Day 1 complaint), but it lagged so much I thought it couldn't.

**Almost-quit moments:** Mild one at the Census Hall reveal. I'd just "completed" my town ring and was immediately told I'd used the plots for the wrong thing, with no demolish. Not a quit, because the Integrity puzzle afterwards won me back.

**Delights:**
- The stuck tile is fixed and wears a dome now.
- The 3×3 ring of farm plots with roads to the town centre is the first time my corner *looks* like a settlement. Clearly visible progress.
- Town growth numbers doubled overnight, and "City in ~2d" gives me something to come back for.
- **Empire Integrity** is a great system for me: "grow into one fat blob", a list of weak tiles with which sides are open, and income tied to it. Garrison Many with a running manpower total is a proper planning tool. Filling one gap and seeing 90 → 91% / 14 → 12 felt like optimising a road network.
- Build confirm step ("Build on (x, y)") means no more accidental spends from build taps.
- Economy panel breaks coin and food down by source.
- Still nobody bothering me. 37 empires not met.

**Time to first meaningful action:** ~2 min (first Farm Plot queued after reading Chronicle and Towns).

**Tech issues:**
- Load ~10 s. Viewport emulation dropped to 800x600 during load (possibly harness, same as Day 1).
- Constant ~1-action screenshot lag; several "nothing happened" moments resolved on the next screenshot (possibly harness).
- After confirming the first Farm Plot, the panel jumped back to the town tile and offered "Place". Unclear whether the build had queued until I checked the map.
- No 2D-switch offer appeared.

**Mood:** 6
**Open it again tomorrow?** Y. The town should be close to City tier, I'll have ~50 coin for the Manufactory, and I want to keep tightening Integrity. But building depth still feels thin: one usable building per tile type, nothing to spend food on, and a planning trap with no demolish.
