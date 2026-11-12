# Mark — diary

## Day 1 · 18:54 · 8 min (10.5 min wall clock incl. 2 min "where's my charger" break; put it down at 19:05)

Harness: phone viewport 375x667 (screenshot frame 750x1334, tap accuracy check passed first try), 3D renderer.

**Why I opened it:** Kids are on the telly, beer's open, a mate said it's Clash-meets-Civ. Let's see if I can conquer something before tea.
**What I did:**
- Loading screen with a step counter ("Step 4 of 5, about 3s left"), then a "found your first standard" screen. Picked a maroon colour, hit Enter the map.
- "Choose your sector" card, tapped the big gold "Join this Sector Contest".
- Landed on a tiny bit of coast surrounded by fog. Tapped the fog to the east and got "March To". It then asked me to tap my own land to raise a "muster flag". Did that, chose Double, Go.
- Within about a minute a "Town Captured — Galrielharbor" card popped up. I'd apparently taken the town right next to my start. Nice.
- Queued three more marches (north, east, northwest), all from the same flag. A tracker at the top shows "Fighting at (x,y)" and a progress bar.
- Ranks tab = victory-condition progress bars (Town Control, Economic Ascendancy...), "Tove leads". I couldn't see myself on it.
- Diplomacy: "No empires met yet".
- Chronicle > World: **"YOU #27"**, top five Tove 175 / Nordmark 27 / Gerald 26... That's the bit I wanted.
- Build on a jungle tile: only "Fortify", and it needed a free FOOD slot. I had 0 food, so dead end.
- Manifest (tech tree), next item 40 coin, I have 10. AFC upgrades: "Dewildernisation +50% attack" sounds like me, but needs 40 coin plus a module. "None ready".
- Found the town panel by tapping around. "Garrison 0 coin, 20 manpower", tapped it. Food went 0→4, manpower cap went up.
- Waystation popped: "Unlocked: Umbrite Rigging Module". No idea what that is.
- After the break: tapped a tile at the edge and it just started "Expanding to (190,152) 6s" with no menu. Ticked "garrison farm tiles automatically".
- Built a Relay Beacon (big gold button, instant, "Local vision +5").
- Minimap: still only me in the whole visible world. Checked rank again: still #27. Put the phone down with 3 marches running.

**What happened while I was away:** n/a (first session)
**Confusion points:**
- March flow: tapped "March To" and then had to tap *my own* land to plant a flag. The prompt bubble sits right on top of my territory, so two of my "tap your land" taps did nothing (once on the east edge, once on the west edge). I gave up and used "Flag (178,151)" every time. Stuck about 30 s each time. Recovered.
- Tapping fog sometimes gives "March To" and once gave an instant "Expanding to…" with no confirm. I couldn't tell why one tile is different from the next.
- A tile on *my own frontier* said "Beyond your reach" and "Garrison — Outside your reach". What? It's my land.
- Manpower bubble says 2,864 and "Capacity 870". Manpower panel says "2444/870 Full". Is that over the cap? It's going down, so am I bleeding men?
- Town card said "Town captured" but Chronicle > Yours said "0 towns" in the last 24h.
- Coin sat at 10 the whole session. Everything I wanted (attack upgrade, tech) costs 40. Town says "+10/day". So I'm waiting days for my first upgrade?
- Integrity went 100 → 94 → 91% after I garrisoned and built. Nothing told me why or whether that's bad.
- Ranks screen shows the leaders, but not me or where I stand. Only found "#27" in the Chronicle by accident.
- The Build panel (Fortify) had no close button. Tapping outside did nothing. Had to press Escape.
**Almost-quit moments:** Around minute 5–6 (Build → "need a FOOD slot", Manifest → "40 coin", AFC → "None ready"): three menus in a row told me "not yet". Didn't quit, because the marches were visibly eating fog. I stopped at ~10.5 min because I'd queued everything I could, there was nobody to fight, and the rank hadn't moved.
**Delights:**
- First tap to march and about a minute later "TOWN CAPTURED". Instant win, felt clever.
- Watching the border blob grow while I poked menus. The tracker bar ("Fighting at…, 3 actions active") is good. After the kid break I knew straight away what was going on.
- "YOU #27" with named rivals. Tove's on 175, so Tove is my target.
- Relay Beacon was one big gold button, done instantly.
**Time to first meaningful action:** ~45 s from the URL opening (≈8 s load, colour + sector screens, then the first march committed). First payoff (town captured) at about 2 minutes.
**Tech issues:**
- Load ≈ 8 s (shader step counter shown), under my 10 s limit.
- Two "tap your own land to raise a flag" taps didn't register while the March-to bubble was up (possibly harness, retried once each time; but the bubble also covers most of my land).
- First "raise flag" tap at session start also needed a retry (possibly harness).
- Tracker panel didn't collapse when I tapped its header once (possibly harness lag; it toggled later).
- "Waystation Activated" card opened *underneath* the March-to bubble and then under the Commit-march sheet. Three overlays stacked.
- The "Territory claimed" toast overlapped the Tracker panel.
- Minimap opened with the map, tracker and manpower bubble bleeding through for a frame (looked translucent), then rendered fine.
- Build/Fortify panel had no visible close. Escape worked.
- Towns table header labels overlap ("Gold/day ▾Population").
- No 2D-fallback prompt appeared.
**Mood:** 6
**Open it again tomorrow?** Y. My marches are running and I want to see if I've bumped into anyone. If tonight's bedtime check is just more fog and the coin is still 10, I'm cooling fast. I need somebody to hit.
