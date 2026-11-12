# Incidents (harness, not game feedback)

- 2026-11-12 15:45 — d1-1400-oldphone INVALID (rerun). Browser pane scaled the 375x812 emulated viewport to fit the pane and then mis-mapped tap x (frame x 140 → css 66 instead of ~181). Gerald's "taps land at x/2,y/2" was this harness bug, not the game: verified at an unscaled 375x580 viewport that a 2D tap selects the tile under the finger. Fix: brief now requires an unscaled viewport (coordinate frame must equal 2× the CSS size). Old entry kept as runs/pt-oldphone/invalid-d1-1400-harness-bug.md (its colour/text-size notes may still be valid).
