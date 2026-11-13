# Gerald — diary

## Day 1 · 16:21 · 14 min

**Why I opened it:** Spare half hour in the afternoon; wanted to try a slow strategy game that doesn't need a fancy phone.
**What I did:**
- Phone size 375x667 (screenshot frame 750x1334, correct first try; the emulation dropped once during load and I set it again). Opened with `?renderer=2d`. The game confirmed "You're playing on the 2D map", and the map is plainly 2D: flat square tiles with little drawn trees, farms and mountains.
- Founding screen: name was already "Gerald". Picked the light cyan (blue sits well with my eyes), tapped Enter the map, then Join this Sector Contest. Loaded in about 6 s.
- Followed the guide: built a Relay Beacon on the marked tile. That set off a "Waystation activated, Titanium Forge Module unlocked" popup I didn't understand.
- Installed the AFC upgrade "Citadel Reserves" (the defensive one).
- Garrisoned a grain tile. Built a second beacon, which brought a town (Lothnormere Weald) into view, and garrisoned the town.
- Food went to −3 and the town label got a slashed-wheat icon. Garrisoned another farm and ticked "garrison farm tiles automatically". Food went back to +4.
- Opened the manpower gauge: 2712 / 1170, "OVER CAP · NO REGEN". Read the Chronicle ("Yours", then "World", where I'm #19 and Hugo leads).
- Claimed 6 tiles one tap at a time (10 manpower each, about 8 s each). Garrisoned the dock.
- Looked at Diplomacy (21 empires, none met), Settings (looking for text size or colour-blind options), Manifest (first item 40 coin, I have 10), Towns (0.0 coin/day), Economy (+14 coin/day from the AFC and docks).
- Finished the guide ("That's the basics… come back") and looked at Ranks. Stopped there at about 15 minutes. The game itself told me to come back when manpower refills, so I put the phone down early.

**What happened while I was away:** n/a (Day 1)
**Confusion points:**
- Magnifier button: I thought it zoomed. It opens a "Map: tap a place to go there" minimap. Because the screen lagged, my next tap landed inside that minimap and sent me into black fog. I was stuck about 1 min until "Show me" on the guide brought me back. Possibly harness lag, but nothing on the button says "map".
- Which land is mine: there's a bright cyan line I took for my border, but tiles I claimed sat outside it and the line never moved. Owned land is only a slightly paler green than unclaimed land (unclaimed has a darker grid). With my red-green eyes that difference is very faint; I had to tap tiles to read "Your frontier". The Terrain-lens minimap is much better: my land shows as bright cyan.
- "Waystation activated (122, 11)" popped up when I built a beacon at (127, 16). The "Waystation Discovered!" explanation only came later, after it had already happened.
- Integrity went from 100% to 92% to 90% with no explanation anywhere I could see.
- Jargon never explained: "AFC" (until the manpower screen spelled out Automated Fabrication Complex), "m.p.", "Planetary Defense", "10 FOOD-free instead of 5", "Manifest tier", "batch".
- Coin stayed at 10 all session. The town screen says "+0/day · Fed", and "Build Plots: Full" next to "0 built". Tapping Commission (40 coin) with only 10 did nothing, with no "not enough coin" message. I only found income (+14/day) by tapping the coin counter.
- Manpower "2,712 / Capacity 1,170": being over the cap looked like a mistake until the gauge said "OVER CAP · NO REGEN".
- The map took on a yellow-green wash after I found the town, and later turned blue-grey when the minimap lens was on Diplomacy. Nothing on the map says which lens is active.
- Tapping a tile next to my land claims it straight away with no confirm. Fine once I knew, but I could do it by accident with my slow taps.

**Almost-quit moments:** About 3 minutes in, when the map went black after the magnifier, I thought it had broken. The guide's "Show me" saved it. Nothing else came close. No quit trigger fired: I could read it, there was no crash or stutter, and I could find my own land, though it took effort.
**Delights:**
- Big, serif body text. Most panels (tile sheet, Chronicle, Economy, Manpower) were comfortable to read without zooming.
- "Manpower refills every 4 hours" and "City in ~9d": a thoughtful pace, nothing frantic.
- The "Expanding 8s" countdown in the corner. The food fix (garrison farms, starving icon goes away) made sense.
- The Chronicle's World tab ("Toughest Target", "Bloodiest Battle") is a nice read with my coffee.
- Ranks and Diplomacy put a letter on every empire (H, L, S, Hu, Ed), so I can tell them apart without colour.
- Auto-garrison farms: one tick and I don't have to tap every tile.

**Time to first meaningful action:** About 75 s from the map appearing to building the first Relay Beacon (the minimap detour cost most of that).
**Tech issues:**
- Final viewport 375x667 (frame 750x1334). The emulation reset itself once during the first load (frame came back 800x600); setting it again fixed it.
- The "Building your map / Preparing your banner" loading card drew on top of the half-rendered founding form for a second or two (overlap, not blocking).
- The round "?" guide badge sits on top of the "Back" button in Settings > Gameplay, the "EMPIRES YOU'VE MET" heading in Diplomacy, the "Next: 40 Coin" line in Manifest, and the Manpower panel heading.
- The guide card covers about a third of the map, including the tile it tells you to tap. The first minimize tap didn't take (worked on the second try, possibly harness).
- "Territory Claimed" popup: three times it closed by itself just as I tapped its ×, so the tap went through to the map (selected a fog tile or a mountain, once set a waypoint I couldn't clearly cancel). Another time it stayed up 20 s+. Possibly harness lag, but a close button over live map is risky for slow tappers.
- Once a close tap fell through, my next tap hit a full-width checkbox label row and ticked "Garrison towns, docks… automatically" by accident. I left it on because I'd want it anyway.
- In Settings a tap landed on the "Luxury biota" row after a delayed scroll. That switch shows ON; two taps on it didn't visibly change it (unclear whether it was already on). The switches have no accessible names.
- Layout: Diplomacy's "No empires met yet" text is squeezed into a narrow column. Towns table headers run together ("Coin/day ▼PopulatioGrowth/min"). Long names get truncated ("LOTHNORMERE WE…", "(7 fr…"). In Ranks my own "G" token is cut off at the left edge. The map never covers the rightmost ~33 pt of the screen (plain navy strip).
- Tooltip "Unexplored — terrain unknown" overlaps the "UNEXPLORED" heading on the tile sheet.
- Couldn't scroll the Diplomacy empire grid or Settings by drag (mouse-drag in harness; possibly harness). Wheel scroll arrived a beat late.
- Economy shows +14.0/day, but its breakdown adds up to 12.5 (AFC +10, docks +2.5). The guide said "complete" while its bar showed 13/15. The Chronicle says "0 towns" and "−0 lost" after I'd taken a town.
- Small or faint text I'd have to squint at: grey category lines on AFC cards, the grey "Need a free TITANIUM slot", "OVER CAP · NO REGEN", grey coordinates in the Chronicle, the auto-garrison checkbox (about 13 pt, small for my fingers).
- Colour (deuteranopia check, by zooming screenshots): owned and unclaimed land differ only by a faint green shift. The starving-town warning is a thin red slash on a gold wheat icon, readable by shape but not by colour. The Diplomacy roster puts Hugo's pink-red next to "R"'s light pink, and Linnea's navy next to Sigrid's blue, which are hard to tell apart (the letters rescue it). Chronicle "+0 / −0" in green/red has signs, so that's fine. No settings option for colour-blind mode or text size.
- No crashes, stutter or 2D-switch prompt. Each tap took 1–2 s to show up (test browser).

**Mood:** 6
**Open it again tomorrow?** Y. The pace suits me and most text is readable. I want to see the town grow and the coin pile up for my first Manifest item. But if I keep losing taps to popups and can't easily tell my land from empty land, it won't last the week.
