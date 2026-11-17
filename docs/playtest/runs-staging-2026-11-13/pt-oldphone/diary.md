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

## Day 2 · 08:14 · 15 min

**Why I opened it:** Morning coffee. Wanted to see whether the town had grown and whether I could finally afford that first 40-coin Manifest item.
**What I did:**
- Phone size 375x667 (frame 750x1334). The emulation dropped to 800x600 once during load, same as Day 1; setting it again fixed it. `?renderer=2d`, the "You're playing on the 2D map" notice came up again, and the map is plainly 2D (flat square tiles with drawn trees, farms and mountains). Closed the notice.
- Read the Chronicle: nothing happened overnight. I've slipped from #19 to #21.
- Used "Garrison Many…" (new to me): tap several tiles, see "3 selected · 60 manpower", Confirm. The garrisoned tiles turn bright cyan, so at last I can see some of my land.
- Economy: coin +25.2/day (the town now pays +10/day). Opened Lothnormere Weald: 5 build plots open (yesterday it said Full), city in about 6 days.
- Fortify → Palisade on my town: a clear tier list (30 manpower, 1 min, 1 food slot). It built while I watched the Tracker count down.
- Went east with the map overview. Claimed 4 tiles past the cyan line, then built a Relay Beacon at (133, 12). The beacon revealed a second town, **Lothglen**, which my auto-garrison setting took over by itself. Manpower capacity went 1170 → 1530 and coin to +38.6/day.
- Tapped a tower east of my land: by accident this set a "waypoint" instead of claiming it. The game then claimed its way over and activated a Waystation, which gave me a free Manifest item, "Reserve Custody Cadre".
- Claimed the rest of the east end of the island, about 8 tiles.
- Ranks: "You · 2/210 towns". Settings: still no text-size or colour option.
- Built the plan myself: the new Ancillary Depot needed a free food slot. The Resources lens showed a farm at the west tip, but it was "Beyond your reach". I built a beacon at (118, 12), the farm came into reach and garrisoned itself (Food +1), and then I built the Depot in Lothglen. Capacity went 1,530 → 1,716. Stopped there, happy.

**What happened while I was away:** The game told me nothing: no "while you were away" summary, and the Chronicle had no new entries. What I noticed myself: coin 10 → 25, manpower 2,712 → 2,522 with no explanation, the town's build plots changed from "Full" to "5 open", and owned land now gets a cyan tint around garrisoned tiles.
**Confusion points:**
- **"Beyond your reach"**: the biggest puzzle today. Tiles showed "Your frontier" but also "Beyond your reach", and Garrison or Build said "Outside your reach". Tapping the badge does nothing, and Details doesn't explain it. I worked out that the cyan line is my reach (not my border) and that beacons push it out, but only by trial and error (about 3 min). As a surveyor I'd love a sentence like "Reach: within N tiles of a beacon/town".
- I can *claim* tiles beyond reach but not garrison or build on them. That's inconsistent and unexplained.
- **Waypoint by accident**: tapping a tile I couldn't claim straight away silently set a waypoint (red dashes, the same look as a selected tile). I only found "Cancel Waypoint" by tapping it again. It worked out nicely, but I didn't choose it.
- **Owned vs. unclaimed land** is still hard. Claimed plain tiles only lose their dark grid lines and turn a touch brighter green. Twice the map took on a yellow-teal wash (after the beacon and after the Depot) that wiped out the grid lines entirely, so I couldn't tell anything apart. Garrisoned land in bright cyan is a big help, though.
- Numbers that don't agree: Economy said +25.2/day but its lines add to 22.5; later +38.6 with lines adding to 34.5. The Towns table shows both towns at 0.0 coin/day while each town's own page says +10 and +12/day. The town page's coin cell flickered between "–" and "+10/day".
- The Manifest's "Next" went from 40 coin to **70 coin** after the free item. The thing I'd been saving for moved further away, with no warning.
- On the Ranks track my "G" token sits above Hugo's even though "Hugo leads", which reads as if I'm ahead.
- Manpower first went down by 40 for a "60 manpower" order, then caught up to 60. Fine in the end.

**Almost-quit moments:** None. The "Beyond your reach" wall was frustrating for a few minutes, but there was always another thing to try.
**Delights:**
- **Garrison Many**: select, see the total cost, confirm. Lovely for slow, deliberate taps, and the gold selection outlines are easy to see.
- Garrisoned land in bright cyan. With my eyes, that's the first ownership signal I can rely on.
- The Fortify tier list (cost, time, defence ×, food upkeep, all on one card).
- The Tracker strip ("Palisade 55s", "Garrisoning (135, 12) 9s") tells me exactly what's happening.
- Finding Lothglen and the Waystation's free unlock. Then a real chain of reasoning (need food → find grain → extend reach with a beacon → farm → Depot) that I solved myself. That felt like proper strategy over coffee.
- Food 9/9 "Full" with a clear breakdown (grain ×9, town support ×2, palisade 1). The "0" at the top turned out to mean "none spare", not "starving".
- Drag-to-pan worked today.

**Time to first meaningful action:** About 3.5 min (Garrison Many confirmed). I spent the first part reading the Chronicle and looking for my land.
**Tech issues:**
- Final viewport 375x667 (frame 750x1334). The emulation reset to 800x600 once during load (the same as Day 1, probably the harness).
- Screens often lag one screenshot behind (the map overview, tile sheets). Taps were never lost, just shown late. Possibly harness.
- The map overview button vanished from view for one screenshot after closing panels; it came back. Possibly harness.
- The Tracker panel covers the top two map rows and the town label (Lothglen ended up hidden under it after a recenter). I couldn't find a way to collapse it further.
- A "Territory Claimed" popup sat over the Ranks page for 9 s+ until I tapped ×. Elsewhere it closed by itself before I could reach it.
- Settings: the panel's top (heading and close button) is cut off above the screen; only a sliver of the close button shows.
- Manifest tree: the right-hand columns are cut off at phone width.
- Towns table headers still run together ("Coin/day ▼PopulatioGrowth/min"); "LOTHNORMERE WE…" is truncated.
- Mouse-wheel scroll didn't pan the map (drag did).
- Small text: the monospace cost lines on build cards ("150 manpower • 1m • +150 manpower cap plus +10%…") and the grey "Need a free FOOD slot" are on the small side. Everything else was readable without zooming.
- Colour (deuteranopia check, by zooming screenshots): owned vs. unclaimed plain land is still only a faint green shift plus grid lines, and the lens washes remove even that. The Resources lens has no legend (I guessed yellow = grain). The Ranks tokens Hu (pink-red) and Li (navy) are separated by their letters, which is fine. The Waystation's "Unlocked" text is green on dark; I could read it by its brightness.
- No crashes, stutter, or offer to switch to 2D. Load took about 5 s.

**Mood:** 7
**Open it again tomorrow?** Y. Today it clicked: two towns, a free unlock, and a plan I worked out myself, all at a gentle pace. I'd rate higher if "reach" were explained and I could see my own borders without tapping.

## Day 3 · 08:13 · 13 min

**Why I opened it:** Morning coffee, last session. I wanted to see whether the 70-coin Manifest item was within reach and whether my towns had grown.
**What I did:**
- Phone size 375x667 (frame 750x1334). The emulation dropped to 800x600 during load again (third day running); setting it again fixed it. Used `?renderer=2d`, closed the "You're playing on the 2D map" notice. The map is plainly 2D (flat square tiles with drawn trees, farms and mountains).
- The Chronicle opened on a new **Updates** tab (21 entries, like a change list). I read "Clearer reach, Manifest unlocks, resources and town coin". Then the Yours tab: nothing happened overnight.
- Diplomacy had a badge: **Lena's Concord proposed an alliance**. I accepted. They show as "Ally", and I've now "met" Rowan too. A "First Contact!" card came up; its "Center" button took me to Lena's orange land far away, and I used the map overview to come home.
- Economy: coin 64 at +38.6/day, and **the lines now add up** (22 + 10 + 2.5 + 4.1). Titanium has a "Find on map" button, which switched on the Resources lens. That lens now has a **colour key**. No titanium anywhere in sight.
- Manifest: next item is still 70 coin, and I have 64. Tapping Commission did nothing, again with no "not enough coin" message.
- Went to the east end of my island and claimed about 15 forest, beach and hill tiles one by one. Claims now **queue** ("(141, 13) is #2 in your queue… Cancel from the tracker").
- Tapped "Beyond your reach": it now has an ⓘ, and tapping it **explains reach** ("within 3 tiles of your towns… and 5 tiles of your Relay Beacons… Build a Relay Beacon nearby to extend it"). That is exactly what I asked for yesterday. I built a Relay Beacon on the last beach inside the line (70 manpower, 8 s), and the reach line jumped 5 tiles east.
- Claiming further east uncovered a third town, **Silrielmere Sanctum**. Tapping it offered "Expand To · 2 expand — 22 manpower, ~15s". About 25 s later I got a clear "Town Captured · Now belongs to Gerald" card.
- Auto-garrison took the town over by itself, and **Food dropped to −4** ("14 / 10 · Short 4"). The new town is "Unfed · City growth paused" at +0/day. My other two towns are still fed. I looked for grain or fish with the Resources lens and found nothing I could use. I couldn't fix it today.
- Looked at Ranks (still says "2/210 towns" right after the capture), Settings (the heading and Close button now show; still no text-size or colour-blind option) and AFC (nothing ready). Stopped at about 13 minutes, a little deflated by the starving town.

**What happened while I was away:** The game told me about the alliance request (Diplomacy badge, then a toast) and, through the new Updates tab, what had changed in the game itself. My own empire had no events. I noticed for myself that coin went 25 → 64 and manpower 2,522 → 2,408. Both now match the rates shown.
**Confusion points:**
- **Food after the capture.** Auto-garrison took the new town, and that silently cost 4 food, which I didn't have. Nothing warned me before "Expand To" that this town would go unfed. "14 / 10" reads backwards to me (used over available?), and neither the town page nor Economy suggested where to get 4 more food. I gave up on it after about 3 minutes.
- **First Contact "Center"** took me to Lena's land at (516, 241), far from home. It was readable, but I didn't know where I was until I opened the overview.
- **Accidental waypoint again.** I tapped × on an "Expansion queued" popup just as it closed by itself. The tap went through to a mountain and set a waypoint. "Cancel All Waypoints (1)" undid it. From then on I let those popups close on their own (about 8 s each), which made claiming slow.
- **Tapping the town set a waypoint** as well as showing "Expand To". It worked out, but I'm still not sure what a waypoint is for.
- **Map washes**: after I built the beacon, and again after I took the town, a teal-green tint with dark grid lines spread over the sea, the mountains, and even the fog. I couldn't tell my land from anything else while it was there.
- **Owned land** is still only "no dark grid lines" on plain tiles. With everything around me claimed, it all looked the same. Garrisoned cyan still works well.
- Towns list still shows 0.0 coin/day for every town, while each town page says +10/day. A town page's coin cell flickered between "+10/day" and "–" again.
- Ranks said "You · 2/210 towns" right after I took my third. The game may not count an unfed town, or it may just be slow to update. It didn't say which.

**Almost-quit moments:** None really. The starving new town made me want to put the phone down early, but that was disappointment, not a quit trigger.
**Delights:**
- **The reach explanation**: one tap, plain words, the exact rule. As a surveyor, that made my morning.
- **Economy now adds up**, and Titanium has a "Find on map" button.
- **Resources lens key** (Grain, Fish, Titanium… "Tiles in sight only").
- **Expansion queue**: tap several tiles and they claim in order, with the order shown. Much better for slow taps than waiting on each one.
- "Expand To · 2 expand — 22 manpower, ~15s": cost and time before I commit.
- The **Town Captured** card: big serif text, population, coin, manpower, and a plain note that coin starts once the town is garrisoned.
- Getting an ally without any fuss, and the Updates tab telling me what the makers fixed.
- Towns table headers no longer run together, and Settings' heading and Close button are no longer cut off.

**Time to first meaningful action:** About 60 s (accepting Lena's alliance).
**Tech issues:**
- Final viewport 375x667 (frame 750x1334). The emulation reset to 800x600 once during load, the same as Days 1 and 2 (harness, probably).
- Screens lag one screenshot behind (possibly harness). After closing panels, the map overview button disappeared for one screenshot twice.
- Map overview: after switching lens, the panel's layout jumps (the Close button moves down about 40 pt), so my first Close tap missed. The minimap is tiny at phone width (my island is about 40x15 px), with no zoom.
- Manifest detail: "Next after this: 100 Coin" is drawn on top of the "Commission · 70 Coin" button label.
- Diplomacy, Lena's page: the "Ally · 27 tiles · you have 39" line sits over the map with the "LOTHGLEN 30k" label drawn through it. The deal shows "You have 63" coin while the top bar says 64.
- Tracker strip text is cut off ("→ 1 queued · Expar…"). When expanded, the Tracker sits over the Victory Race box.
- A stray white square outline stayed drawn in the fog below the new town.
- "Single tap on an empty tile claims it immediately": noted as **possibly harness (mouse click)**. Each claim took about 8 s and cost 10 manpower.
- Small text: the Resources key labels (about 12 pt) and "Tiles in sight only" (about 10 pt) are on the small side. Everything else was readable without zooming.
- Colour (deuteranopia check, by zooming screenshots): Lena's land is a mid-orange wash beside yellow-green grass. To red-green eyes those two are close, and the thin orange border line does the real work. The key pairs Titanium (light grey) with Precursor salvage (grey-blue), and Crystal (lilac) with Umbrite (dark purple), which are hard to separate on a 6-pixel minimap. "Short 4" (salmon), "Unfed" (orange) and "ALLY" (green) are all spelled out, so colour is never the only signal there. That's good.
- No crashes, stutter or offer to switch to 2D. Load took about 5 s.

**Mood:** 7
**Open it again tomorrow?** Y. I want to feed Silrielmere and finally buy that Manifest item, which is 6 coin away, so tomorrow morning. Seeing the makers fix the exact things I complained about (reach, sums, headers) is encouraging. The starving town and the map washes stop it from being an 8.

## Final verdict

**Overall:** 7
**Sub-scores:** Readability: 8 · Stability: 8 · Pace: 7 · Clarity: 5 · Depth: 7
(Weighted: 0.3×8 + 0.25×8 + 0.2×7 + 0.15×5 + 0.1×7 = 7.25, so 7 overall.)
**App-store review (2–3 sentences, in character):** "A proper slow strategy game for the morning coffee. The serif text is big enough for my eyes, it never stuttered on the 2D map, and the game rewards a bit of planning: beacons, reach, farms and towns. It loses stars because my own land is hard to see on the map unless it's garrisoned, and it let me capture a town I couldn't feed without a word of warning."
**The one change that would raise my score 2 points:** Draw my territory with a clear, colour-independent outline and fill: a solid border in my empire colour around everything I own, not just the faint loss of grid lines, and no full-screen colour washes that hide it. Add a one-line warning before an action that would leave me short of food ("Taking this town needs 4 food; you have 0 spare").
**Where I'll be on Day 7:** still playing. It fits a 15-minute coffee perfectly, and each day the makers fixed something I'd stumbled on. I'd be drifting by Day 10, though, if I keep having to tap tiles to find out which ones are mine.
