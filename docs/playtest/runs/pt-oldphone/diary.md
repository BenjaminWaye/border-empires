# Gerald — diary

## Day 1 · 14:20 · 15 min

**Why I opened it:** Morning coffee (well, afternoon today); a slow map game about borders sounded right up a surveyor's street.
**What I did:**
- Named my nation "Surveyors of Dunmore", picked blue (the safest colour for my eyes), tapped Enter the map.
- Dismissed the "you're on the 2D map" note, tapped my base (opened a "Modules" sockets screen I didn't understand), closed it, tapped Send scout drone.
- Opened the guide (?) and followed it: dragged the map, zoomed out, "Show me", tapped the mark, GO. Drone came back: +218 tiles, 2 waystations.
- Second drone flight to the marked spot: found a town (Silvale Sanctum). Tapped it, Expand To (9 tiles, 90 manpower, ~83 s).
- Tapped the manpower circle (5,484 / 870 "over cap", spend to refill) and the Manifest; commissioned Hyperfeed Seedstock for my only 10 coin.
- "Server update in progress — reconnecting" banner for about a minute and a half; then "Town captured" card. Garrison now.
- AFC upgrade ready: picked Founding Concession (+50% coin on first 3 towns, fewer food slots).
- Food went to -4 / -2. Guide said "no food nearby", sent a third drone.
- Towns tab → opened Silvale Sanctum → **game crashed** ("Border Empires hit a problem loading"). Reloaded.
- Opened Silvale again (worked this time), built two Farm Plots. Clear and pleasant.
- Third drone found Aelharbor Sanctum; Expand To from the Chronicle "Show" button; captured it, garrisoned.
- Read Empire Integrity (dropping 100% → 78% as I expanded); read Settings (no text-size or colour-blind option; confirms "Currently: 2D map").
- Fourth drone report: +216 tiles, 1 town, 1 Empire, 45 defense. Couldn't find the empire on the map.
- Aelharbor showed a red-slashed wheat (starving). Towns tab → opened Aelharbor → **crashed again**, same message. Quit for the day.
**What happened while I was away:** n/a (Day 1)
**Confusion points:**
- Tapping my base opened "Modules · 0/8 sockets · AFC upgrades" straight away, with the base's own sheet ghosting behind it. Expected a simple "this is your base" card. ~20 s, recovered by closing.
- "5,484 Capacity 870 over cap" on the big circle: a number bigger than its cap reads like an error. The panel explained it ("over cap · spend to refill") but I had to go looking. ~15 s.
- The guide's marked spot sat *under* the guide card itself; I had to minimise the card to tap it. My minimise tap then landed on a forest tile instead (screen moved). ~30 s.
- Two towns captured, but Food stayed at -2/-4 and Aelharbor says "Unfed", 0 coin. The guide said "no food nearby" and the drones didn't find any grain/fish I could see. I don't know how to feed the second town. Not recovered.
- Tapping the red-slashed wheat badge over Aelharbor didn't open the town — the tap fell through to the fog and started a drone target (twice). Expected the badge to open the town.
- Drone report said it found "1 Empire"; tapping "Empire" moved the camera but I saw no rival land. Not recovered.
- Dev counter read 0/3, then 2/3, then 3/3 while farm plots and garrisons ran; fine once I opened it.
**Almost-quit moments:**
- 14:30 first crash opening my first town from the Towns list. Gave it one more try.
- 14:35 second crash, same route, second town. Quit. (Profile quit trigger: crashes.)
**Delights:**
- Drone flight animation with "Back in 40s" and the report chip (+218 tiles) — satisfying, calm pace.
- "Town captured" card: big, readable, clear numbers, two obvious buttons.
- Farm Plot placement: glowing plots, "tap another glowing plot to move it", big Build here button. Exactly my kind of screen.
- Empire Integrity explanation: "Grow into one fat blob, not long thin lines." A surveyor's rule; I liked that.
- Chronicle "Since you last looked: Gained 9 tiles and 1 town" after reload.
- Player tokens on the Ranks screen use initials (SU, AL, RO, B), not just colour. Good for my eyes.
- The town survey flavour ("Signs of Umbrite nearby") is nice.
**Time to first meaningful action:** ~90 s from the map appearing to sending the first scout drone (most of it was closing the 2D notice and the surprise Modules screen).
**Tech issues:**
- **2D map: yes, it loaded and stayed 2D** all session (flat top-down tiles; Settings → Gameplay says "Currently: 2D map"). Loaded in ~5 s after Enter the map. No stutter while panning.
- Phone size used: 375x580 (the 375x667 frame got scaled by the pane, so I shrank the height; frame verified 750x1160).
- **Crash, twice, reproducible-ish:** Towns tab → tap a town row → full-screen "Border Empires hit a problem loading … Failed to execute 'arc' on 'CanvasRenderingContext2D': The radius provided (-66.5) is negative." Second time radius was -22.32 (Aelharbor). Happened on the first open of each newly captured town; the second open of Silvale after reload worked. The two crashes were on different client builds (a server/client update happened mid-session), so it survived the update.
- "Server update in progress — reconnecting automatically" banner for ~1.5 min at ~14:26; its text also bled through on top of the Manifest header. Several WebSocket failures in the console during that window.
- Layout overlaps at phone size: the floating **Explore** button sits on top of panel text in Manifest (item description), AFC upgrades, Ranks and Settings; town name on the tile sheet collides with the "Fogged — showing last known data" badge and the charges button; the "!" pin overlaps the town name label on the map ("SILVALE SA!TUM"); in the town page the Build section overlaps the Coin card (cut-off "Fed…" line with ghost text behind).
- Tile-sheet "Show" from the Chronicle opened the tile sheet on top of the Chronicle instead of going to the map.
- Twice the browser pane dropped my phone size back to desktop mid-session (possibly harness); after re-setting it the game kept the desktop layout squeezed into the phone frame until I reloaded (game doesn't re-layout on resize — would matter on rotate).
- Two mis-taps where the camera moved between my look and my tap (guide minimise → forest tile; town badge → fog drone target). Marked possibly harness, but the badge one repeated on a still screen, so the badge really isn't tappable.
- **Readability:** body text in panels (manifest descriptions, AFC upgrade lines, "Commissioned/Available/Locked" legend, tracker sub-lines, coordinates) is about 11–13 px; with my phone's large-text setting I'd have to zoom → too small. No in-game text-size option. Headings, the town-captured card and Build buttons are fine.
- **Colour (deuteranopia check):** my land vs unclaimed reads by brightness and dark tile outlines, not hue — OK. Nation colour picker offers bright green, dark green, red and orange-red side by side — four colours that blur together for me; if rivals pick those, I'd struggle. The guide's target marker is orange dashes inside green arrows (red/green pairing, but shape carries it). Rank tokens use initials — good. Starving badge is a red slash over wheat — shape carries it, fine. Didn't see a rival's border on screen so couldn't test owner-vs-owner.
- Didn't see any low-frame-rate prompt.
**Mood:** 4
**Open it again tomorrow?** N, probably not — it crashed twice in fifteen minutes on the most ordinary tap (opening my own town), and I can't read half the panel text without squinting. If someone tells me it's fixed I'd give it one more coffee.
