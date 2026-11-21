# Incidents (harness, not game feedback) — staging Run 4

- 2026-11-20 19:40 CET: Run 4 set up on season-46 (started ~19:25 by the owner for Planetary Defense testing; not reset again for this run). Build 957303990. No site storage cleared. Persona accounts carry history from Runs 2–3 (cross-season reputation, e.g. Oathbreaker badges).
- 2026-11-20 19:36 CET: staging on 6b16b65f1 at Run 4 start (deployed ~19:31, after the season-46 rollover; #2889 ).
- 2026-11-20 19:38 CET: harness — first sign-in for pt-strategist didn't stick (back at the sign-in screen after reload); second attempt worked.
- 2026-11-20 19:42 CET: 'Server update in progress' disconnected pt-strategist for ~2 min. Page wrote to the OS clipboard on ordinary taps (Manifest, Towns, AFC, Chronicle, Explore) — check for a stray copy handler.
- 2026-11-20 19:42 CET: staging deployed mid-run, 6b16b65f1 → b71b3320c (#2888 )
- 2026-11-20 20:17 CET: staging deployed mid-run, b71b3320c → 401e00a0e (#2868 )
- 2026-11-20 21:10 CET: GUIDE SOFT-LOCK (pt-grandparent): stuck at step 4/16 — three drones returned 'No town in sight', then the guide said 'build a Relay Beacon' four times and never advanced; Integrity fell 100→92→90% as she built the beacons the guide asked for; drone reports and Waystation Activate bubbles sat under the guide card. Persona quit at 11 min.
- 2026-11-20 21:42 CET: pt-predator: still no way to locate rivals (Ranks/Diplomacy/profiles show strength, never position). Persona believed the drone reached ~15-20 tiles — #2895 (unlimited range) is deployed, so he likely only targeted nearby fog; the game doesn't signal that far targets are allowed. Two queued expansions vanished around a reconnect; Ranks #30/Tove vs Chronicle #27/Alden.
- 2026-11-20 22:06 CET: staging deployed mid-run, 401e00a0e → 1612dc143 (#2900 )
- 2026-11-20 22:29 CET: 'Server update in progress' banner for 45s+ (pt-warlord quit on it: past his 10s load limit). The game's own Relay Beacon suggestion failed with 'Cannot build here' in a popup titled 'Combat'.
- 2026-11-20 22:49 CET: pt-newcomer: scout report 'Show' button half-covered by the charges icon; all 3 taps fell through to the map (possibly harness, but consistent). Clipboard write warning again on a scout-report tap (2nd persona). Drone-first guide finds no town for 2 of 3 personas so far; beacon finds one instantly.
- 2026-11-20 22:50 CET: staging deployed mid-run, 1612dc143 → b21169c38 (#2899 )
- 2026-11-20 23:20 CET: pt-achiever: 'Simulation unavailable … Local action progress was rolled back' twice; second time manpower was still taken and the beacon seems built anyway (desync). Invisible charges badge caught map taps during beacon placement. 'Next Manifest ready in 34h 18m' frozen across ~10 min.
- 2026-11-20 23:30 CET: #2900 confirmed live: Kara refused an alliance with pt-diplomat because she's at war with Lena's ally Alden (persona loved it). Raw 'tile is not one of your frontier tiles' error after enabling auto-garrison.
- 2026-11-20 23:37 CET: harness — first sign-in for pt-optimiser didn't stick; second attempt worked.
- 2026-11-21 00:40 CET: harness — d1-2210-optimiser agent stopped by the 5-hour API usage limit after ~9 of 30 min; resumed at 00:40 only to write the diary. Ungarrisoned-town-earns-0 still unflagged on map/HUD (Run 3 finding, again); garrison button quoted 180 MP, charged 100.
- 2026-11-21 00:41 CET: staging deployed mid-run, b21169c38 → 35745843d (#2901 )
- 2026-11-21 03:21 CET: pt-predator: 0 of 37 empires met after three sessions; Hunt Planetary Defense 'No target in range' again; Victory race and manpower cap count 2 towns while he owns 3.
