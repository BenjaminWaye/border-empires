# Tom — diary

## Day 1 · 20:28 · 19 min

_Harness: phone viewport 375x620 (667 tall got scaled to 800x600; 620 gave the correct 750x1240 frame). 3D renderer, no 2D prompt seen._

**Why I opened it:** First evening with the game. I want the full list of goals so I can start ticking them off.

**What I did:**
- Load (~25 s), name prefilled "Tom", picked purple, Enter the map. No intro, no checklist on screen at first.
- Went looking for goals: Profile (T) = rank #28 + attack/defence stats. Chronicle = 24h tally (claimed/lost/towns/built) and a patch-notes tab. Ranks = "The Duke's Seat": 5 victory paths with progress tracks plus a power-score table.
- Returned to the map and the **Guide (x/15)** appeared. Did it in order: drag the map (2), zoom out with the magnifier (3/4), Relay Beacon x2, discovered a town via a "Waystation Activated" card, expanded into Lumenelwake Circuit ("Town Captured" card), garrisoned it (5), garrisoned 4 grain tiles (6, with a live 0/4 to 4/4 counter), tapped the manpower gauge (7), opened Manifests (8), commissioned Industrial Tooling (1/42) (9), installed Founding Concession in AFC (1 of 5) (11).
- Step "build a Manufactory": stuck. Gave up after about 6 tries and pressed Skip. Then "That's the basics" and Finish: "Guide complete ✓", bar stops at **13/15**.
- Free play: garrisoned 2nd town Arccrown Battery, used Garrison Many on 3 more grain tiles to feed it, built a Palisade (first real building, 1-min timer), claimed a dock and garrisoned it, checked Diplomacy (0 met / 29 not met).
- Checked progress: rank #28 → **#23**, score 16 → 39. The profile has a CAREER block and TROPHIES ("No Sector Contest wins yet"). No per-action achievements anywhere.
- Arccrown Battery quietly dropped out of my empire (Towns 2 → 1, manpower cap fell). I retook it with one tap and garrisoned it again. Quit at 20:47.

**Confusion points:**
- **Manufactory "Place" does nothing** (guide step 11). Town → Town Support → Build Manufactory → Place: the button is enabled and visible, but taps (and a tap by element reference) give no build, no error and no reason, on both towns. The same flow works for Fortify, which opens a tier picker. Earlier, Arccrown's card said "Need a free FOOD slot"; Lumenelwake's never said why. Town header says "Build plots: Full" with all plot squares empty, which makes no sense to me. Stuck ~5 min, did not recover, skipped the step.
- **First "Show me" on the Relay Beacon step** flew the camera into empty fog far from my land, with no marked tile. Needed the minimap to get home. A later "Show me" worked.
- **The guide counter stuck at 4/15** after I built the beacon. The text moved on to the next step, but the number never went up for it, then later jumped 9 → 11.
- **"Guide complete" at 13/15.** The two missing steps are "Contest, Diplomacy, explained later", but the half-full bar shows like unfinished business. For me that's an itch, not a finish.
- **Town vanished with no record.** Arccrown left my empire mid-session: no popup, and Chronicle still says "-0 lost". The recapture *was* logged. (Possibly my tap hit "Abandon Territory" during a layout shift. If so, there was no confirm dialog for abandoning a whole town.) Progress I can't see.
- Coin/day disagrees: profile says 12.5/day, Towns lists both towns at 0.0. Chronicle shows "+1 towns" while I held 2.
- One-tap expand: tapping a frontier tile sometimes started "Expanding 8s" straight away, no sheet. I triggered it twice without meaning to.
- No colour legend on the minimap Resources lens.

**Almost-quit moments:** At the Manufactory step. A checklist I can't finish is worse than none. Then again at the end: 0 coin, the next Manifest costs 40 (about 3 days at 12.5/day), AFC Upgrade II is locked behind Manifests, the guide's done. Nothing left to tick tonight, so I quit at 19 min of my 60.

**Delights:**
- The Guide itself: a numbered 15-step checklist with a bar, green ticks, "Guide pick" badges and a live sub-counter (food slots 1/4 → 4/4). Exactly my thing.
- Collection counters everywhere: Manifests **1 / 42**, AFC **1 of 5 upgrades installed**, Empires met **0 / 29**, Growth to City 20,580/100,000 with "City in ~7d".
- "Town Captured" and "Waystation Activated" reward cards, plus "Waystation Discovered!" saying there are 4 random permanent rewards to hunt.
- Chronicle "Yours" is a proper timestamped log of what I achieved (claimed, captured, Palisade completed).
- Watching my rank climb #28 → #23 in under 20 minutes.
- Map looks great: the capital model, grain fields and coastline.

**Time to first meaningful action:** ~90 s from the map loading to the guide appearing. I spent the first minute in Profile/Chronicle/Ranks hunting for goals because nothing pointed me at the guide. About 2.5 min to the first beacon.

**Tech issues:**
- Load ~25 s ("Securing session" → "Building your map" → "Entering the sector").
- Setup screen: the "Enter the map" button sits below the fold and the page didn't scroll with wheel or swipe (reached it via scroll-into-view). Footer shows a debug string "Backend gateway • WS wss://… • Fly app …". A "Sign in to your empire / Choose your preferred method" heading sits above the nation setup.
- Ranks panel and Profile panel wouldn't scroll by swipe (swipe selected text instead). Possibly harness, since the AFC panel did scroll once. Standings and Career were only reachable by reading the page.
- Towns table headers overlap ("Coin/day ▼PopulationGrowth/min").
- Diplomacy empty state ("No empires met yet…") is squeezed into a one-word-wide column.
- The guide card covers the Manifest tree item it tells you to tap, and also covers the Manpower panel.
- Several taps registered one action late (minimap opened late and ate the next tap, which flew the camera off to fog). Possibly harness.
- Settings tip popups (Waystation/Dock Discovered) open on top of Settings; their "Center" button did nothing there.

**Mood:** 5
**Open it again tomorrow?** Y, reluctantly. I want to see if the coin piles up enough for Manifest #2 and AFC Upgrade II, whether the town counts down to "City", and whether the two greyed guide steps unlock. But one broken guide step and a town that disappeared without a log entry already dented my trust in the progress numbers.
