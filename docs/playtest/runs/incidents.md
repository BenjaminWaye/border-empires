# Run 5 incidents

- 2026-11-25 14:05: Run 5 starts on the current staging season (no wipe). Staging SHA 932be973d (achievements + live Longest Road every 4 h).
- 2026-11-25 14:00: switched all 15 personas to new -r5 accounts (old accounts hold wiped or half-played empires on this season, e.g. Gerald wiped -> would need to redeploy). Old credentials kept in .local-data/staging-accounts-run1-4.json.
- 2026-11-25 14:11: staging gateway returned 502 for ~1 min (14:10-14:11:45), same SHA 932be973d; Henrik's first sign-in hit "Connection interrupted", fine after reload.
- 2026-11-25 14:12: pt-strategist (Henrik) new account registered; opens on "Found your first standard" (fresh start).
- 2026-11-25 14:20: pt-oldphone (Gerald) new account registered on ?renderer=2d; opens on "Found your first standard" (fresh start, no redeploy needed). 2D map confirmation: see his diary Tech issues.
- 2026-11-25 14:2x-14:36: **BLOCKER (2D renderer)**: opening a newly captured town from the Towns tab crashes the client: "Failed to execute 'arc' on 'CanvasRenderingContext2D': The radius provided (-66.5) is negative" (second time -22.32, other town, after a mid-session client update). Reopening after reload works. Gerald quit on it. Gerald confirmed 2D map loads ("Currently: 2D map").
- 2026-11-25 ~14:30: "Server update in progress" banner ~1.5 min (a deploy landed mid-session; check SHA).
- 2026-11-25 ~14:30: staging deployed 5c603a7a5 mid-run (was 932be973d).
