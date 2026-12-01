# Run 5 incidents

- 2026-11-25 14:05: Run 5 starts on the current staging season (no wipe). Staging SHA 932be973d (achievements + live Longest Road every 4 h).
- 2026-11-25 14:00: switched all 15 personas to new -r5 accounts (old accounts hold wiped or half-played empires on this season, e.g. Gerald wiped -> would need to redeploy). Old credentials kept in .local-data/staging-accounts-run1-4.json.
- 2026-11-25 14:11: staging gateway returned 502 for ~1 min (14:10-14:11:45), same SHA 932be973d; Henrik's first sign-in hit "Connection interrupted", fine after reload.
- 2026-11-25 14:12: pt-strategist (Henrik) new account registered; opens on "Found your first standard" (fresh start).
- 2026-11-25 14:20: pt-oldphone (Gerald) new account registered on ?renderer=2d; opens on "Found your first standard" (fresh start, no redeploy needed). 2D map confirmation: see his diary Tech issues.
- 2026-11-25 14:2x-14:36: **BLOCKER (2D renderer)**: opening a newly captured town from the Towns tab crashes the client: "Failed to execute 'arc' on 'CanvasRenderingContext2D': The radius provided (-66.5) is negative" (second time -22.32, other town, after a mid-session client update). Reopening after reload works. Gerald quit on it. Gerald confirmed 2D map loads ("Currently: 2D map").
- 2026-11-25 ~14:30: "Server update in progress" banner ~1.5 min (a deploy landed mid-session; check SHA).
- 2026-11-25 ~14:30: staging deployed 5c603a7a5 mid-run (was 932be973d).
- 2026-11-25 14:45: staging SHA a7b654568 (deploy of #2976 since last slot). pt-optimiser (Priya) new account registered; fresh "Found your first standard".
- 2026-11-25 14:50: pt-snacker (Aisha) new account registered; fresh "Found your first standard" (after ~14s "Preparing your empire").
- 2026-11-25 14:55: pt-citybuilder (Dev) new account registered; fresh "Found your first standard".
- 2026-11-25 ~15:10: playtest.borderempires.com now receives mail: delegated from Namecheap (NS ns1.desec.io / ns2.desec.org) to deSEC, which holds MX receive-euw1.forge.rmta.net + Resend DKIM; Resend shows domain verified and a test message arrived in Receiving. Alerts sent before this (e.g. Gerald's "Planetary Defense is attacking your empire" ~14:40) were lost. Persona briefs show mail once .local-data/resend-playtest.key exists.
- 2026-11-25 15:18: staging SHA 72a43bb66 (deploy since a7b654568). pt-grandparent (Rosa) new account registered; fresh "Found your first standard".
- 2026-11-25 15:30: pt-spender (Claire) new account registered; fresh "Found your first standard".
- 2026-11-25 ~15:32: Claire first "Enter the map" -> "Game server unavailable", needed two reloads. Name typed got appended to random default and truncated; Settings > Account Save Changes no-op.
- 2026-11-25 15:46: pt-predator (Jay) new account registered; fresh "Found your first standard".
- 2026-11-25 16:26: staging SHA 14b43a20e (#2980 2D crash fix deployed). pt-explorer (Mateo) new account registered; fresh "Found your first standard".
- 2026-11-25 17:12: pt-craftseeker (Ines) new account registered; fresh "Found your first standard".
- 2026-11-25 17:56: staging SHA 00b29c301 (#2981 beacon, #2982 name box deployed; #2983 deploy-safe join merged, deploying).
- 2026-11-25 18:40: staging SHA d7d9b35ba (#2983 deploy-safe join live).
- 2026-11-25 18:40-: staging deploy of #2977 (hosted-split-funding, not ours) restarted the backend during Aisha's 18:30 slot. In game: "Server update in progress" banner hidden behind the guide card; Explore GO accepted offline then silently reverted.
- 2026-11-25 18:55: staging SHA 028567cfb (#2977 deployed).
- 2026-11-25 18:56: pt-warlord (Mark) new account registered; fresh "Found your first standard" (name box now shows n/24 count).
- 2026-11-25 ~18:57: another staging deploy (8a286e016, started 18:47) restarted the backend while Mark entered the map; new #2983 reconnect screen worked (no raw error) but showed no ETA; Mark quit at 2/10. Third deploy-caused bad first impression today (Claire, Aisha, Mark).
- 2026-11-25 19:08: owner approved replaying Mark's first session (d1-1920-warlord-replay); attempt 1 diary moved to diary-attempt1-deploy.md so the replay is a fresh first look.
- 2026-11-25 19:25: staging SHA 8a286e016 (#2978 deployed), deploy guard clear. pt-newcomer (Sam) new account registered; fresh "Found your first standard" (~25s "Securing session").
- 2026-11-25 19:36: Mark replay: account still on "Found your first standard" (attempt 1 never entered the map), deploy guard clear.
- 2026-11-25 ~19:37: staging restarted again (deploy of #2959 checkpoint-watermark + #2960 late-contest-probe, merged 19:27/19:30 by other sessions) ~4 min into Mark's replay; ~75 s freeze. Deploy guard only checks before a slot starts.
- 2026-11-25 19:52: holding d1-1940-worldbuilder (Noor) until PR #2984 (merging 19:55) has deployed.
- 2026-11-25 19:52-20:33: Noor held ~40 min for deploys (#2984 at 19:55, then 5eed20ee5); staging SHA 5eed20ee5.
- 2026-11-25 20:35: pt-worldbuilder (Noor) new account registered; fresh "Found your first standard".
- 2026-11-25 20:40: deploy of 80f279afa (#2985, other session) during Noor; holding Tom until done.
- 2026-11-25 20:57: staging SHA 80f279afa, deploy guard clear. pt-achiever (Tom) new account registered; fresh "Found your first standard".
- 2026-11-25 21:38: pt-diplomat (Lena) registered (first register attempt stayed on sign-in, second worked); fresh "Found your first standard". Another session has a localhost tab open in the shared browser pane.
- 2026-11-25 21:46-22:52: harness usage limit paused all agents (Lena mid-session); merge window for pending UI PRs moved to 00:45-02:30.
- 2026-11-26 ~00:00: SUSPECTED BUG: Claire set her muster flag to "Hunt Planetary Defense" and it attacked Henrik (human persona) and took 6 tiles; her pending 24h truce offer to him was silently withdrawn. Name-box fix (#2982) confirmed working for her.
- 2026-11-26 03:07: Day 2 starts; staging SHA 14201a71d (#2989 UI type + #2990 unlock celebration deployed).
- 2026-11-26 ~08:00: Henrik completed a kept House Charge (badge 0/2->1/2) on SHA 14201a71d (includes #2990 celebration); his diary mentions NO celebration card. Check whether the charge trigger fired. Also: his commit dialog showed odds rising with commitment (60->37%, 120->54%, 877->90%), so Jay's flat-37% may be specific to his attack type/target.
- 2026-11-26 08:23-08:36: Gerald opened towns 4x on 2D with no crash: #2980 negative-arc fix confirmed live. Won tile kept enemy colour; ATTACK_TARGET_INVALID shown silently on stale tile sheet.
- 2026-11-26 08:55: Priya sign-in: first harness login attempt bounced back to the sign-in screen silently; second attempt sat on "Securing session" ~40 s before loading. Harness-side login, but slow session check worth noting.
- 2026-11-26 ~11:15: Rosa: closing (X) an incoming alliance offer declined it (Chronicle "You declined..."), no undo. Dismiss should not equal decline.
- 2026-11-26: cross-persona: Lena saw "Rosa's Garden II declined your alliance" - that was Rosa tapping X on the offer (X = decline), not a deliberate refusal.
- 2026-11-26 14:37: deploy in progress (other session merge) at Jay 14:30 slot; holding.
- 2026-11-26 14:43: deploy b27542b6d (#2992) done; Jay starts late.
- 2026-11-26 15:02: merged #2993 (always-visible frontier Garrison) in the 15:01-16:30 playtest gap; deploy expected done before 16:30.

- 2026-11-26 21:12 before d2-2100-optimiser: staging /health ok but startupElapsedMs ~28 min, so a restart around 20:44 with no Deploy staging run in progress (not from this run). Slot started 11 min late.

- 2026-11-26 21:30 Priya: Thramvault Waste charge (75% garrisoned) shows Not held at 62/81 (76.5%). Possible threshold/denominator bug; unverified.

- 2026-11-26 21:53-22:18 deploy guard: Deploy staging runs from other sessions merges (#3000/#3001/#2998 at 21:42, then 1eee22089 at 22:07) kept staging deploying past 25 min; d2-2140-craftseeker not started, unlocked, next tick retries.

- 2026-11-26 22:22-22:43 deploy guard: two more Deploy staging runs (1eee22089, b34cba278) from other sessions; staging stable at 22:43 on b34cba278. d2-2140-craftseeker starting ~63 min late. Merge-freeze hook added (user-level) to stop merges during slots.

- 2026-11-26 23:00 Ines: empire rename confirm closes with no change/error (second failure after #2982); possible bug.

- 2026-11-26 23:45 Diplomacy "Empires you have met" shows 0 for Claire and Mark despite fights/war (possible regression). Diagnostics panel shows account email and UID unmasked.

- 2026-11-27 00:02 Mateo: reach badge renders escaped HTML "Rosa&amp;#39;s Garden II" (double-escape bug). Third persona reporting met-empires list dropping entries.

- 2026-11-27 09:46 Day 3 starts ~95 min late (orchestrator busy in a long user turn planning fixes). Slots run in order.

- 2026-11-27 10:03: PR #3006 (hosted-withdrawal) merged by another session despite the merge-freeze hook (not a Claude Code session with user settings, or hook bypassed); deploy fe30330a2 restarted staging during Priya 09:30 slot (~50s reconnect).

- 2026-11-27 10:22 owner lifted the merge freeze for 1 h; playtest paused (lock held) so deploys do not hit sessions.

- 2026-11-27 12:04 Aisha sign-in stuck on "Securing session" ~40s (no firebase user stored) while a Deploy staging run (for #3015) was queued; retrying after deploy.

- 2026-11-27 12:05-12:35 HARNESS BLOCKER (not a game bug): staging sign-in stuck on "Securing session / Checking your saved session" in the test browser. Cause: an IndexedDB deleteDatabase(firebaseLocalStorageDb) from the sign-out step got stuck pending in the browser pane profile; every open of that DB now hangs (other DBs open fine, websocket opens fine, server healthy). Needs the browser pane / app restarted. Playtest paused (lock held).

- 2026-11-27 19:17 app restarted, IndexedDB unblocked; playtest resumes ~9h behind. Sign-out now done on a non-game page (robots.txt) so the delete never blocks.

- 2026-11-27 19:58 Claire: Diplomacy lists Elin as Not met yet / 0 met right after signing a truce with her (post-#3016). Possible remaining met-players gap.

- 2026-11-27 20:00-20:25 deploy guard: back-to-back Deploy staging runs (#3036, #3037, #3042 merges) kept staging deploying >25 min; d3-1230-diplomat not started, unlocked, next tick retries.

- 2026-11-27 20:37-21:02 deploy guard: Deploy staging runs for #3043/#3044/#3045 kept staging deploying >25 min; d3-1230-diplomat not started, unlocked.

- 2026-11-27 21:33 Lena: fealty wording applies to offers sent before #3021 and re-words them by current size ("Fealty demanded" to a smaller human she politely offered alliance). Owner question from #3021 (record liege at send time) now has a real case.

- 2026-11-27 22:26-22:51 deploy guard: Deploy staging run (started 22:31) still in progress after 25 min; d3-1600-worldbuilder not started, unlocked.

- 2026-11-27 22:57 Noor sign-in: first attempts stalled (blank page then "server has not acknowledged sign-in") right after the 22:31 deploy finished; logged in on reload ~1 min later. Transient.

- 2026-11-27 23:07-23:32 deploy guard: back-to-back deploys (#3048, #3049) kept staging deploying >25 min; d3-1640-citybuilder not started, unlocked.

- 2026-11-27 23:50 Owner stopped Run 5; remaining Day-3 slots marked SKIPPED. Next: staging season wipe (owner-approved, no snapshot) and a first-15-minutes loop.
