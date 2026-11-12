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
