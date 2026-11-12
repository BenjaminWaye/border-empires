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

## Day 1 · 22:55 · 8 min (10 min wall clock 23:09–23:19, incl. 2 min "where's my charger" break)

Harness: phone viewport 375x667 (screenshot frame 750x1334). The tap accuracy check passed, but the viewport reset itself to 800x600 once during load; I set it again and the frame was back to 750x1334. 3D renderer.

**Why I opened it:** In bed. Marches were running when I left at 19:05, so I want to see how big I got and whether I've bumped into Tove yet.
**What I did:**
- The "Choose your sector" screen opened again, as if I'd never played. Tapped "Join this Sector Contest" ("Joining... setting up your empire").
- Landed on Chronicle > Yours: "+81 claimed, -0 lost, 0 towns, 1 built", with entries from 19:05/19:06. Looked good.
- Chronicle > World: **"UNRANKED"**. Different top five (Ledgerhold 41, Lumen Accord 32...). Last night I was #27.
- Closed it and my empire was a tiny square of coast in the fog at (534,97). Last night I was at (178,151) with a captured town. Ranks said "You · 0/200 towns". Updates tab was just patch notes, with nothing saying my old empire was gone.
- Did what I'd do anyway: tapped fog > March To > tapped my own land for a flag (worked first try this time, the bubble sat at the top). Double, Go. Queued north, south and east marches from the same flag using the "Flag (536,97) · N tiles" button.
- About 1.5 min later: **"TOWN CAPTURED — Thramardelve"**, a fertile coastal town, +12 coin/day once garrisoned. Same thing as last night, different name.
- Tapped the town's name label, but the tap went through to the fog tile behind it. Got to the town via the Towns tab instead and hit Garrison (0 coin, 20 manpower). Food 0→4, manpower cap 870→1,230.
- Two "Town survey: signs of Umbrite / Crystal nearby" popups, stacked on top of each other.
- Minimap (Terrain and Diplomacy lens): only me. Nobody to hit.
- AFC: "None ready" again. A frontier tile said "Beyond your reach" again.
- Queued one more march north. Kid break. When I came back, "Waystation activated: Food site" was up, a new grey label "Khazhold Bastion" sat right on my northern edge, and the march was "Fighting at (538,80)". Lights out before it landed.

**What happened while I was away:** I don't really know. The Chronicle said I'd claimed 81 tiles and lost none, but I came back to a brand-new start somewhere else, "Unranked", with 0 towns, after re-joining a "Sector Contest" I'd already joined. Nothing said "your contest ended", "you were reset" or "you were wiped out". Coin was still 10 after 4 hours away.
**Confusion points:**
- Big one: where did my empire go? The Chronicle said -0 lost, but my town, my 81 tiles and my #27 are gone. Was it a new round? Did I get rejoined by mistake? I looked for about a minute (World tab, Ranks, Updates) and found nothing. I never worked it out. I just started playing again.
- Why does the game show the "Choose your sector" join screen again when I already joined?
- Captured a town and still "Unranked" at the end of the session.
- Town name labels can't be tapped. The tap goes through to the tile behind.
- "Beyond your reach" on my own frontier tile again, with no explanation.
- Coin stuck at 10 for the whole of Day 1. Everything costs 40.
**Almost-quit moments:** At minute 1, seeing the tiny square at new coordinates. That's my "losing land while away and not understanding why" trigger. I stayed only because the Chronicle said "-0 lost", so it didn't feel like someone beat me. It felt like a glitch or a reset. If it happens again tomorrow, I'm uninstalling.
**Delights:**
- Town Captured again within about 90 s of my first march. Still the best moment in the game.
- The march flow was smooth this time. The bubble was out of the way and the "use existing flag" button is a one-tap repeat.
- Tracker after the kid break: "Fighting at (538,80)", so I knew where I was straight away.
- The zoomed-in town with its plots looks lovely.
**Time to first meaningful action:** ~70 s (load + re-join + a minute puzzling over where my empire went, then the first march). First payoff (town captured) at about 3 min.
**Tech issues:**
- Viewport frame jumped to 800x600 during load. I set it again (harness).
- Load + re-join ≈ 6–8 s, fine.
- One Chronicle tab tap (World) needed a retry, and the Tracker toggle applied one action late (possibly harness lag).
- Town name label taps fall through to the tile underneath.
- Two survey popups stacked; I had to dismiss them one after the other. Waystation popup appeared on top of the map while I was away from the phone.
- The P badge and the magnifier button changed colour/icon after I used the minimap's Diplomacy lens and stayed that way. It isn't clear what that means.
- No 2D-fallback prompt.
**Mood:** 4
**Open it again tomorrow?** Probably. I'll give it one more go, because the town capture is a real buzz. But I lost everything overnight without a word of explanation, I'm "Unranked", and I still haven't seen another player on my map. If tomorrow's another fresh start or another empty fog-bubble, I'm out.
