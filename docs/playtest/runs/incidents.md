# Incidents (harness, not game feedback) — staging run

- 2026-11-13 15:51–15:54 CET: staging API returned 502/503 for ~3 min right after the season-44 wipe (14:51:24Z). Henrik's first session hit it ("Connection interrupted", then a false "3D crashed" fallback to 2D — real client bug: connection failure counted as a 3D crash).
- 2026-11-13 15:56 CET: harness — subagent's tap on "Enter the map" was blocked by the pane's permission check because the setup screen also shows a stray "Sign in to your empire" heading. Henrik's slot stopped before the map; rerun as a retry. Brief now says the nation setup form is part of the game.
- 2026-11-13 ~16:08 CET: staging deploy 638bc3999 landed mid-session (Henrik saw 'Server update in progress, reconnecting' >70s and quit). Next deploy a930592d9 in progress at 16:10.
- 2026-11-13 ~16:20 CET: staging deploy a930592d9 (#2750) landed between sessions.
- 2026-11-13 ~17:00 CET: develop CI red (docs check: docs/house-charges-plan.md links missing galactic-campaign-design.md) -> staging deploys of 6ba0b756e/01c1dfb3e (#2752 guide soft-lock fix) skipped. Staging stays on a930592d9.
- 2026-11-13 ~19:16 CET: staging deploy ff8735a7b in progress during Sam's session ('Server update in progress' disconnect, one Commission tap failed). develop CI green again; includes #2752 guide soft-lock fix.
- 2026-11-13 ~19:35 CET: staging now on ff8735a7b (#2752 guide soft-lock fix, #2753 auto-join Sector Contest).
- 2026-11-13 ~20:2x CET: staging deploy 0bb5cf8da landed between sessions (Merge pull request #2756 from BenjaminWaye/agent/remove-imperial-ward).
- 2026-11-13 ~21:2x CET: staging deploy 1b441e1ad landed between sessions (Merge pull request #2754 from BenjaminWaye/ccr-3a0200fc-f13xaz).
- 2026-11-14 ~10:1x CET: staging on 529f498a6 Merge pull request #2765 from BenjaminWaye/agent/day1-bugs-guide-manufactory (bug-fix merge train: #2765 Manufactory, #2759 abandon confirm landing).
- 2026-11-14 ~11:00 CET: bug-fix merge train done — #2765 #2759 #2758 #2760 #2761 #2762 #2764 #2763 merged to develop; staging deploying (personas from Lena 12:30 on see them).
- 2026-11-14 ~11:xx CET: staging on eef35f7fc (all 8 Day-1 bug-fix PRs live from Lena 12:30 on).
- 2026-11-14 12:58 CET: staging API 502 during deploy of 87c423780 Merge pull request #2757 from BenjaminWaye/claude/tile-offset-grid-removal-bsad4p.
- 2026-11-14 ~13:10 CET: staging back (200) on 87c423780.
- 2026-11-14 16:45 CET: harness — Priya's load fell back to 2D ('3D crashed this browser'). Likely cause: orchestrator sign-in reloads/closes the tab while 3D is still starting, which the client counts as a crash. Consider signing in with ?renderer=2d to avoid poisoning the 3D crash counter.
- 2026-11-14 ~18:5x CET: staging deploy e83e57dec (Merge pull request #2766 from BenjaminWaye/ccr-8f60ea16-3x3241) — includes scout drone Explore (63e354505).
- 2026-11-15 00:0x: harness finding — the browser pane sends mouse clicks, not touch; on desktop input a click on an unclaimed tile expands immediately (deliberate), while real touch taps only inspect. 'One tap expands / silent waypoint' reports from personas are partly harness. Also: personas use @example.com, so email alerts (attacks, offers, manpower full) never reach them; 'nothing pulls me back' is partly harness.
- 2026-11-15 ~03:45 CET: overnight merge train landed 16 PRs (#2767 #2768 #2777 #2778 #2779 #2781 #2775 #2782 #2785 #2786 #2772 #2771 #2774 #2783 #2784 #2787 #2789 #2788); staging deploying in sequence, on 9397f34f2 at 03:45. Day 3 plays on this build.
