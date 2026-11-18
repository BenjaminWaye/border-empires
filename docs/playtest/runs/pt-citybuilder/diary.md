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
