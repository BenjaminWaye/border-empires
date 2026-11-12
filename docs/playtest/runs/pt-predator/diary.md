# Jay "The Predator" — diary

## Day 1 · 16:18 · 30 min

Harness: phone viewport 375x667, screenshot frame 750x1334 (correct on first check, no shrink needed). 3D renderer.

**Why I opened it:** Lecture's over. New game, new server. Find the weakest guy next to me and eat him.
**What I did:**
- Named my empire "Reaper", picked dark red, joined the Sector Contest.
- Went straight to Ranks: power-score standings, top 10 only. I'm #25 with 7. Can't see #11–24, so can't see who's weakest. Profile cards show rank and diplomacy but no location or power.
- Commissioned "Titanium Forge" in Manifest (War branch, unlocks Fort) with my only 10 coin.
- Snaked expansion northeast to find neighbours: one tap = one tile (~10 s each), then "Expand To" on a fog tile = multi-tile path (26 tiles / 260 manpower / ~4 min).
- Path ran into a neutral town (Durngrimvault Pillar): "Town Captured" card, garrisoned it, +100 coin from a waystation, food 4, manpower cap up.
- "First Contact!" with Tove (Durnvault Stronghold) right on my new border. Staged a muster flag, it filled 150/150.
- Launch Attack on the stronghold: nice assault screen (10 vs 19, garrison +30%, town +20%, hills +20%), 22% win. Picked "Double" and the win chance stayed 22%. Confirmed. No result shown.
- "March Attack from Flag": slider to 1170 manpower showed 71%. Went all in. Tracker said "Fighting at (564,47)". Then Tove counter-attacked: red X tiles, "Being captured", my flag got taken, my town went "-1080 pop" and flipped to Tove. Two retake attempts (41%, then 86% with 870 MP) either failed silently or stalled ("No target in range").
- Chronicle: "Lost 51 tiles to Tove · −50 coin", "Your assault on Tove: 2 attacks, 1 tile taken · they seized 1 launch tile · −303 manpower".
- Bought a 12h truce from Tove for 47 of my 50 coin (Tove wanted coin first). Checked the break-truce rule: "Breaking a truce locks you out of new truces for 24h".
- Marched southeast into fog looking for a second victim. Found nothing, spent ~400 manpower on empty land. Logged off.

**Confusion points:**
- Ranks only shows top 10 + me. The one guy I actually fought (Tove) isn't on the board, so I never learned how strong he was. Stuck the whole session, never recovered.
- Tove's tile count disagreed between screens. Diplomacy said "7 tiles", then "19", then "20". The attack sheet said his connected region was 17, then 31. War tally said "0 tiles Tove took from you" while the Chronicle said I lost 51. "you 1" next to Tove's count: no idea what the 1 is. Never figured out the real balance of power.
- Normal/Extra/Double attack strength didn't change the win %. Paying double for the same odds makes no sense. Only the march slider moved the odds (60 MP 11% → 1170 MP 71%). About 2 min to work out the slider was the real lever.
- First "Launch Attack" + Confirm gave no outcome at all: no win/lose card, flag still 150/150. Later a region attack was offered, accepted, then refused with "Attack blocked: stage manpower on this tile first". Why offer it then?
- No win/loss result screen for any fight. I pieced it together from tracker lines and a Chronicle list that's only two lines tall on my phone.
- Muster-flag odds didn't change after the flag filled (22% before and after).
- "Expand To" quietly became "March To" (needs a flag) after first contact. Got used to it in about 1 min.
- Tapping an unowned tile expands into it instantly with no confirm. I spent manpower by accident twice while trying to inspect tiles.
- AFC said "1 upgrade ready", but every choice needs a module I don't own. Not actually ready.
- My nation colour: I picked dark red, but my badge/avatar shows blue. Tove's avatar changed red → gold when the truce started. Colours don't tell me who's who.
- "Beyond your reach" on my own frontier tiles. Never explained.
- "Planetary Defense": no idea what that is (turns out barbarians, from the upgrade's long text).
- Diplomacy said "Pleased · At war. Tove is at war with you." and "Truce · 12h left" at the same time.
- Manpower panel showed 1584/870 "Full", over the cap.

**Almost-quit moments:**
- ~16:41, losing the town. I committed 1170 manpower at 71% and never saw a "you won/you lost". Ten seconds later my own town was gone. Hit hard with zero explanation.
- ~16:46, marching into empty fog for minutes, the slow progress-bar feeling. Didn't quit because I want revenge on Tove.

**Delights:**
- Assault screen: attacker vs defender strength with each modifier listed. Exactly what I want.
- March slider showing win chance live as you pour manpower in. Big all-in decisions feel weighty.
- "Enemy muster flag near your border" alert, red X tiles, "Being captured", little troops on the map. There IS drama.
- Truce deal-builder: "Tove would refuse: wants about 47 more coin" → Suggest deal → accepted. Readable AI diplomacy.
- "How manpower works": batch every 4 hours. That's my raid clock.
- Neutral town capture card with pop/coin/manpower numbers.

**Time to first meaningful action:** ~90 s (load + name/colour + join contest + first expansion tap). First combat ~13 min in (first contact with Tove).
**Tech issues:**
- Error toast "SIMULATION_UNAVAILABLE: command could not be queued in simulation. Local action progress was rolled back." during the Tove fight.
- Chronicle "Yours" list area is ~2 lines tall at 667px height. You have to scroll inside a tiny box (layout).
- Diplomacy "No empires met yet" squashed into a narrow column. Tile names wrap badly in the tile sheet ("Grain (566, / 49)").
- Bottom nav highlighted Manifest while the Towns screen was open.
- Toasts ("Territory Claimed", "Enemy muster flag") pile up over the map centre. Close-X taps sometimes fell through to the map and triggered an expansion (possibly harness: screen lagged one action).
- First "Confirm attack" seemed not to register; the assault screen stayed up for ~5 s (possibly harness lag).
- "Center" button on the enemy-muster alert didn't move the camera while the AFC screen was open.
- Chronicle World tab says "fiercest fighting: 1 flip involving Gerald", right after I lost 51 tiles. World recap and rank (#18 vs #19 vs #25) look stale or inconsistent.
- No low-FPS / switch-to-2D prompt seen.

**Exploits / degenerate notes:**
- Snake-expansion into fog (one long Expand To) finds neutral towns and enemies cheaply.
- All-in march: dumping all manpower turns 11% into 71–86%, so there's no reason not to go all in except the counter-attack.
- Truces cost the AI's asking price up front (my coin left the moment I offered). Breaking one = 24h truce lockout. Pay-then-break could be a cheap way to time a raid; to test on Day 2.

**Refill timing:** Manpower panel → "How manpower works": one batch every 4 h (+146/batch for me). No countdown to the next batch visible, so I can't time a 03:00 raid exactly. My 12h truce with Tove runs to ~04:50, so a 03:00 hit means breaking it.
**Mood:** 5
**Open it again tomorrow?** Y. Tove took my town and I want it back; the march-slider combat has teeth. But if I can't see Tove's strength or get a clear "you won/lost" next time, I'm done.
