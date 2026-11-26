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

## Day 2 · 08:10 (played 08:23) · 14 min

**Why I opened it:** Morning coffee. I said I'd give it one more cup if it stopped crashing; mainly wanted to know if Aelharbor had starved overnight.
**What I did:**
- Loaded in about 8 s. Three things stacked on top of each other: the guide card, a "Lantern Accord proposes an alliance" banner, and a "Your House has handed you 3 sealed charges. Keep 2" note. Accepted the alliance.
- Opened House Charges: three large, readable cards (Correction of House Rosa's Garden, Coppergate Waste, Founding of the Three Seats). Two were already marked Kept. Closed it.
- Chronicle: last 24 h +26 claimed, -1 lost, +2 towns. Pressed Show on "Lost 1 tile to Planetary Defense". It's mine again; garrisoned it (20 manpower).
- Opened the map overview (magnifier) and tried the Diplomacy lens. My land is a 60-pixel smudge on a big black square, so it told me nothing.
- Tapped the "!" marker: it opened Aelharbor (**no crash today**). Unfed, 0 coin. Built a Farm Plot, then a second one. Food went -2 → -1 → 0 and the town page then said **Fed, +15/day, City in ~6d**. Starving badge gone.
- Did the guide's "Show me" + Explore twice (2 drone charges). Both reports said exactly the same thing: +265 tiles, 1 waystation, 1 empire, 47 defense. No grain or fish. Tapping "Empire" again showed no rival.
- Opened Towns from the list twice (Aelharbor). No crash either time. Looked at Diplomacy, AFC, Ranks and Settings (still no text size option).
- Guide was stuck on "No food nearby" (13/16), so I tapped Skip. Next step: raise a muster flag on a marked border tile. Did Stage Muster (good confirm dialog), then Set Advance (Normal, 60). Guide jumped to "That's the basics" and I finished it.
- The advance took 5 tiles. Then Aelharbor got a fire badge: "City growth paused (nearby war, resumes in ~60m)".
- Panned west and found Planetary Defense's sand-coloured land. Tapped a tile: Hostile, Odds 100%, "Battle in progress". Pressed Launch Attack. It now says "Your frontier · Beyond your reach". Stopped there.
**What happened while I was away:** I got an alliance offer at 21:41, and the 24-hour box said I lost one tile to Planetary Defense and got it back. The "Since you last looked: Built 2 structures · gained 5 tiles" box only showed later in the session, not when I opened the game. Several Chronicle lines read "+1 tile claimed (Planetary Defense)". I can't tell if they took it or I took it from them.
**Confusion points:**
- Opening screen has three overlays at once (guide, alliance banner, charges note). The alliance one covered the guide text. About 10 s, recovered.
- The guide's food step never finished. I fed the town with Farm Plots, but it still said "No food nearby, Explore" after two flights that found nothing. I spent 2 drone charges before I tapped Skip. About 4 min.
- Both drone reports had identical numbers (+265 / 1 / 1 / 47). I can't tell if the second flight found anything new or just showed the old report again. Not recovered.
- Farm Plot says "+1 FOOD slot". It took two plots and a few minutes to see that this means "feeds the town". It worked, but the word "slot" didn't tell me that.
- My own Advance paused my own town's growth for an hour ("nearby war"). Nothing in the Advance dialog warned me. Expected a warning. Not recovered; I left it.
- The Advance dialog doesn't say *where* the flag will attack. Afterwards the map only showed faint blue dashed arrows.
- I tapped a captured tile and it says "Your frontier" but still has the same sand-pink fill as Planetary Defense's land, and my blue border line didn't grow around it. Can't tell my new land from theirs by looking. About 1 min.
- Planetary Defense attacks me and is "Hostile", but they aren't in Diplomacy's "Empires you've met" list. Only my ally Lantern Accord is.
- The fire badge on the town name label still can't be tapped. The tap went through to the tile behind it, same as Day 1's starving badge.
- In the Towns list the rows re-sorted between visits. I tapped the top row expecting Silvale and got Aelharbor.
**Almost-quit moments:** None really. The game didn't crash, which was my Day 1 deal-breaker. Low point at ~08:31 when the second drone report came back identical and the guide was still nagging about food.
**Delights:**
- **No crashes.** Opened my towns four times from the Towns list and from the map marker.
- Feeding Aelharbor: two taps on a big Build here button, and the town flipped to "Fed, +15/day, City in ~6d". Clear cause and effect.
- House Charges cards: big serif text, nice line drawings, flavour quotes. Easy to read.
- The Stage Muster confirm dialog lists exactly what will happen in three bullets. Advance dialog has three big Normal/Extra/Double buttons.
- My own territory now has a bright **blue border line**. That I can see clearly with my eyes.
- Diplomacy and Ranks use letter tokens (L, A, R, SU, AL) as well as colour.
**Time to first meaningful action:** ~60 s (accepting the alliance at ~15 s barely counts; the first real move was garrisoning the lost tile at ~60 s, and the Farm Plot came at ~2.5 min).
**Tech issues:**
- 2D map: yes, flat top-down tiles all session. Phone size used: 375x580 (frame verified 750x1160). Load ~8 s. No stutter or lag in the game itself. No low-frame-rate prompt. No crash, no reconnect banner.
- Screen often lagged one action behind (possibly harness). One tap aimed at the guide "?" landed on the map and opened a hostile tile instead. One Chronicle tap only closed the town page.
- **Floating buttons cover the map and sheets:** the charges deck button (0/2) sits over the tile name in every tile sheet ("S… (88, 238)") and over the "Planetary Defense" link in the flag sheet. It also covers the frontier tiles on the left edge where the fighting is; I tapped it by mistake once when aiming at a tile. Explore sits over the overview map frame and the Manifest legend, and the "?" covers Manifest text.
- Tile sheet header squeeze again: on a fogged hostile tile, "PLAINS (81, 249)" wrapped onto three lines next to the "Fogged — showing last known data" badge.
- Town page: the Build section still overlaps the Coin card (cut-off "Unfed…/Fed…" line).
- The Chronicle "Show" button still opens the tile sheet on top of the Chronicle.
- Launch Attack on a tile that showed "Odds 100% / Battle in progress": the console logged ATTACK_TARGET_INVALID ("target must be enemy-controlled land"). My Advance had probably already taken it. The screen showed "Expanding" for a moment and no error. The sheet was showing stale state.
- **Readability:** the Beyond-your-reach explainer, Chronicle sub-lines, coordinates, Manifest descriptions and the "Fed/Unfed" sub-label are still ~11–13 px. Too small for my large-text phone. Still no text-size setting. Headings, cards, dialogs and buttons are fine.
- **Colour (deuteranopia check):**
  - My blue border reads well.
  - Planetary Defense's land is a sand/salmon tint and neutral/grass is green. For me these blur into the same khaki, so the only reliable cue is the thin blue line and the grey dashed edges.
  - A captured tile kept the enemy's tint (see above).
  - The guide's muster targets are green rings with green arrows drawn on green grass. Hard to pick out.
  - The Chronicle uses green ▲ / red ▼, but the arrow shape carries the meaning, so that's OK.
  - "ALLY" is written in small green text.
  - The Diplomacy lens didn't add any legend I could find.
**Mood:** 6
**Open it again tomorrow?** Y, cautiously. It didn't crash and I fixed my hungry town, which felt good. But I still squint at half the text, and after my first attack I can't tell which sand tiles are mine.
