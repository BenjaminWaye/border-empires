# Priya — diary

## Day 1 · 19:37 slot (played 20:17–20:20 wall clock) · ~3 min

**Why I opened it:** A peek before work, to learn the numbers before tonight's deep dive.
**What I did:**
- Loaded straight onto the map. My nation (Aeldormere Bower) already existed, so there was no setup screen. Header: coin 10, food 0, Integrity 100%. Manpower circle: 2,746, "Capacity 870, over cap".
- Opened Manpower: cap 870 = AFC baseline 720 + Automated Fabrication Complex 150. Regen +146 per 4h batch = 96 + 50. Both reconcile. "How manpower works" explains that the landing reserve can push you over cap, and no batch is paid until you spend below it. Clear and honest.
- Opened Economy: coin +11.5/day = AFC +10.0 + Empire Integrity +1.5. Reconciles. Food: "Garrison a grain or fish site", with a "Find on map" button.
- Find on map → grain (58,208), unclaimed. Details: +1 FOOD, requires Garrison on an owned tile. Expanded (10 manpower, ~8s). Then expanded the neighbouring grain (57,208) as well, another 10.
- Read House Charges: 3 sealed secret goals, keep 2, swap until Sat 20:17. +1 Domain per ◆ difficulty. Kept: "Three Metropolises of The Khazhold Expanse" (0/3 held) and "Copperergate Waste" (garrison 75% = 0/180 tiles, Rare, +3 Domain). Third card: "Road of Silwenvale and Thalanrielwatch" (◆◆). Left them as they are for tonight.
- Owned grain (58,208): Garrison greyed out, "Outside your reach". The ⓘ says reach is 3 tiles from garrisoned towns and 5 from Relay Beacons, over land only. Ticked "Garrison farm tiles automatically from now on".
- Reloaded. Chronicle: "Since you left: Gained 2 tiles". Food now 0/1, "1 free", from one grain site.

**My running model:**
- Coin/day = 10 (AFC) + 1.5 (Integrity). Prediction for tonight: ~10 + 11.5 × (hours/24) ≈ 15 coin by 22:00, if nothing else changes.
- Manpower: I'm over cap, so no regen until I'm below 870. At 10 per expand I have ~180 expands of buffer. Regen only matters after that.
- Food: +1 per garrisoned grain tile. Only tiles within 3 of a garrisoned town can be garrisoned.
- **Didn't reconcile:** manpower went 2,746 → 2,706 (−40). I made two expands (−20). The other −20 presumably paid for an auto-garrison, but no number was shown to me. I need to find the garrison cost tonight.

**Confusion points:**
- Expand To on grain (58,208) gave no warning that the tile was outside my reach, so I paid 10 manpower for food I can't collect. I only found out afterwards. Stuck ~20s; I recovered by reading the ⓘ.
- Each grain field is several separate tiles (57/58,208, 57,209…), and each needs its own Expand tap. Fine for now, but it'll add up.
- House Charges panel: the first scroll showed only the "Keeping 2 of 3" banner over an empty area. The cards appeared only after I jumped to them. ~10s. Possibly harness (scroll position or lazy render).
- The coin source was labelled "Automated Fabrication Complex +10.0/day" on the first load and "Other +10.0/day" after the reload. Same number, different label. Why?
- Header food shows "1", but the panel says "0 / 1 · 1 free". It's unclear whether 1 is income, stock or capacity.
- The guide moved 3/16 → 4/16 "Drag the map to look around" although I never dragged the map.

**Almost-quit moments:** none. The 40 vs 20 manpower gap irritated me, but it's small.
**Delights:** Manpower and coin breakdowns are itemised and add up exactly. The "How manpower works" text answers the over-cap question directly. The auto-garrison farms checkbox is exactly the busywork killer I want. House Charges give me a long-term goal with a stated payout (+1 per ◆).
**Time to first meaningful action:** ~60 s (first expand onto grain, after reading two panels).
**Tech issues:** The pane scaled the phone at 375x667 and 375x580 (frame 800x600), so I settled on 375x540 (frame 750x1080). Sometimes the screenshot lagged one tap behind (possibly harness). The charges toast and the 0/2 charges badge overlapped the tile sheet and covered part of the reach tooltip text. "Securing session" took ~3s on reload. No 2D-switch prompt.
**Mood:** 7
**Open it again tomorrow?** Y. The numbers mostly add up and there's a goal. Tonight I want the garrison cost, a way to see reach before expanding, and a decision on which charges to keep.

## Day 1 · 22:10 slot (played 23:37–~23:46 wall clock) · ~9 min, ended early by a harness usage limit

**Why I opened it:** The deep evening session. I wanted the garrison cost, a way to see reach, and a decision on charges.
**What I did:**
- Loaded in: coin 11, food 1, Integrity 100%, manpower 2,706/870. **Prediction check:** I expected ≈10 + 11.5 × 3.3h/24 ≈ 11.6. Actual 11. ✔
- Towns tab: my only town, Aeldormere Bower, was **"Not garrisoned: no coin or growth"**. That's why my grain was "outside your reach" yesterday. Garrison button: "0 coin, 180 manpower (town + 8 around) • Instant (9 free left)".
- Garrisoned it. Two "Town survey" popups followed (crystal west, umbrite south). Results: manpower 2,706 → 2,606 (**−100, not the quoted 180**). Cap 870 → 1,050 (+180 Town), batch +146 → +206 (+60 Town). Integrity 100% → 90%. Food 1 → briefly 0 → 2. Town growth now +8.89/m, "City in ~7d".
- Integrity panel: 24 garrisoned tiles, 34 open sides, 0 walls, 31 shared borders (24×4 = 34 + 31×2 ✔). "Perfect blob would have 20, 100% at ≤25, you have 34". A 90% floor applies until 50 garrisoned tiles. +12% income.
- Economy: coin +29.1/day = Towns 16.0 + AFC 10.0 + Integrity 3.1 (12% of 26 ✔). Food 4/6, "2 free", grain ×6 = +6, town support 4. **So the header food number = free slots.** That answers yesterday's question.
- Manifest (research, paid in coin, 0/42, next 10 coin). Compared Hyperfeed Seedstock (Hydrogarden, +2 FOOD slots on a grain tile) with Industrial Tooling (Manufactory: 150 manpower, upkeep 1 food slot, 1 min build, +10 coin once, +1/day, +10% town coin, stacks). Commissioned Industrial Tooling (11 → 1 coin). The next manifest costs 40.
- AFC Upgrade I (choose 1 of 6, permanent this campaign): picked Exchequer "Founding Concession": first 3 towns +50% coin and need 2 fewer FOOD slots. **Predicted** Towns 16 → 24 and food used 4 → 2. **Actual:** Towns +24.0, Integrity +4.1, total +38.1/day; food 2/6, "Waived by upgrades −2". ✔ exact.
- Town → Build → Town Support: queued 3 Manufactories and 1 Farm Plot (150 manpower each, +1 FOOD slot, no upkeep). Each build was 3 taps: Build → Build here → Place another. Manpower 2,606 → 2,006 (4 × 150 ✔). Each finished Manufactory paid +10 coin (1 → 11 → 21 → 31 ✔).
- House Charges: the Road of Silwenvale & Thalanrielwatch (◆◆) is in fog just west of my border, very close. I was about to compare it with the Metropolises card's location and probably swap. Cut off before deciding. Still keeping Metropolises + Copperergate.

**My running model:**
- Coin/day = Σ towns (base × 1.5 Founding Concession × (1 + 0.1 × Manufactories)) + AFC 10 + Manufactories 1 each + Integrity bonus (~12% at 90%). With 3 Manufactories I predict town ≈ 24 × 1.3 = 31.2, + 3 + 10 = 44.2, + 12% ≈ **49.5/day** next check.
- Garrison costs 20 manpower per tile. I think the −100 meant 5 of the 9 tiles were new (4 already garrisoned), but the button quoted 180 and didn't say so. "9 free left" is unexplained.
- Food slots are the binding constraint on Manufactories. Farm Plots (+1 slot, no upkeep, 150 mp) convert surplus manpower into Manufactory room. 8 support plots per town.
- Manpower: still +956 over cap, so no regen yet.

**Confusion points:**
- Nothing on the map or HUD told me my starting town was ungarrisoned (earning 0 coin, 0 growth) until I opened the Towns tab. I lost a session's worth of income. That's the "rule you discover by losing" kind of thing. Recovered by reading Towns, ~10s.
- Garrison quoted 180 manpower and charged 100. "Instant (9 free left)" — 9 free what?
- Integrity dropped 100 → 90% *because* I garrisoned. That's correct per the panel, but it felt like a punishment for the right move until I read it.
- Manifest detail card is a ~130px scroll window at this phone size. The effect ("what does Hydrogarden actually do") is only reachable via a small "About" icon. The structure sheet's Modifiers/Cost were cut off and hard to scroll (scroll direction acted inverted at times, possibly harness).
- Town build list is a thin strip with the "Build Manufactory / Place another" bar pinned over the next row.
- Founding Concession short label "−2 FOOD slots each" reads like a penalty. Only the expanded text says it's a *reduction in need*.
- House Charges cards again took ~3s to render below the banner (lazy render; same as yesterday).
- "Dev 3/3 → 2/3 → 1/3" counter in the corner: never figured out what it counts.

**Almost-quit moments:** none. The ungarrisoned-town discovery stung, but the payoff after fixing it was big.
**Delights:** Almost every number reconciled exactly, and my two predictions (Founding Concession, Manufactory payouts) hit to the decimal. Build placement auto-picks a plot, shows the 8 glowing plots and offers "Place another": low tap count. The Integrity panel shows the full open-side arithmetic. Income went 11.5 → 38.1/day in five minutes of good decisions. That's my kind of game.
**Time to first meaningful action:** ~40 s (garrisoning the town after spotting "Not garrisoned" in Towns).
**Tech issues:** Pane scaled 375x540 to 800x600 this time. Settled on **375x500 (frame 750x1000)**. Screenshots frequently lagged one action (possibly harness). Wheel scroll sometimes moved panels the wrong way (possibly harness). No 2D-switch prompt. Session ended early by a harness API usage limit (~9 min of the 30).
**Mood:** 8
**Open it again tomorrow?** Y. I have a model that predicts, a 49.5/day prediction to check, a 40-coin Hydrogarden plan, and a charge swap to decide before Sat 20:17.

## Day 2 · 08:50 slot (played 08:56–09:00 wall clock) · ~4 min

**Why I opened it:** Morning check before work. I wanted to verify my 49.5/day prediction and see if the Manufactories paid off overnight.
**What I did:**
- Loaded in: coin 35, **food −5**, Integrity 100%, manpower 1,946/1,050. Guide at 11/16, charges toast on top.
- Economy: coin +38.3/day (Towns 24.0, AFC 10.0, Integrity 4.3). Food **7/2, "Short 5"**. The source was "Farm Plot +1, Grain site +1", where last night it was "grain ×6". "Manufactory ×3 · 3 dormant". A second later the panel redrew itself: food 5/2, short 3, a "Waived by upgrades −2" line appeared, and Integrity changed 100% → 92%.
- Chronicle: Last 24h **+12 claimed, −53 lost**, 0 towns lost, 4 built. Roughly twenty entries, all "Lost N tiles to Planetary Defense", every 5–10 minutes overnight up to 07:16, at (60–64, 205–213). That's my grain fields, right next to the town.
- Tapped a lost tile: SAND (64,209), Hostile, Planetary Defense, frontier, "Attack Connected Region (91)", ODDS 100%, Launch Attack. Details only said "Frontier territory — not yet garrisoned". It showed no manpower cost, so I didn't attack.
- Fixed food instead. Opened Town → Town Support → Farm Plot ×3 (Build here → Place another, 2 taps each after the first). Manpower 1,946 → 1,496 (3 × 150 ✔).
- Watched the plots finish (~1 min). Food 5/2 → 5/3 → **5/5 Full**. Manufactories went from 3 dormant to 2 to 0. Coin/day 38.3 → 42.1 → **49.7**.

**What happened while I was away:** The game told me "−53 lost" in the Chronicle and a red food number. It did NOT tell me *why* in any plain way. A hostile empire called "Planetary Defense" ate about 53 tiles of my unfenced frontier, including 5 of my 6 grain tiles. That starved the food slots, which put all 3 Manufactories to sleep. The Diplomacy page still says "You haven't met any other players yet", so who are they? There was no alert, no push, and no map warning before it happened.

**My running model / prediction check:**
- Predicted coin/day **49.5** → actual **49.7** once food was restored ✔ (Integrity came out at 5.5, slightly higher than my 12% estimate). The formula holds: Towns = 24 × (1 + 0.1 × 3) + 3 = 34.2 ✔. The one-plot step also fits: 24 × 1.1 + 1 = 27.4 ✔.
- **Didn't reconcile:** coin stock. At ~23:46 I had 31. Over 9.2 h at ≥38/day I'd expect ~45. I have 35 (+4). Did income stop while food was short? Nothing says so.
- **Didn't reconcile:** manpower 2,006 → 1,946 (−60) with no action from me. Maybe re-garrison or defence spending? Not shown anywhere.
- Town list said "34.2 coin/day" while Economy said Towns +24.0. The list shows the *potential* (non-dormant) figure. Two numbers for the same thing, unlabeled.
- New model: food slots are the chokepoint, and land loss → grain loss → dormant buildings. My income depends on frontier tiles I can't protect.

**Confusion points:**
- Food −5 in the header → no explanation on screen until I opened two panels. ~30 s, recovered.
- Economy panel values jumped (7/2 → 5/2, Integrity 100 → 92) a second after opening. Which is true?
- "Planetary Defense": who are they? Hostile, 91-tile region, 3 tiles from my town centre, yet "no players met". The attack sheet shows odds but no cost. I would not launch blind.
- Chronicle "Show" didn't close the Chronicle panel, so I couldn't actually see the tile on the map.
- Charges toast reappeared 3 times after I closed it.
- Two of my taps landed on the map after a panel closed. Both selected hostile tiles and put up a giant floating "LAUNCH ATTACK" button. One bad tap and I'd have started a war (possibly harness lag, but the button is scary-large).

**Almost-quit moments:** Seeing −53 lost. "Losing my core to an attack I had no counter for" is my quit trigger. The town survived, so I stayed, but I'm uneasy. Overnight I had no way to know or respond, and nothing told me how to defend frontier tiles.
**Delights:** The Farm Plot fix was fast and the numbers snapped exactly to my model (49.7 vs 49.5 predicted). Dormant/short labels told me exactly which buildings were idle. The build flow with "Place another" is low-tap.
**Time to first meaningful action:** ~90 s (first Farm Plot queued, after Economy + Chronicle).
**Tech issues:** Pane scaled 375x500 to 800x600 this time. Settled on **375x460 (frame 750x920)**. Panels/map lagged one action. Two taps fell through to the map after a panel closed (possibly harness). Wheel scroll in Chronicle didn't move until a later tap. No 2D-switch prompt.
**Mood:** 6
**Open it again tomorrow?** Y, tonight, but only to find out how to defend frontier and who Planetary Defense is. If I lose grain again overnight with no counter, I'm out.

## Day 2 · 12:45 slot (played 12:56–~12:58 wall clock) · ~2 min, quit

**Why I opened it:** Lunch check-in. I wanted to confirm food was still 5/5 and income still ~49.7/day, and to see whether Planetary Defense had taken more grain.
**What I did:**
- Loaded in: coin **31**, food 0, Integrity 93%, manpower **1,296, "Capacity 870, over cap"**. Capacity had been 1,050 with the town, so that already looked wrong. Guide still at 11/16, and the charges toast was back again.
- Closed the toast and opened Chronicle. Last 24h: +17 claimed, **−59 lost, −1 town lost**, 7 built.
- Entries from 09:45–09:53, all within an hour of my morning session: "Lost 2 tiles to Planetary Defense · incl. your Manufactory ×2" (09:45), **"Lost Aeldormere Bower to Planetary Defense · 23180 population remaining"** (09:48), "Lost 1 tile" (09:48), "Lost 2 tiles · incl. your Farm Plot" (09:53).
- Towns tab: **"0 towns · No towns yet"**.
- Economy: coin **+11.3/day** = AFC 10.0 + Integrity 1.3. Food 2/2 "Full", from Farm Plot ×2 and used by Manufactory ×2. Those Manufactories feed a town I no longer own.
- Quit. My core is gone.

**What happened while I was away:** Planetary Defense took my only town and most of what I built this morning, about 50 minutes after I logged off. The game showed this only as Chronicle lines. There was no alert or push, no warning when I left at 09:00 that the town was in danger, and the HUD showed no sign of the loss until I opened Chronicle and Towns.

**My running model / prediction check:**
- Predicted coin ≈ 35 + 49.7 × 0.8h/24 + 11.3 × 3.1h/24 ≈ **38**. Actual **31**. **Didn't reconcile** (−7, unexplained, the second time in a row that coin stock is lower than the rate says).
- Manpower 1,496 → 1,296 (−200) with no action from me. Again nothing explains it. Maybe garrison losses?
- Capacity 1,050 → 870 = −180 Town ✔. Coin 49.7 → 11.3 = Towns and Manufactory income gone ✔. The rates reconcile, but the stocks don't.
- Model conclusion: everything I built depends on a town that a hostile I've "never met" can take within an hour, and I had no counter I could find.

**Confusion points:**
- "23180 population remaining": whose population? Theirs or mine? It isn't explained.
- Food panel still lists Manufactory ×2 using 2 food with no town. Are they earning anything, or just sinking food? It's unclear.
- Diplomacy still says "You haven't met any other players yet" while this "player" has taken my capital twice over two sessions.
- Header showed "over cap" at 1,296 / 870, which looks healthy and hides that I just lost a town.

**Almost-quit moments:** This is the quit. I lost my core to an attack I had no counter for, the exact trigger I wrote down this morning. The odds sheet showed 100% for *them*, there was no defence option, no wall or fort was offered in what I'd read, and the loss came while I was at work.
**Delights:** none this session. The Chronicle is at least honest and itemised.
**Time to first meaningful action:** ~25 s to discover the town loss (Chronicle). No meaningful action was possible afterwards.
**Tech issues:** 375x460 scaled to 800x600 after load. Settled on **375x420 (frame 750x840)**. "Securing session" took ~6 s. The charges toast reappeared on load yet again. A Chronicle wheel scroll overshot (possibly harness). No 2D-switch prompt.
**Mood:** 2
**Open it again tomorrow?** N. I lost my only town to a hostile I had never "met" and couldn't defend against, and coin and manpower stocks drifted from the rates twice without any explanation. My two rules (no unexplained numbers, no losing the core without a counter) are both broken. Uninstalling.

## Day 2 · 16:30 · 0 min (did not open)

**Why I opened it:** I didn't. At 12:45 I said I was uninstalling, and I meant it. The afternoon slot came and went. No notification arrived to pull me back, and nothing I'd seen gave me a reason to look.
**What I did:**
- Nothing in game. I didn't launch the app.
**What happened while I was away:** Unknown. The game had no way to reach me (no push or email about the town loss, no "your empire needs you" nudge), so from my side it simply went silent.
**My running model / prediction check:** None this session. Still unresolved from earlier: coin stock −7 vs rate, manpower −60 and −200 with no action from me, and no visible way to defend a town against Planetary Defense.
**Confusion points:** none new (not played).
**Almost-quit moments:** n/a. I had already quit at 12:45 (core lost to an attack with no counter, and stocks that don't reconcile).
**Delights:** none.
**Time to first meaningful action:** n/a.
**Tech issues:** none (not launched).
**Mood:** 1
**Open it again tomorrow?** N. Two quit triggers are still unanswered. What would win me back is a clear defence mechanic plus an itemised ledger showing where coin and manpower went, and I'd only find out about those if the game told me, which it can't do now that I've uninstalled.
