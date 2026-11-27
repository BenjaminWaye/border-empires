# Persona Playtest: Run 5 Report

Staging (`staging.borderempires.com`), on the season already running there, from 14:05 CET on 2026-11-25 to 23:50 CET on 2026-11-27, when the owner stopped the run.
The same fifteen simulated personas as Run 4 played the real client on their own schedules, each keeping an in-character diary (`runs/pt-*/diary.md`).
The schedule had **72 slots**: 71 planned, plus an owner-approved replay of Mark's first session. **62 were played** and **10 were skipped** because the owner stopped the run.
The method is heuristic. It is good at finding problems with clarity, pacing and retention, and poor at judging fun, so read the scores as relative.

**What was different this run**
- **Brand-new accounts joined a season already in progress.**
  - All fifteen personas switched to new `-r5` accounts at 14:00 on 25 Nov. Every one opened on "Found your first standard", a fresh start.
  - The AI and other empires already had days of growth. Alden led the Duke's Seat with 28–29 of 200 towns throughout.
  - There was no wipe, and unlike Run 4, no persona carried history, reputation or badges.
- **New features under test:** achievements on the profile, and the Longest Road card updating every 4 hours (#2975, staging SHA 932be973d).
- **Several Day 1 sessions were hit by staging deploys.**
  - Henrik's first sign-in hit a 502.
  - Gerald got a "Server update" banner for about 1.5 min.
  - Claire's first "Enter the map" failed twice with "Game server unavailable".
  - Aisha quit at 18:30, after 1.5 min of the #2977 restart (mood 4).
  - Mark quit after 1.5 min of "Server updating / Reconnecting" without ever seeing the map (mood 2). His replay then froze for about 75 s when another deploy landed.
  - Noor was held about 40 min for deploys, then waited about 1 min more in-game.
- **Day 2 and Day 3 started late.**
  - On Day 2, evening slots started 26–65 min late while the run waited out other sessions' deploys.
  - Day 3 started about 95 min late, and play paused at 10:22 for an owner-lifted merge window.
  - **From 12:05 to 19:17 on 27 Nov (about 7 h), sign-in was blocked in the test browser.** An IndexedDB delete of `firebaseLocalStorageDb` got stuck, so every sign-in hung on "Securing session". This was a harness problem, not a game bug. An app restart cleared it, and sign-out now runs on a non-game page.
  - The Day 3 slots played after that ran 6.5–9.3 h late. Back-to-back deploys on the evening of 27 Nov delayed Lena and Noor further.
- **The owner stopped the run at about 23:50 on 27 Nov.** These slots are SKIPPED:
  - d3-1640-citybuilder (Dev)
  - d3-1750-strategist (Henrik)
  - d3-1845-warlord and d3-2230-warlord (Mark)
  - d3-1910-newcomer (Sam)
  - d3-1940-achiever (Tom)
  - d3-2020-diplomat (Lena)
  - d3-2110-optimiser (Priya)
  - d3-2145-snacker (Aisha)
  - d3-2300-spender (Claire)

  As a result, Dev, Mark, Sam and Tom have no Day 3 session, and nine personas never wrote a Final verdict.

## Final ratings

"Final" is the overall score from the persona's Final verdict. Where there's no verdict, it is the last session's mood, marked *(last)*. The target is 8.

| Persona | Final | Day 1 | Day 2 | Day 3 | Day 7 (own words) |
|---|---|---|---|---|---|
| Ines (craft seeker) | **7** | 7 | 7 | 8 | Still playing, lightly |
| Priya (optimiser) | **7** *(last)* | 7 → 6 → 6 | 7 → 6 → 7 → 5 | 6 → 7 | "The game now explains its numbers" |
| Aisha (commuter snacker) | **7** *(last)* | 7 → 4 | 7 → 7 → 7 → 6 | 6 → 7 | "'since you last looked' made being away feel safe" |
| Claire (spender) | **7** *(last)* | 6 → 6 | 6 | 7 | Would buy premium crests "on the spot" |
| Tom (achiever) | **7** *(last)* | 6 | 7 | (skipped) | Back for Titanium Forge and rank |
| Lena (diplomat) | **6.5** *(last)* | 7 | 7.5 → 7 | 6.5 | "Y, but with less enthusiasm" |
| Gerald (old phone, 2D) | **6** | 4 (crash, quit) | 6 | 6 | Drifting |
| Rosa (grandparent) | **6** | 5 | 6 | 6 | Drifting: "slip back to Wordle" |
| Mateo (explorer) | **6** | 6 → 6 | 5 | 6 | Drifting: "no next hill to look over" |
| Noor (worldbuilder) | **6** | 6 | (rest day) | 6 | Drifting |
| Dev (city builder) | **6** *(last)* | 6 | 6 | (skipped) | "Y, but grudgingly" |
| Mark (warlord) | **5** *(last)* | 2 (deploy) → 5 (replay) → 7 | 5 | (skipped ×2) | "If tomorrow's drones don't find a target, I'm done" |
| Sam (newcomer) | **5** *(last)* | 3 (quit) | 5 | (skipped) | "Y, but only just" |
| Henrik (strategist) | **4** *(last)* | 6 → 6 | 7 → 6 | 4 (quit) | "N, probably… not uninstalling yet" |
| Jay (predator) | **4** | 6 → 4 | 3 → 5 → 7 | 6 → 3 | **Uninstalled** |

- **The mean is 6.0** (89.5 / 15). Run 4's was 5.0, and the gap to the target of 8 is 2.0.
- No final reaches 8. Only one session did: Ines on Day 3.
- The mean of all 62 session moods is 5.9.
- The six personas with a written verdict average 5.8.
- Four of the nine "last mood" personas never reached Day 3, the day that broke several personas in Run 4. So treat +1.0 as an upper bound.
- **Day 7 outlook:**
  - Jay will uninstall.
  - Five are drifting.
  - Ines is still playing, lightly.
  - The rest would open it tomorrow, except Henrik ("N, probably").
  - In Run 4, five uninstalled and ten were drifting.

## Retention curve

- **Day 1: 24 of 24 slots played.**
  - Gerald quit on a 2D crash.
  - Aisha and Mark quit within 1.5 min because deploys were restarting the server.
  - **Sam quit at 8 min.** The town the guide told her to take was "Lost… to Planetary Defense… one minute after I captured it".
  - Tom quit at 36 min with 0 coin and "nothing left that I could tick".
  - Jay quit at 9 min, after 5 of 9 attacks failed at a flat 37%.
- **Day 2: 24 of 24 played.**
  - Jay rage-quit at 03:00 (mood 3), then took his first town at 22:45 (mood 7).
  - Priya quit at 17 of 30 min when her charge showed "Not held" at 76.5% against a 75% target.
  - Sam reached 16/16 on the guide, then lost 14 tiles to Planetary Defense in 7 min.
  - Mark's rival vanished from Diplomacy.
- **Day 3: 14 of 24 played, all late, and 10 skipped.**
  - Henrik quit at 9 of 25 min over near-free AI alliances.
  - Jay lost his capital, his AFC and 90 tiles overnight. His final score is 4, and he says he'll uninstall.
  - Ines hit 8 when her rename finally worked.

## How the game lost players this run

1. **Losing land with no way to respond.** This affected Sam, Jay, Rosa, Gerald and Mateo.
   - Sam: "Planetary Defense keeps taking my land and isn't in Diplomacy at all."
   - Jay lost his capital offline with "no defence to set".
   - #3020's "Under attack" banner was praised by Jay and Mateo, but nothing protects a player who is offline.
2. **Deploys during a first session.** Mark, Aisha and Claire were hit. #2983 and #2984 came after Mark's quit.
3. **A dominant alliance strategy.** AIs sell alliances for 10–16 coin, and Envoy Accreditation pays +4.9/day per ally, 45% of Henrik's income: "a coin vending machine". This is his second quit over it.
4. **Combat that doesn't respond to effort (Jay).**
   - Odds stayed at a flat 37% (fixed in #3017).
   - Sieges didn't change the odds (fixed in #3023 and #3036).
   - Manpower drained silently into flags (#3049, never seen by a persona).
   - His score fell after he captured land.

**What improved since Run 4**
- Rosa went from 3 to 6: her guide goal was reachable this time.
- Priya went from 2 to 7: she wasn't raided, and she got her ledger.
- Nobody hit the "No town in sight" dead end.
- The game explains more: the Chronicle's "Since you last looked", the Economy panel, and reasons on blocked buttons and failed renames.
- Mark found someone to fight on Day 1.
- Free crests (#3022) won over Claire, Noor and Ines.

## Achievements and Longest Road

**The diaries say almost nothing.** No diary contains "Longest Road", and nobody describes a live road card. Tom, Dev, Ines and Lena all talk about road goals, but those are the **House Charge** "Road of… / Charter of Passage" cards.

On achievements:
- **Tom** found them himself: "**Achievements 0/6** with progress bars… This was the screen I'd been looking for."
  - He tracked Master Builder going from 15 to 31 of 100, and Cartographer from 541 to 1,146 of 30,000.
  - The goals felt out of reach: "every achievement is a 100–30,000 grind. Nothing was left that I could tick tonight." This was part of why he quit on Day 1.
  - Iron Wall shows "0/100": "I don't know what the 100 measures", and tapping the card does nothing.
  - A drone reported "+160 tiles", but Cartographer only moved from 901 to 929. #2999 targets this.
- **Rosa:** "Master Builder · Finish 100 structures · 7/100. I'm a builder, not a warlord."
- **Claire** set "Hunt Planetary Defense", expecting "the neutral camps from the Pacifier achievement". It attacked Henrik instead.
- **Celebration cards (#2990):** Tom's Day 1 charge completion had "no popup or celebration". #2990 was live on Day 2, but Henrik's Day 2 charge completion mentions no card (flagged as unverified in the incident log). **No persona unlocked an achievement, and no diary records a celebration card.**

**Bottom line:** only the achiever found achievements. They read as long grinds with one unexplained counter and never paid off within three days. Nobody noticed Longest Road.

## Friction ranked (personas affected × severity)

| # | Problem | Personas | Severity | Type | Status at end |
|---|---|---|---|---|---|
| 1 | Losses while away or mid-session with no defence and no one to negotiate with: Planetary Defense/Insurgents is not in Diplomacy, there's no offline defence and no welcome-back summary | 6 (Sam, Jay, Rosa, Gerald, Noor, Mateo) | **Quit** (Sam; Jay will uninstall) | Design, plus a bug (PD absent from Diplomacy) | #3020 live; #3049 not seen; offline defence open |
| 2 | Unchosen fights: Hunt PD hit a human; Launch Attack with no confirm; "Unclaimed · Expand To" on a neighbour's land; attacking NPC grain paused growth; silent war on an unpacted player | 7 (Claire, Mateo, Rosa, Dev, Henrik, Aisha, Gerald) | Costly | Bug and Design | #3016, #3017 and #3042 fixed parts; Rosa's and Aisha's Day 3 cases came after them; #3048 not seen |
| 3 | Own land hard to tell from rival or empty land | 6 (Gerald, Aisha, Noor, Dev, Rosa, Priya) | Mis-taps, wrong calls | Bug/accessibility | #3045 merged at 21:01; Noor (23:05) still couldn't tell |
| 4 | AI alliances near-free and they pay | 2 (Henrik, Lena) | **Quit** (Henrik, two runs) | Design | Open; #3021 changed wording only |
| 5 | Coin starvation, and coin not matching the stated rate | 7 (Henrik, Dev, Ines, Rosa, Tom, Lena, Priya) | Ends sessions early | Bug (restart) and Design (pacing) | #3013 fixed the bug; pacing open |
| 6 | Manpower vanishes with no ledger; flag fill time and risk not shown | 3 (Priya, Jay, Henrik) | Breaks trust | Bug | #3049 not seen |
| 7 | Hidden drone rules: range cap, borders, bare "BLOCKED" | 3 (Mateo, Henrik, Ines) | Ends exploring | Bug and Design | #3013; #3048 not seen |
| 8 | Jargon wall and unexplained HUD | 4 (Rosa, Sam, Aisha, Gerald) | Contributed to Sam's quit | Design | Partly helped by #3043 |
| 9 | Guide card and charges bubble reappear after every popup | 3 (Aisha in every session, Priya, Rosa) | Mis-taps | Bug | #2995 fixed the bubble; #3052 not seen |
| 10 | Reach is invisible; road charges are built tile by tile | 3 (Dev, Tom, Priya) | Dev left 15 min early | Design, plus a beacon-gap bug | #2993 and #3044 helped; road tooling open |
| 11 | Diplomacy state drifts: met list drops empires, stale truce Accept, short truces, no replies badge, no messaging | 6 (Mark, Claire, Mateo, Jay, Rosa, Lena) | Confusing | Bug (messaging is Design) | #3016 and #3042 partial; #3050 not seen |
| 12 | Nothing to buy | 1 (Claire) | Drifting | Design (owner decision) | Free crests only |
| 13 | Placeholder identity: "House Noname 47", letter crests, flat card art, unnamed credits | 2 (Noor, Ines) | Breaks fiction | Design/content | Open |
| 14 | No text-size setting | 1 (Gerald) | Accessibility | Design | Open |
| 15 | Score and progress don't reflect effort | 2 (Jay, Tom) | Drifting | Bug and Design | #2999; #3052 not seen |

## Bugs still open at the end

- **Diplomacy:**
  - A truce partner shows "Not met yet" right after the truce (Claire; #3050).
  - A truce Accept fails as "withdrew" (Jay; #3050).
  - An AI accepts an alliance while at war with your ally (Henrik).
  - Lena's human offers went unanswered for up to two days, with no expiry.
- **Map:**
  - A neighbour's tile is labelled "Unclaimed · Expand To" (Rosa).
  - Tapping enemy pale-pink land opens Launch Attack (Aisha).
  - Noor mistook a rival AFC for her own.
  - Charge hatching looks the same on your own frontier and on unowned land (Priya).
  - Map labels cover tiles, and the overview leaves out ally land (Mateo).
- **Drone:**
  - Fog in the south of a charge circle can't be cleared (Ines).
  - The relic splash "Garrison to activate" isn't a button (Mateo).
  - "BLOCKED" with no reason, and an invisible range cap (#3048).
- **Economy:**
  - Rosa's coin rose +3 overnight against "+24/day".
  - Priya's coin rose about 3.5× the listed rate, likely #3013's back-pay, which the UI doesn't explain.
  - Rosa's food bar doesn't match her Economy card.
- **Combat:**
  - Jay's score fell after he took 19 tiles.
  - A blocked attack still cost 82 manpower.
  - The flag rows in the Manpower panel can't be tapped.
- **Progress:** Iron Wall "0/100" is unexplained.
- **Content:** "House Noname 47", and a "Wayepoint" typo in the credits.
- **Planetary Defense / Insurgents:** not in Diplomacy and can't be offered a truce (Sam). It was renamed "Insurgents" partway through the run.

## Fixed during the run (merged to develop, deployed to staging)

Times are CET. Noor's 23:05 session was the last one played, so #3049, #3050 and #3052 merged after it and no persona saw them. #3048 merged at 23:10, also after the last session, and was still deploying when the run stopped.

| PR | Merged | What | Complaints addressed | Seen? |
|---|---|---|---|---|
| #2975 | 25 Nov 13:22 | Longest Road updates every 4 h | Feature under test | Not mentioned |
| #2979 | 25 Nov 15:22 | Explore pill moved off open panels; beacon toward out-of-reach land; blocked buttons say why | Henrik, Gerald, Priya | Partly |
| #2980 | 25 Nov 15:37 | 2D crash opening a captured town | Gerald's quit | **Yes** |
| #2981 | 25 Nov 16:41 | Beacon placed on frontier land in reach | Henrik, Priya | Not mentioned |
| #2982 | 25 Nov 17:28 | Name boxes and rename confirm | Claire, Ines | Yes for Claire; Ines's rename still failed (→ #3014) |
| #2983 | 25 Nov 17:36 | Reconnect when joining during a server update | Claire | Yes, but no ETA shown |
| #2984 | 25 Nov 19:55 | Server-update countdown | Mark, Aisha | Not mentioned |
| #2989 | 26 Nov 00:45 | Off-theme buttons and fonts | Ines, Noor | Partly |
| #2990 | 26 Nov 01:15 | Celebration card for achievements and charges | Tom | **No** (Henrik saw no card) |
| #2993 | 26 Nov 15:01 | Garrison always shown on frontier, with reach reason | Priya, Henrik | Not mentioned |
| #2995 | 27 Nov 00:18 | Sealed-charges note stays gone | Aisha, Priya, Rosa | Yes |
| #2999 | 26 Nov 21:31 | Progress counters agree | Tom | Tom had no later session |
| #3008 | 27 Nov 00:07 | Charge region size and tiles needed | Priya's quit | **Yes** |
| #3013 | 27 Nov 10:41 | Offline coin at restarts; scout routes blocked at home | Ines, Dev, Henrik, Mateo | Partly |
| #3014 | 27 Nov 14:41 | Reach-badge escaping, rename feedback, diagnostics masking, relic link | Mateo, Ines, Claire | **Yes** (Ines, Mateo) |
| #3015 | 27 Nov 11:58 | Phone HUD overlaps | Aisha, Priya, many | Not mentioned |
| #3016 | 27 Nov 11:36 | Met empires persist, explicit Decline, cooldown, war warning, truce time | Mark, Claire, Mateo, Rosa, Lena, Henrik | Partly (Claire's gap remains) |
| #3017 | 27 Nov 14:41 | Stale odds on the effort sheet; Hunt PD removed | Jay, Claire | **Yes** (Jay) |
| #3020 | 27 Nov 14:41 | Under-attack banner and lost-tile flash | Sam, Jay, Rosa | **Yes** (Jay, Mateo) |
| #3021 | 27 Nov 14:41 | Unequal alliances worded as fealty | Henrik (wording only) | Backfired for Lena (→ #3050) |
| #3022 | 27 Nov 15:12 | Free House crest picker | Claire, Noor | **Yes** (Claire, Ines, Noor) |
| #3023 | 27 Nov 15:02 | Besieged towns defend at ×0.75 | Jay | Partly |
| #3036 | 27 Nov 19:34 | Siege only when fully cut off; March To odds | Follow-up to #3023 | Not mentioned |
| #3037 | 27 Nov 19:59 | Crest follow-ups | (#3022) | Not mentioned |
| #3042 | 27 Nov 20:19 | Truce offers, accept confirm, truce-break marks | Rosa, Gerald, Henrik, Jay | **No** (Jay's stale Accept at 22:00) |
| #3043 | 27 Nov 20:51 | Integrity drops, unfed reason, food labels | Aisha, Dev, Priya, Gerald, Rosa | **Yes** (Priya) |
| #3044 | 27 Nov 20:40 | Fogged labels, beacon tip and cost, Garrison Many charge tiles | Gerald, Sam, Claire, Mark, Henrik, Rosa, Priya | **Yes** (Priya) |
| #3045 | 27 Nov 21:01 | Empire colours kept apart | Gerald, Aisha | **No** (Noor) |
| #3048 | 27 Nov 23:10 | Drone Blocked reasons and range | Mateo's "one change", Henrik | After the run |
| #3049 | 27 Nov 23:21 | Manpower drain, welcome-back summary, flag fill time | Jay's "one change", Priya, Noor, Rosa, Lena | After the run |
| #3050 | 27 Nov 23:36 | Fealty at send time, met truce partners, withdrawn offers | Lena, Claire, Jay | After the run |
| #3052 | 27 Nov 23:45 | Guide card folds, Share link, score parts | Aisha, Claire, Jay | After the run |

## Run 4 vs Run 5 for all fifteen personas

This is not a like-for-like comparison. Run 4 used old accounts in a fresh season. Run 5 used new accounts in a season already days old, lost 10 Day 3 slots, and has 9 personas without a verdict.

| Persona | Run 4 sessions | Run 4 final | Run 5 sessions | Run 5 final | Δ | Gap to 8 | What drove the change |
|---|---|---|---|---|---|---|---|
| Priya | 7, 8 · 6, 2 · (skipped) | 2 | 7, 6, 6 · 7, 6, 7, 5 · 6, 7 | 7 *(last)* | **+5** | −1 | No raid; same-day fixes landed |
| Rosa | 3 · 3 · 4 | 3 | 5 · 6 · 6 | 6 | **+3** | −2 | Guide goal reachable; jargon wall remains |
| Mark | 5, 7 · 4 · 2 | 3 | 2, 5, 7 · 5 | 5 *(last)* | +2 | −3 | Rival found on Day 1, then it vanished |
| Aisha | 6 · 6, 7, 7, 6 · 5, 7, 6 | 6 | 7, 4 · 7, 7, 7, 6 · 6, 7 | 7 *(last)* | +1 | −1 | Fast loop; the guide card nags |
| Claire | 6, 5 · 6 · 6, 7 | 6 | 6, 6 · 6 · 7 | 7 *(last)* | +1 | −1 | Free crests; nothing to buy |
| Tom | 6 · 5 · 6 | 6 | 6 · 7 | 7 *(last)* | +1 | −1 | Achievements and rank; no Day 3 |
| Gerald | 6 · 6 · 5 | 5 | 4 · 6 · 6 | 6 | +1 | −2 | Crash fixed; colour and text size remain |
| Sam | 5 · 5 · 3 | 4 | 3 · 5 | 5 *(last)* | +1 | −3 | Guide finished; PD keeps taking land |
| Lena | 6 · 5, 5 · 7, 7 | 6 | 7 · 7.5, 7 · 6.5 | 6.5 *(last)* | +0.5 | −1.5 | Counter-offers; then the fealty relabel and no coin |
| Ines | 7 · 7 · 7 | 7 | 7 · 7 · 8 | 7 | 0 | −1 | Rename and crest landed; art and credits remain |
| Dev | 6 · 6 · 6 | 6 | 6 · 6 | 6 *(last)* | 0 | −2 | Hydrogardens; road slog |
| Mateo | 7, 6 · 7 · 6 | 6 | 6, 6 · 5 · 6 | 6 | 0 | −2 | Discoveries; hidden drone rules |
| Noor | 6 · (rest) · 5 | 6 | 6 · (rest) · 6 | 6 | 0 | −2 | Crests; placeholders and ownership |
| Henrik | 6 · 3, 5 · 3 | 4 | 6, 6 · 7, 6 · 4 | 4 *(last)* | 0 | −4 | Charge war was his best session; quit on alliances |
| Jay | 3, 4 · 2, 6, 5 · 5, 6 | 5 | 6, 4 · 3, 5, 7 · 6, 3 | 4 | −1 | −4 | First town capture; lost his capital offline |
| **Mean** | | **5.0** | | **6.0** | **+1.0** | **−2.0** | |

**Pattern**
- Builders and newcomers recovered most (Priya, Rosa, Gerald, Sam).
- Fighters and the strategist stayed lowest (Jay, Henrik, Mark). Their problems are systemic: offline losses, alliance pricing, combat feedback and score.

## The five profile 11–15 personas

- **Ines, 7.** Hand-made 8, art consistency 6, voice 8, respect 9, fun 6. Her one change: real charge-card art, real names in the credits, and fix "Wayepoint".
- **Dev, 6 (last mood).** Hydrogardens arrived. But the road charge is "a tile-by-tile slog with invisible reach", and his coin sat at 0.
- **Mateo, 6.** Discovery 6, variety 6, scouting rewards 6, map readability 4, fun 6. His one change: show the drone range ring and blocked borders, with reasons, and a way to see further.
- **Claire, 7 (last mood).** Nothing to pay for in all four sessions. The crest picker is "the first place I could imagine a shop living without hurting fairness".
- **Rosa, 6.** Understandable 5, gentle pace 7, readability 5, pleasant 7, depth 5. Her one change: plain words, a "Welcome back" card, and never "Unclaimed" on land someone owns.

## Top recommendations

1. **Give players a defence and an opponent they can talk to.** Put PD/Insurgents in Diplomacy with a path to peace or protection, and add an offline defence. Check that #3049's welcome-back summary covers losses.
2. **Make AI alliance prices and payouts scale with power**, and state what an alliance obliges.
3. **No unchosen wars.** Never label owned land "Unclaimed", confirm anything that starts a war, and check that #3045 actually works.
4. **Fix early coin pacing for late joiners.** At 10–11 coin a day, players can't afford 40-coin research or 9–16-coin deals.
5. **Have the next loop check #3048, #3049, #3050 and #3052.**
6. **Put achievements and Longest Road where players already look**, explain or shorten the first milestones, and confirm that #2990 fires.
7. **Smaller items:** a text-size setting, a "garrison along this line" option for roads, real names for every House, messaging on offers, and a cosmetic shop if the owner wants one.

## Owner decisions and follow-ups

| Item | Status |
|---|---|
| Next step | Run stopped at 23:50 on 27 Nov; next are a staging wipe (approved, no snapshot) and a first-15-minutes loop |
| Recording fealty at send time (#3021 question) | Lena's case is real; #3050 merged but not seen by a persona |
| Alliance pricing and Envoy payout | Open; Henrik quit over it in Runs 4 and 5 |
| Cosmetic shop | Open owner decision |
| Merge freeze during slots | Hook added on 26 Nov; #3006 still got through on 27 Nov |

## Caveats (harness, not game)

- Day 3 sessions after the sign-in blocker ran 6.5–9.3 h late, and 10 slots were skipped.
- New accounts in an old season make "coin-starved" and "leader far ahead" partly a late-join effect.
- Personas met each other: Claire attacked Henrik, Rosa declined Lena's alliance, and Mateo started a war with Rosa.
- **Input:** the test browser sends mouse clicks, not touch.
  - Screenshots often lagged one action behind.
  - The phone emulation reset to an 800×600 frame in most sessions.
  - The diaries flag many mis-taps as "possibly harness".
- A harness usage pause cut Lena's Day 1 session at 9 min.
- Mark's first attempt is kept in `runs/pt-warlord/diary-attempt1-deploy.md`.
- The build changed throughout the run: 32 fix PRs plus other sessions' merges were deployed during it.
