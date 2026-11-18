# Run 3 incidents (stack, deploys, harness)

- 2026-11-18 07:53 CET: Run 3 start gate passed (staging 4596886d2 contains #2828–#2830 and #2838). Wiped staging → season-45.
- 2026-11-18 08:08 CET: pt-strategist account carried Run 2 history into season-45 (an Oathbreaker x1 badge, a -10 broke-truces penalty, the past season listed) and went straight to the map with no nation setup. Either reputation persists across seasons by design, or it is a bug; either way the Run 2 accounts aren't fresh for Run 3.
- 2026-11-18 08:55 CET: pt-oldphone went straight to the map (no nation setup) and never saw the onboarding guide even though hints are on, likely because the Run 2 account isn't new. The Chronicle badge stayed at 117 after reading.
- 2026-11-18 09:28 CET: staging deployed mid-run, 4596886d2 → d455f712c (11 commits: #2835 )
- 2026-11-18 09:41 CET: BUG (blocks play, pt-citybuilder): tile (573,300) is stuck on 'Build already queued for this tile' with slots 0/3 and nothing in the Tracker, never cleared in about 6 min. The same tile earlier showed an enabled Build button that failed with a raw 'Error OUT_OF_REACH'. Likely a leftover queued build on the server from the out-of-reach attempt.
- 2026-11-18 10:55 CET: pt-grandparent (brand-new account): the guide didn't show on entering the map; it appeared ~2 min later at step 3 of 16, after she tapped Explore. It later said 'Guide complete' with the bar at 14/16. Guide card overlaps other notification cards.
- 2026-11-18 11:50 CET: pt-spender stuck in Photo mode; 'Exit Photo Mode' ignored 3 taps and the session ended early. Possibly harness; needs a manual check. Ranks showed 0/198 towns right after a capture.
- 2026-11-18 13:03 CET: staging deployed mid-run, d455f712c → 732db4453 (6 commits: #2843 )
