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

## Day 2 · 17:11 · 17 min

*(Slot 17:00, played 17:11–17:28 wall clock. I stopped early with 13 minutes of budget left because there was nothing more to build. Phone viewport 375x500: 375x667 gave a correct 750x1334 frame on the loading screen, then switched to 800x600 once the map loaded. At 375x500 the screenshot frame was 750x1000, which is correct.)*

**Why I opened it:** Home early. I wanted to see whether my two towns had grown and whether a second Manufactory stacks.

**What I did:**
- On load, Alden offered a 12h truce. Accepted it. The banner just disappeared with no toast; Diplomacy later confirmed "Truce 11h 57m".
- Towns list: both towns had clearly grown. Built a 2nd Manufactory in Mirunward ("the only open plot"). In Tazadharbor I built a Farm Plot and then a Manufactory. Both towns now show 0 slots.
- Manifest: commissioned Hyperfeed Seedstock (40 coin). It unlocks the Hydrogarden ("build on a garrisoned grain tile", +2 FOOD slot). Found 3 garrisoned grain tiles next to Mirunward by tapping crop fields and built a Hydrogarden on each.
- Diplomacy: Alden offered 2 FOOD supply slots for 7 days for 8 coin. Accepted.
- Integrity panel: 13 weak tiles. Used Garrison Many twice on my own ungarrisoned land. Integrity stayed at 90% with 13 weak tiles, because each tile I garrisoned became a new weak edge.
- The road charge is out in the fog, far east. Not pursuing it.
- Scout drone found a cluster of 8 grain tiles NE of Tazadharbor. Expanded a path to it. Learned about reach the hard way: the path tiles were "Beyond your reach" (3 from towns, 5 from beacons). Built a Relay Beacon at the edge of Tazadharbor's reach; its placement preview showed the reach grid. That pulled a big block into my land. Garrisoned one grain tile and built a Hydrogarden there (4 Hydrogardens total).
- The grain patch borders a hostile "Planetary Defense" force. Then I found a muster plus a "queued attack" on my grain tile that I never meant to start, and cancelled it. Chronicle: "Lost 6 tiles to Planetary Defense". Tazadharbor: "City growth paused (nearby war, resumes in ~60m)".
- Filled one sand tile between my towns. The next one is sea, so they can't join straight across.
- Opened the Economy panel by tapping coin. Tapped the yellow block next to Mirunward: it's Alden's land (538 tiles vs my ~33). Stopped.

**What happened while I was away:**
- The game told me: Chronicle "last 24h: +12 claimed, 0 lost, 14 built", plus the truce offer from Alden.
- What I noticed:
  - Tazadharbor grew from 23.4k to 38.4k ("City in ~3d", was ~6d).
  - Mirunward grew from 15.4k to 25.4k ("City in ~5d", was ~10d).
  - Coin went from 30 to 79.
  - Real, visible growth. The queued Manufactory had finished.
  - The "Your House has handed you 3 sealed charges. Keep 2." toast is still showing even though I kept 2 yesterday.

**State at end (for next session):** 2 towns + new eastern block.
- Tazadharbor: 38.6k, 1 Farm Plot + 1 Manufactory from Day 1, plus 1 Farm Plot + 1 Manufactory added today. 0 slots. Growth PAUSED ~60m (war). New Relay Beacon at (263,90). Owns a block reaching the grain patch, with a Hydrogarden at (268,88).
- Mirunward: 25.4k, 2 Manufactories, 3 Farm Plots, 0 slots. 3 Hydrogardens on grain at (268,105), (268,107) and (268,108).
- Economy: coin 49 at +62.8/day, no upkeep. Food 9/23 used (14 free). Manpower 543/1,530. Research: next is 70 coin, 2/42 done.
- Neighbours: Alden (538 tiles) borders Mirunward; the truce ends tomorrow 05:12. Planetary Defense sits NE of Tazadharbor and has already taken 6 tiles.
- Want to rearrange: 14 spare food and nowhere to put it. I need more plots, a 3rd town, or a way to upgrade the ones I have. The lonely SE beacon turns out to give "Reach 5 tiles", so it stays.

**Confusion points:**
- **Accidental attack (big):** I never chose to attack. When I tapped the hostile tile, its sheet grew between frames ("Odds 100%" appeared) and my Close tap missed twice. Later my grain tile had "Muster 26/153", "Cancel Queued Attack" and "Combat reports". Either a mis-tap hit "Launch Attack" (possibly harness) or expanding/garrisoning next to them started it. Either way, the town got "nearby war" and growth paused for 60 min. Recovered only by noticing "Cancel Queued Attack".
- **Reach:** the Expand button happily claimed a 5-tile path that was "Beyond your reach" (claim only, no garrison or build). There was no warning until I tapped a path tile and found the ⓘ. That cost me ~2 min. The reach rule itself is clear once read.
- **Expanded land invisible:** after the first expand, the new path tiles had no white border and looked like neutral grey. I couldn't tell what I owned until the beacon redrew the border.
- **Fog swallowed my target:** the grain cluster I'd scouted vanished back into fog while I was expanding toward it.
- **Garrison Many:** 5 taps gave only 3 selected; the 2nd batch spent 40 MP rather than 60. No reason was shown for the skipped tiles (same as Day 1).
- **Integrity whack-a-mole:** "New empires keep at least 90% until 50 garrisoned tiles" means my compacting work can't move the number yet. The weak-tile count stayed at 13 because fixed tiles were replaced by new edges.
- **"Being captured"** on my own grain tile. I couldn't tell if that was me capturing or them.
- **Planetary Defense tooltip:** it popped up when I tapped a grain tile, and the big floating "Expand To" button was drawn over the top of it.
- **Hidden grain:** grain tiles and plain land look the same until tapped. The wheat badges helped once I guessed they meant grain.
- **Hydrogarden card:** offered no placement preview. The Relay Beacon placement did show a reach grid, which was great.
- **Wrong taps opening the wrong thing:**
  - Tapping the fire icon by Tazadharbor planned a drone flight into fog instead of explaining the fire.
  - Chronicle "Show" opened a tile sheet on top of the Chronicle instead of the map.

**Almost-quit moments:** At ~17:26, seeing "City growth paused (nearby war)" and "Lost 6 tiles to Planetary Defense" minutes after I'd spent my session lovingly building Hydrogardens. I didn't want a fight and still ended up in one. It wasn't a full wipe (only fresh frontier tiles), so not a quit, but it hit right where my quit trigger is. Then I found that Alden's 538-tile realm touches Mirunward, with the truce ending overnight.

**Delights:**
- Visible overnight growth in both towns and "City in ~3d" for Tazadharbor. That's my reason to come back.
- The Hyperfeed Seedstock → Hydrogarden unlock. A new building type that slots onto grain tiles is real building depth. Four of them took food from +2 to +16.
- The Economy panel (tap coin) lists every food source and sink by building type. It's the inputs → outputs view I've been asking for.
- The Relay Beacon placement shows the reach grid before confirming. Exactly the planning preview I want everywhere.
- The town panel says "✓ Queued" after Build, and "Place another".
- Mirunward up close with crop strips and domes looks like a working farm town. The new grain patch's striped fields look lovely.
- Chronicle's "Since you left" box and 24h summary.

**Time to first meaningful action:** ~20 s. Accepted the truce on load; first build (Manufactory) about 60 s in.

**Tech issues:**
- **Viewport:** 375x667 → 800x600 frame after the map loaded, so I played at 375x500. The load took ~15 s ("Drawing your map").
- **Explore pill covering content:** the floating Explore button covers part of every panel:
  - the Towns list coin/day for Mirunward;
  - the Manifest detail text;
  - the Integrity "Show weak tiles" button and first chip;
  - the House Charges "Kept" button;
  - the Diplomacy trade terms.
- **Charges button covering actions:** the floating charges button (0/2) still covers the plain "Garrison" action on frontier tile sheets.
- **Alden deal card:** only ~80 px tall inside Diplomacy. I had to read the trade terms in tiny scroll slices.
- **House Charges:** scrolling far down showed a blank panel.
- **Sheets that change height:** tile sheets change height after opening (adding "Garrison" rows or "Odds 100%"). My X taps then landed on the map and selected another tile. This happened 3 times (possibly harness, but the sheet clearly grows after it first draws).
- **Ignored first taps (possibly harness):**
  - the first tap on the Infrastructure build tab;
  - the first tap on the weak-tile chip;
  - the first X on a tile sheet.
- **Integrity chip:** jumping to a weak tile happens behind the panel, so you can't see it until you close the panel.
- **Stale toast:** the "3 sealed charges, keep 2" toast is still on screen from Day 1.
- No low-FPS prompt.

**Mood:** 6. Building depth went up a lot today: Hydrogardens, the economy sheet and the beacon preview are the good stuff. But my evening ended with an unwanted war that paused my best town, plus the discovery that a giant neighbour sits on my doorstep.

**Open it again tomorrow?** Y, nervously. Tazadharbor is "City in ~3d" and I want to see what a City unlocks, and whether the Hydrogardens make the towns visibly bigger. If Alden or the Defense force eats my farms after the truce ends overnight, that's my quit trigger.
