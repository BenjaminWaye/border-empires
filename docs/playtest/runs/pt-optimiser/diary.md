# Priya — diary

## Day 1 · 15:30 · 2 min (about 22 taps, wall clock 16:15:20–16:17:24)

**Why I opened it:** Between meetings. Quick peek to find out what the numbers are before tonight's proper planning session.
**What I did:**
- Loading screen ("Preparing shaders… step 4 of 5"), then a sign-in screen. Renamed my empire from `pt-optimiser` to Ledgerhold and picked cyan.
- "Choose your sector" screen: one open contest ("Counting Houses…"). Tapped Join.
- On the map: tapped the coin counter. The Economy panel says Coin 10.0, +10.0/day from the Automated Fabrication Complex, upkeep none. Food 0/0, no tiles yet.
- Tapped the manpower dial (2,800, Capacity 870). The Manpower panel shows 2800/870 "Full", +146 per batch. Cap is Starting Capital +720 and AFC +150, which adds up to 870. Regen is +96 and +50, which adds up to 146. "How manpower works" says a batch is paid every 4 hours, fed towns raise cap and regen, and manpower gates attacks.
- Tapped Integrity (100%). It says "Great shape, tight blob, full income bonus" and explains open sides well. Underneath: Garrisoned tiles 1, then 4 (open sides, I think), walls 0, tile-to-tile borders 0, and "Show weak tiles (1)".
- Tapped a forest tile in my land: "Your frontier". The main button is "Build Relay Beacon: 70 m.p. · garrison + build · instant total". Under Build there is only Fortify (Palisade 1.35x needs no tech; Forts 2.5x+ stop failed attacks costing the origin tile), and it's locked by "Need a free FOOD slot".
- Couldn't close the Build sheet. No ✕, and tapping the dimmed map did nothing (2 taps). Back/Escape closed it.
- Victory race ("The Duke's Seat", hold any path past the line for 24h). Town Control needs 200 towns. Economic Ascendancy needs ≥1000 coin/day and a 33% lead. Resource Monopoly needs 80% of one resource (4/594 FISH leads). Maritime Supremacy needs 43 garrisoned docks. Diplomatic Dominance needs 55,979 alliance tiles (66%).
- Opened the Dev slots tracker: 0/3, 3 free. Then stopped.

**My running model (to check next session):**
- Income: I think coin = 10/day flat from the AFC for now. Prediction: tonight I'll have about 10 + (hours elapsed / 24 × 10). Roughly 13–14 coin at 21:00 if nothing else pays yet.
- Manpower: +146 every 4 h, capped at 870. I'm at 2,800, which is over the cap. Prediction: I get no regen until I spend below 870. Is the extra a one-off starting bonus? The panel doesn't say.
- Long-term goal: Economic Ascendancy, 1000 coin/day. At 10/day that's 100x. I need to find out what raises coin/day.

**Confusion points:**
- 2800/870 shown as "Full". Current is 3.2x the cap and nothing explains why. I spent about 20 s on it and didn't work it out.
- Integrity is 100% "tight blob, few open sides" with 1 garrisoned tile, 4 (open?) sides and a weak tile flagged. One tile with all 4 sides open isn't a tight blob. The text and the numbers don't reconcile. Unresolved.
- Fortify needs "a free FOOD slot". I expected fortifying to cost manpower or coin, not food. Food is 0/0, so I can't fortify at all yet, and the screen doesn't say how to get a food slot. Unresolved, parked for tonight.
- Relay Beacon is the big gold button, but the tile panel doesn't say what a beacon does. It only shows cost.
- Sign-in screen stacks "Sign in to your empire / Choose your preferred method" on top of "Found your first standard". There's only a name field, and I couldn't tell which of the two flows I was in.
- Victory race: "Alden leads 0/43 docks". How do you lead at 0?
- Sector screen showed "Counting Houses…" as if it was still loading.
- What's "AFC" on the bottom bar? Presumably Automated Fabrication Complex, but it's never spelled out next to it.

**Almost-quit moments:** None. I was mildly annoyed when the Build sheet wouldn't close by tapping outside it.
**Delights:**
- The Economy and Manpower panels show their sources and modifiers, and the cap and regen sums add up. That's the spreadsheet-grade transparency I want.
- The Integrity explainer ("What is an open side?") is clear and rewards the turtle play I like.
- Victory paths have concrete numeric thresholds, so I can pick one and plan for it.
**Time to first meaningful action:** About 45 s from load to the Economy breakdown. About 60 s including sign-in and sector join. I didn't take any game action this session (no build or garrison).
**Tech issues:**
- Viewport 375x667 (frame 750x1334 confirmed, no shrink needed).
- Load took about 7 s with a shader-prep step.
- The screen often lagged one action behind. Several taps (coin counter, name entry, "How manpower works") only showed up on the second screenshot. Possibly harness.
- The Build sheet has no visible close control. The accessibility text says "Right-click or ESC to close", which is a desktop-only hint, and tapping the backdrop did nothing. Not harness; on a phone without a back gesture you're stuck.
- No low-FPS 2D prompt appeared.
- The 3D map is drawn very small at phone size (my land is a thumbnail in the middle), so tapping tiles precisely will be fiddly.
**Mood:** 7
**Open it again tomorrow?** Y. The numbers mostly reconcile and the panels are honest. I want to come back tonight to work out food slots and the manpower-over-cap mystery before I commit to Economic Ascendancy.

## Day 1 · 17:25 · 3 min (about 24 taps, wall clock 17:26:43–17:29:33)

**Why I opened it:** Quick check-in between meetings. I wanted to test my coin prediction and work out where "food slots" come from.
**What I did:**
- Loaded the game (about 9 s, "Placing towns and structures… step 3 of 5"). Coin showed 10, food 0, Integrity 100%, manpower 2,800 / Capacity 870.
- Opened Economy. Coin was 10.5 at +10.0/day from the AFC. Food 0/0, "From: No tiles yet".
- Opened Towns ("0 towns, No towns yet") and the food counter (it opens the same Economy panel). Neither says how to get food.
- Opened the magnifier button. It's a minimap ("Tap a place to go there") with Terrain/Diplomacy/Resources lenses. The Resources lens has no legend.
- Tapped my forest tile (627, 272), then the underlined "Your frontier" label. The tooltip finally explained it: frontier "produces nothing" until garrisoned; garrisoned tiles make their town, resource and buildings work. This answers this afternoon's food mystery: I have 1 garrisoned tile and nothing productive yet.
- Tapped "Stage Muster" expecting an explanation. It acted straight away with no confirm: a flag at (627, 272) "Hold" filled 0→150 over about a minute.
- Watched manpower in the panel and tracker. The panel also lists "Active Muster Flags", but that row is hidden behind the bottom nav bar and the panel won't scroll further.
- Tapped what I thought was my own lower-left tile to look at the flag. It started "Expanding to (626, 273)" (6 s), again with no confirm. The claim landed and a "Dock Discovered!" tooltip appeared: docks generate coin and link to other docks across the sea. Dismissed it.
- Re-checked Integrity. It still says 100% "tight blob" with Garrisoned tiles 1 and Open sides 4. Closed it and stopped. Manpower ended at 2,640.

**My running model (check vs. prediction):**
- Coin: predicted 10 + elapsed/24×10. From 16:16 to 17:27 is 71 min, so 10.49 expected and 10.5 shown. **Reconciles.** The HUD rounds it (it showed "10", then "11" a bit later at about 10.5), so trust the panel, not the HUD.
- Food/production: frontier = 0 output. Only garrisoned tiles produce. The Relay Beacon (70 m.p., "garrison + build") is probably how I convert frontier into producing land. Prediction: beacon one tile and Food goes above 0/0, which should unlock Fortify's "free FOOD slot". Test tonight.
- Manpower: **does NOT reconcile.** The flag filled to 150, plus one expansion, yet the pool fell 2800→2756 while the flag went 0→136, then 2756→2666 at the moment I expanded, then →2640. That's 160 gone in total, so either 150 flag + 10 expand or some other split. In the panel the flag row read "69 / 732" and later "93 / 744", while the tracker read "115 / 150" for the same flag. Two different denominators for one flag, and the flag fill doesn't track the pool drop. I can't build a model from this.
- Long-term: Economic Ascendancy still. Docks generate coin and I apparently have one nearby (the coast is east of my land). That's tonight's lead.

**Confusion points:**
- Stage Muster: I tapped to learn what it was and it executed. I expected a description or a confirm. It's not clear what a muster flag is for (defence? attack staging?) or how to cancel it. Unresolved, and the flag is still holding 150 manpower.
- I tapped near my own border to inspect a tile and it expanded into a neighbouring tile with no confirmation sheet. For a turtle player, one-tap irreversible land grabs are scary. On a thumbnail-sized 3D map I can't tell my tile from the one next to it.
- Muster flag numbers: the tracker shows x/150, the Manpower panel shows x/732→744, and pool deltas don't match flag fill (see model). About 60 s spent, not recovered.
- Integrity is still 100% "tight blob" with 1 garrisoned tile and 4 open sides. Same contradiction as this afternoon.
- Food counter and coin counter open the same Economy panel. Fine, but Food says "No tiles yet" when I do own tiles. It should say "No garrisoned productive tiles yet".
- Resources minimap lens: coloured pixels, no legend.

**Almost-quit moments:** Mild. Two irreversible actions fired from taps I meant as "inspect", and the manpower ledger stopped adding up straight after. That's two of my quit triggers brushed in one session (numbers that don't reconcile, rules discovered by accident). Not quitting yet because coin reconciled perfectly and the frontier tooltip was excellent.
**Delights:**
- Coin prediction landed to the decimal. The model works.
- The "Your frontier" tooltip (Frontier / Unclaimed / Garrisoned) is the clearest rules text so far and solved my main question.
- The tile sheet now has a visible ✕ close button (this afternoon the Build sheet didn't).
- The Dock tooltip gave me a concrete coin lead for my victory path.
**Time to first meaningful action:** About 15 s to the Economy panel (prediction check). About 2 min to the first game-state change (the accidental muster).
**Tech issues:**
- Viewport 375x667 (frame 750x1334 confirmed, no shrink needed).
- Load about 9 s. No low-FPS 2D prompt.
- The screen lagged one action behind again (Economy close, minimap open both only showed on the next screenshot). Possibly harness.
- Manpower panel: the bottom "Active Muster Flags" row sits under the bottom nav bar and the panel won't scroll to reveal it. Layout bug.
- The Dock tooltip plus "Territory claimed" toast overlapped the open Tracker dropdown, so three layers were stacked on a phone screen.
- The HUD coin display rounds (10.5 showed as "10", then "11"), which disagrees with the panel at a glance.
- Map tiles are tiny at phone size. My "inspect my tile" tap landed on the neighbouring unowned tile and expanded. Probably genuine (the 3D map is a thumbnail, not harness offset).
**Mood:** 6
**Open it again tomorrow?** Y, tonight in fact. Coin reconciles and I now know frontier vs garrison, so I have a plan (beacon a tile, find the dock). But one more ledger that doesn't add up, or another one-tap action I didn't mean, and my trust goes.

## Day 1 · 22:20 slot · 13 min (about 60 taps, wall clock 22:36:29–22:49:51)

**Why I opened it:** Evening planning session. I wanted to check my coin and manpower predictions, solve the food/fortify mystery, and commit to Economic Ascendancy.
**What I did:**
- Load dropped me on the "Choose your sector" screen again even though I'd joined this afternoon. I tapped Join, it said "Joining… setting up your empire" for about 8 s, then my existing land loaded (Chronicle showed the 17:29 claim).
- Coin was 10.0 at +10/day. Manpower 2,720 / cap 870. The muster flag from this afternoon was gone from the tracker.
- Tapped the AFC tile and read every tab. **AFC upgrades** is a 5-tier loadout; tier I is a choice of Frontier Doctrine / Dwarf Kingdom / Dewildernisation / Mercantile Charter / Clockwork Stipend, each 40 coin plus a named prerequisite. **Modules** is 8 sockets, and tapping one did nothing (2 taps). **Buildings:** Relay Beacon "first 5 instant, 50 m.p., grants a smaller attack bonus". **Actions:** finally explains Muster ("accumulate up to 150, switch to Advance to auto-attack"). **Crystal:** Aether Wall, free, 20 min, up to 3 borders.
- Towns showed I now own **Copperspire** (pop 17,679, 0 gold/day, unfed). Garrisoned it (20 m.p.), then ticked "Garrison these automatically" and the 5 town plots garrisoned (100 m.p.).
- Food went to "4 / 0 Short 4", town "unfed, growth paused". I found a FISH tile, ticked "Garrison fish tiles automatically", and all 4 fish tiles garrisoned. Food 4/8, coin jumped to +29.2/day.
- Read Integrity in full (formula, perfect-blob number, income effect).
- Town card → Fortify → tier picker → **Palisade** on the town (30 m.p., 1 FOOD, ×1.35).
- Victory race: **I lead Economic Ascendancy** (29.2 vs 24.5 coin/day, "closest path 3%").
- Expanded to an unclaimed fish (631, 247) via a proper "Expand To" sheet (20 m.p., 2 steps). It became frontier but **"Garrison — Outside your reach"**. Tried Garrison Many: "Select frontier tiles" selected 0 (2 taps). Manually selecting the fish said "Outside your reach". I garrisoned the neighbouring tile instead, and the fish was still out of reach. Gave up after about 3 min.
- Opened **Manifest** (the tech tree) and found what the mystery prerequisites are. Commissioned Industrial Tooling Module (10 coin), which unlocks the Manufactory.
- Built 2 **Manufactories** on town plots. Ended at 20.2 coin, **+35.0 coin/day**, food 7/8, manpower 2,056 / cap 1,086, Integrity 90%.

**My running model (prediction vs. what happened):**
- Coin: predicted about 12.6 at 22:36 (10.5 at 17:27 + 5 h × 10/24). **Actual 10.0. FAILED.** Coin went *down* by 0.5 while I was away (the server outage may explain it, so I'm not counting it hard, but nothing on screen says so). After the reload it ticked normally (10.0 → 10.1 → 10.2).
- Garrison town → cap 870→1,086 and regen 146→218. **Cap HELD exactly.** Bonus discovery: a cap increase is added to the current pool too (2,720 − 20 + 216 = 2,916, matched).
- Garrison 5 plots = 100 m.p.: **held** (2,916 → 2,816). Four fish = 80, palisade 30: **held** (→ 2,696). Expand 2 tiles = 20: **held**.
- Beacon 70 vs 50: **reconciled.** 70 = 20 garrison + 50 build, and the town card says so.
- Integrity: 11 tiles × 4 = 44 sides = 19 open + 7 walls + 9×2 shared. **Reconciles.** Income effect is linear, −15% at 0 to +15% at 100; 93% → +12.9% ≈ "+13%". **Reconciles.**
- Town growth: (100,000 − 17,679) / 6.78 per min ≈ 8.4 days vs "City in ~9d". **OK.**
- Manufactory: predicted coin/day 29.2 → 32.1 → 35.0 (+1 flat and +10% of the 19.2 town base each). **Both exact.** +10 instant coin each: **held.**
- **Manufactory manpower: card says 150, it charged 300. Twice, reproducibly** (2,656 → 2,356 and 2,356 → 2,056, nothing else in flight, no refund on completion). This is the one ledger that doesn't add up tonight.
- Manifest costs escalate (the other item went 10 → 40 the moment I bought one). The "Next 10 Coin" header hints at it, but no item says so before you buy.
- Integrity bonus vs. Towns line: the Towns base stayed 19.2 when Integrity went 93% → 90%. I can't tell whether it's applied, cached, or rounded. Open question.
- **New plan:** Economic Ascendancy. 1,000/day ÷ ~3/day per Manufactory doesn't scale with one town, so I need more towns and fed food. Save 40 coin (about 1 day at 35/day) for Mercantile Charter (+50% coin on the first 3 towns). That needs "Reserve Custody Cadre"/"Hyperfeed" from the Manifest first.

**Confusion points:**
- "Outside your reach" / "Beyond your reach" on my own frontier fish tile. Requirements list "Garrison, Owned tile" and I meet both. No tooltip on the badge or under "Your frontier". I tried garrisoning a neighbour, then Garrison Many. About 3 min, **not recovered.** I spent 20 m.p. claiming a tile I can't use. That's a rule I can only learn by failing.
- Garrison Many's "Select frontier tiles" selected 0 tiles twice with no message (presumably all out of reach?).
- A tap to inspect the south green tile started "Expanding 7s" with no confirm. **Third accidental land grab today.** Yet another unclaimed tile, two steps away, showed a proper "Expand To" sheet. I can't predict which behaviour I'll get.
- The HUD food number changes meaning: orange "4" = shortfall, green "4"/"3" = free slots.
- Towns list says pop 17,679 / **10,000,000**; the town card says 17,679 / **100,000**.
- The town card's Coin cell showed "+19/day" in one view and "—" in another while Economy said Towns +22.1. A plot card (629, 241) offered "Remove Palisade" for a palisade on (628, 240).
- Chronicle "Last 24 hours: 0 towns" while I own Copperspire.
- Fish tiles "4 free left" on the garrison button. Free what?
- The Towns list column says "Gold/day"; everywhere else says Coin.
- The Resources lens still has no legend, and once picked it stays on in the main map.

**Almost-quit moments:** Twice. (1) Coin had gone backwards from my afternoon check: my first number of the night failed to reconcile. (2) The Manufactory double-charge right after "Outside your reach". Two of my quit triggers (unreconciled numbers, rules discovered by losing) in ten minutes. I stayed because almost every other number tonight reconciled to the decimal, and two automation checkboxes saved me about 9 taps.
**Delights:**
- "Garrison these automatically" (town plots) and "Garrison fish tiles automatically" each did 4–5 garrisons in one tap. Exactly the anti-busywork I asked for.
- The Fortify tier picker is perfect: defence multiplier, manpower, time, upkeep and tech requirement all on one card.
- The Integrity panel: open sides, walls, borders, the perfect-blob target, the 100% threshold and the linear income effect. I verified every number by hand.
- My coin/day predictions landed exactly (32.1, 35.0). Watching "You lead Economic Ascendancy" appear after one evening of turtling felt great.
- The Manifest finally explained the "Requires X" items, and the Manufactory/Hydrogarden cards spell out their modifiers.
**Time to first meaningful action:** About 25 s to the Economy check (prediction test). About 2.5 min to the first deliberate game action (garrisoning Copperspire).
**Tech issues:**
- Viewport 375x667 (frame 750x1334 confirmed, no shrink needed).
- Load showed the sector-join screen again for an existing empire; about 8 s "Joining…" before the map. (The server was briefly down earlier, which may explain it.)
- Manpower panel: "Active Muster Flags" is still hidden under the bottom nav and won't scroll (same bug as 17:25).
- Town card (on the town tile itself): the Build list sits below the fixed bottom buttons and can't be scrolled into view. I could only reach Manufactory by tapping a plot tile.
- AFC module sockets: tapped socket 1 twice, nothing happened. Possibly harness, but other taps landed fine.
- Hydrogarden/Manufactory info modals: the ✕ is half off the right edge at 375 px.
- The "Your frontier" tooltip squeezes the "Beyond your reach" badge and ✕ into the middle of the card.
- Escape closed two layers at once (overlay + tile sheet), so my next "close" tap landed on the map and opened an unexplored tile.
- No low-FPS 2D prompt. The screen-lag-by-one was much less noticeable tonight.
**Mood:** 7
**Open it again tomorrow?** Y. My empire finally has an engine (+35/day, fed town, palisade) and I'm leading my chosen victory path. The transparency is the best I've seen in a mobile game when it works. But I'll go in with a calculator for every build cost, because the Manufactory card lied to me twice about manpower, and I still don't know what "reach" is.
