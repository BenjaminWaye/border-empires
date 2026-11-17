# Run 2 — Day 1 findings (staging, season-44, 2026-11-13)

Ranked by personas affected × severity. Sessions: 15 (+1 harness-voided). Source: `runs/pt-*/diary.md`.

## Blockers / bugs
1. **Guide step "Build a Manufactory" unfinishable** (newcomer, achiever): town "Place" button looks active, tap does nothing, no error. Guide ends at 13/15.
2. **Numbers disagree across screens** (strategist, optimiser, predator, warlord, newcomer, diplomat, achiever): town coin 0.0 (Towns) vs +1.2 (Economy) vs +10/+12 promised by capture card; headline coin/day ~12% above itemised sources; empire tiles Ranks 1750 vs Diplomacy 250 (Hugo 284/434/2071); "You 0/210 towns" while holding 2; Chronicle "+1 towns"/"-0 lost" wrong; rank #22 vs #30.
3. **Town silently lost** (achiever): town left empire with no popup/Chronicle entry; possibly "Abandon Territory" with no confirm.
4. **Connection failure counted as 3D crash** (strategist): after a 502 outage the client forced 2D, "3D crashed this browser".
5. **Setup screen shows stray "Sign in to your empire / Choose your preferred method" heading** above "Found your first standard"; footer shows debug "Backend gateway… Fly app"; "Enter the map" below fold at 667px.
6. **Waystation gave +1000 manpower above cap** (predator) — possible exploit.
7. **Stale queued marches drain manpower for hours with nothing on HUD** (predator).
8. **Guide "Show me" misfires**: "tile is not one of your frontier tiles" (strategist); flies camera into empty fog (achiever).

## Mobile layout / taps
9. Auto-closing toasts ("Territory Claimed") vanish under the finger → tap falls through to map (oldphone, x3); toast appears under guide panel (snacker x2).
10. Guide "?" badge / guide card covers Back button, panel titles, and the item it tells you to tap (oldphone, optimiser, achiever, newcomer).
11. Towns table headers overlap ("PopulationGrowth/min"); town stat cards cut off at 375px — hides the real blocker ("0 built · 4 to…") (optimiser x2, achiever); Diplomacy empty state squeezed to one word wide; Manifest window a thin strip.
12. Deal screen copy says "on the left" but options are above on phone (strategist).
13. "Town Captured" popup discards an in-progress deal (strategist).
14. Tapping own land first offers only Build with a jargon paragraph (snacker); one tap outside border sometimes opens a jargon panel instead of claiming.

## Clarity
15. Unexplained jargon everywhere: garrison, manpower, AFC, Integrity, reach, Manifest, "Reserve Custody Cadre", "2 expand" (newcomer, optimiser, snacker).
16. Town "Fed" but earns 0 until support plots garrisoned; food shortage reason never stated; nothing in build menus produces food (optimiser).
17. "Beyond Your Reach" warning but the map never shows reach (optimiser).
18. Popup points to "Activity → Yours", tab is called Chronicle (optimiser).
19. Integrity drops with no explanation; tapping it does nothing.
20. Developer patch notes inside the in-world Chronicle; photo mode keeps labels/badges/Exit in shots (worldbuilder).

## Design / pacing (needs owner decision — do not change balance unasked)
21. **Can't find or reach rivals** (warlord, predator — both near-quit): nothing in Ranks/Diplomacy/minimap shows where an empire is; island start with no visible path to docks; marches dead-end at sea. Predator skipped Day 2 03:00 in character.
22. **Free truces always accepted + Envoy Accreditation (+10% coin per truce)** = dominant opener; every AI accepts instantly with the same line; breaking costs only a 24h cooldown (strategist, diplomat).
23. **Coin too scarce for decisions** after the opening: Manifest 40, alliance ~176, AFC upgrade 70 vs ~12–23/day; manpower sits over cap earning nothing (strategist, warlord, achiever, predator).
24. Towns "captured" by just expanding onto them, no fight (predator).
25. No way to talk to empires; diplomacy feels like a price calculator (diplomat). Two separate diplomacy screens (Diplomacy tab vs Alliances panel).
26. Sector contest says "2 of 100 Houses" while Ranks lists many empires (optimiser).

## Positives
One-tap expand; victory-path screen; AI temperaments; priced alliances with "would accept / wants X more" preview and reasons; Hydrogarden/capital art and codex cards; auto-garrison checkboxes; manpower math adds up; marches now report "turned out to be impassable".

# Day 2 additions (2026-11-14, up to 18:45)

Fixed and live on staging: #2765 #2759 #2758 #2760 #2761 #2762 #2764 #2763. Open: #2767 (Show on map), #2768 (dock card).

New bugs/layout:
- Break Truce unreachable at 375px (strategist).
- Relay Beacon placement Confirm hidden under bottom nav at 375x580 (snacker quit).
- Integrity panel says +12% income, measured accrual over 4h shows none; Economy headline 36.4 vs 40.9 elsewhere (optimiser).
- Food lines sum to 8, total says 6; coin shown 3 ways on one screen (optimiser, diplomat, strategist).
- Titanium source unfindable; "Reveal Titanium" shows nothing; Resources lens has no legend (optimiser x3).
- Manifest price jumped 40→70 with no warning (oldphone).
- Truce offer popup lands during map load → accepted blind (diplomat).
- Supply deal ended silently, town went unfed (strategist).
- Neighbour border not drawn, only "Inside Linnea Reach" label (strategist).
- Tapping an unclaimable tile silently sets a waypoint (oldphone).
- Settings close cut off above screen; Tracker covers map; Manifest columns cut (oldphone).
- Chronicle auto-opens on patch notes; empty grey map ~30s after closing it (diplomat, snacker).
- Stale 0 coin still possible in tile sheet/menu (review of #2758).

Retention: predator skipped 03:00 and 14:30; snacker skipped 13:00 then quit 18:30; diplomat says Day 3 is last if raids stay unanswerable.

## Correction (owner, 2026-11-15)
- Snacker's Day 2 "lost my only town" was actually losing her **AFC** (Automated Fabrication Complex), not a town (Towns said "No towns yet" because she never had one). Finding becomes: the game didn't make clear *what* was lost — the persona couldn't tell her AFC from a town, and the loss message didn't name the AFC or say what losing it means (e.g. scout drones launch from the AFC; a replacement lands later).
