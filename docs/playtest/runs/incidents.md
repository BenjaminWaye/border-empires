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
