# Dev — diary

## Day 1 · 20:21 · 18 min

*(Slot 19:38, moved up; played 20:21–20:39 wall clock. Phone viewport 375x500, because 375x667 got scaled down by the pane. The screenshot frame was 750x1000, which is correct.)*

**Why I opened it:** Day off, coffee in hand. Someone said it's a strategy game where you build up towns, so I wanted to see whether I could grow a nice little corner.

**What I did:**
- The map loaded straight in, very zoomed in, with a 16-step guide. Dragged the map and zoomed out. Read the "House Charges" card. One of my kept charges is a road joining two towns (Solyrharbor and Tazstrand Mast), which is exactly my kind of goal.
- Sent the free scout drone to explore. The guide said "Tap the marked town and Expand To it." It took me about 2 minutes and 5 or 6 taps to find the town tile, because the "MIRUNWARD" label and a big mountain mesh sit on top of it. Tapping near it gave me "Mountain", "Forest" or "Unexplored". Eventually expanded to Mirunward (10 manpower, ~11 s). The "Town captured" card is lovely.
- Garrisoned Mirunward and its food tiles, and ticked both "garrison automatically" boxes. Built the guide's Relay Beacon on a marked sand tile. Opened the manpower breakdown. Commissioned the Industrial Tooling Module (all 10 of my coins). Installed the Founding Concession AFC upgrade (first 3 towns +50% coin, −2 FOOD slots each).
- Mirunward: 1 Manufactory, 2 Farm Plots, and a 3rd Farm Plot queued as the session ended ("the only open plot").
- Activated a waystation, which revealed Tazadharbor (a coastal town). Expanded to it (9 tiles, 99 MP, ~79 s). Built a Farm Plot there and queued a Manufactory.
- Opened Empire Integrity (90%, +12% income) and "Show weak tiles". Garrisoned the gap next to my lonely beacon.
- Browsed the Manufactory and Reclamation Works structure cards. Stopped when every dev slot was busy and research needed 40 coin (I had 30, next ready "in 23h").

**State at end (for next session):** 2 towns.
- Mirunward: pop 15.4k/100k, ~+20 coin/day, "City in ~10d". Has 1 Manufactory and 2 Farm Plots, 3rd plot queued.
- Tazadharbor (coastal, +20% terrain): 23.4k, 18 coin/day, "City in ~6d". Has 1 Farm Plot, Manufactory queued.
- Empire: Food +2, Coin 30, Integrity 90%, manpower ~1,800/1,530 cap. Manifest 1/42. AFC upgrade 1/5.
- Want to rearrange: the beacon sitting out on the sand is ugly and costs me integrity. Next time I'll fill the land between the towns so it becomes one compact blob.

**Confusion points:**
- **Finding Mirunward (~2 min, recovered):** the label and a mountain mesh cover the town tile. Mis-taps returned "Mountain (270,106)", "Forest" and "Unexplored". The guide's "Show me" pans the camera but doesn't open the tile.
- **First Manufactory build:** tapping "Build Manufactory" in the town panel gave no placement step and no confirmation. The button just vanished. I later found it had been queued for (269,104) "when a development slot frees up", which I never saw on screen. My second and third Manufactories *did* get the plot-picker. Inconsistent.
- **Tracker "Build a Manufactory" suggestion:** tapping it only closed the tracker and recentred the map. Nothing started.
- **Garrison Many:** tapping two sand tiles next to my land did nothing (still "1 selected") and gave no reason.
- **Founding Concession:** "−2 FOOD slots each" reads like a penalty. Only the expanded text explains it means fewer food slots *needed*.
- **Reclamation Works card:** "Finite Concordance components… shipped to the Court… Imperial delivery". I skimmed it and still don't know if I want one.
- **Building management:** a Farm Plot only offers "Disable" and "Abandon Territory (town)". No upgrade, no move, no plain demolish (the Relay Beacon did have "Remove"). I couldn't see how to rearrange a town once it's built.
- **Integrity:** it dropped 100 → 90% during the tutorial with no explanation until I tapped it. The panel is great once found.
- **AFC tab badge:** still showed "1" after I installed the upgrade, and tapping the AFC tab did nothing. I had to use the "1 upgrade ready" bubble on the map.

**Almost-quit moments:** Around minute 3, hunting for the marked town under a mountain and label. A tutorial that can't show me the thing it's asking me to tap is a bad first impression. I stayed because the "Town captured" card and the placement plots won me back.

**Delights:**
- Structure cards list cost, upkeep, build time, *removal time* and placement rules. That's real planning info.
- The Farm Plot / Manufactory plot picker ("tap another glowing plot to move it, 2 more open") is exactly what I want. It shows the slot ring around a town.
- The Empire Integrity panel says "grow into one fat blob" and gives me a weak-tiles list that jumps to the tile. That's a city builder's compactness puzzle, and I love it.
- The Garrison Many multi-select and the auto-garrison checkboxes.
- Zoomed in, Tazadharbor looks like a proper little walled town with buildings and crops. Watching a farm appear is satisfying.
- Nobody bothered me. I didn't see a rival, and "Contest and Diplomacy are explained when you first meet another House."

**Time to first meaningful action:** ~150 s. The town capture came after the drone, the guide and the hunt for the tile. A scout drone at ~40 s was the first thing I actually did.

**Tech issues:**
- **Viewport:** 375x667 was scaled to fit (frame 800x600), so I played at 375x500.
- **Small-height layout breakage:**
  - The town panel's coin stat ("+18/day") is clipped under the Build section.
  - The Manifest tree area is only ~110 px tall. I couldn't scroll or drag it to browse other branches, and the map label shows through behind it.
  - The map/search overlay briefly drew its text on top of the HUD.
  - The floating "0/2" House Charges button covers sheet titles and the "Garrison" action on several tile sheets.
- **Layout shifts causing mis-taps (possibly harness):**
  - The AFC sheet grew a "Send scout drone" button and my "Modules" tap hit BUILD.
  - A tile sheet refreshed and my "Build" tap hit "Build Relay Beacon" (I cancelled it).
  - The top-left Dev/Next pill changes width, so a tap meant for the tracker selected a map tile.
  - Closing a scout report also ate my "Build here" tap and opened Diplomacy instead.
  - Several first taps on bottom tabs after a scroll were ignored and needed a retry (possibly harness).
- **Popups:** scout-report popups land on top of an open build-placement view.
- **3D:** the mountain mesh east of Mirunward is huge and visually swallows the town centre. Town labels sit on top of support plots and build timers.
- Loading was fine (~5 s "Securing session"). I got no low-FPS prompt.

**Mood:** 6

**Open it again tomorrow?** Y. Both towns say "City in ~6–10d" and I want to see whether they visibly grow and whether a second Manufactory stacks. But if all I can do each day is one farm and one manufactory per town, with nothing to upgrade or rearrange, the building depth won't hold me.
