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
