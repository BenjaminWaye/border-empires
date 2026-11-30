# First-15-minutes loop: final report (2026-11-30)

**Result:** the loop stopped on its stop rule, not on its target. The target was a mean of 9 or more with no persona below 8. The stop rule ends the loop after two rounds in a row without a better mean: round 4 only equalled round 3 (6.40), and round 5 fell to 6.20.

| Round | Mean | Lowest |
|---|---|---|
| 1 | 5.27 | 2 |
| 2 | 6.00 | 4 |
| 3 | 6.40 | 5 |
| 4 | 6.40 | 5 |
| 5 | 6.20 | 5 |

Scores per persona (rounds 1 to 5):

| Persona | r1 | r2 | r3 | r4 | r5 |
|---|---|---|---|---|---|
| newcomer | 2 | 6 | 6 | 6 | 6 |
| oldphone | 2 | 5 | 6 | 6 | 6 |
| diplomat | 5 | 6 | 6 | 6 | 7 |
| warlord | 5 | 5 | 7 | 6 | 6 |
| snacker | 5 | 5 | 7 | 7 | 6 |
| citybuilder | 5 | 6 | 7 | 7 | 6 |
| predator | 5 | 6 | 6 | 5 | 6 |
| grandparent | 5 | 6 | 5 | 5 | 5 |
| optimiser | 7 | 4 | 8 | 8 | 7 |
| explorer | 7 | 7 | 7 | 8 | 6 |
| achiever | 7 | 7 | 6 | 7 | 7 |
| craftseeker | 6 | 7 | 7 | 6 | 7 |
| strategist | 6 | 7 | 6 | 6 | 6 |
| worldbuilder | 6 | 7 | 7 | 7 | 6 |
| spender | 6 | 6 | 5 | 6 | 6 |

## What the loop achieved
- The two personas who would have quit in round 1 (newcomer and old phone, both 2) now land at 6.
- The bugs that broke a first session are fixed. Each fix shipped with a regression test.
  - The guide's food step no longer loops.
  - Towns no longer earn +0 coin.
  - Colour setup no longer rejects every colour.
  - Combat stalls, and fights that didn't show on the map.
  - Account erasure no longer aborts.
  - The assault screen closes after Confirm.
  - The guide card no longer folds away by itself.
  - "First Contact!" no longer fires on Insurgents.
  - Joining a full contest now shows "Wait for the next contest".
- Owner design changes that shipped:
  - The combat-tutorial ending.
  - Map markers in place of toasts.
  - Tap-to-explain words, and words explained the first time they're on screen.
  - The expandable minimap.
  - Envoy cards and per-House message threads.
  - Fealty only, with the top liege winning Diplomatic Dominance.
  - New and knocked-out players land 20–35 tiles from an AI House.

## Why the score stopped rising (round 5 asks, grouped)
Most of what's left is design, not bugs. Each group below is something one or more personas would need before they'd score 8.

1. **No rival in session one** (warlord, strategist, predator). Players now land 25–31 tiles from an AI House, but in 15 minutes nobody's sight reaches it. *Owner decision: finding it is what exploring is for, so this stays as designed.* The first fight still comes around minute 13, and one predator's muster flag stalled on "No target in range".
2. **Session-one walls on time and resources** (explorer, citybuilder):
   - The drone ran out after 6 minutes ("next in 3h 55m").
   - The next research costs 40 coin at 13.5 coin/day, so only Farm Plots could be built.
   *Earlier owner decision: coin pacing stays.*
3. **Too many words** (grandparent 5, newcomer). Both want plain words or fewer terms on screen early (Integrity, Victory race, charges, AFC, "-4 short"). The explain-on-first-sight change landed during this round and wasn't judged as a whole.
4. **Readability** (oldphone): the small grey and orange print is too small, and green text on orange tiles is hard to read.
5. **Planning safety** (optimiser): show reach before spending, and warn when a target is out of reach (they spent 40 manpower on a relic they couldn't use).
6. **Asks outside current scope:**
   - achievements (owner: no early achievements);
   - a cosmetic shop (owner: no shop for now);
   - a photo mode;
   - hand-drawn building icons (Farm Plot and Manufactory look almost the same);
   - a player-or-AI badge on House cards (this conflicts with hiding which Houses are human).

## Open items
- **"Retrying connection…" on first load:** seen 3 times out of 15 sign-ins, on the very first load after clearing storage. A reload fixed it every time. It could be the test harness, but it's worth checking, because a real first-time player would see the same stall.
- **"Demand fealty" accepted without contact:** the predator gained sworn Houses just by tapping Demand fealty in the menu, before meeting them. Check whether AI Houses should accept from a House they haven't met; PR #3124 (AI fealty redesign) is the place.
- **PR #3124 (AI fealty survival model):** waiting for the owner to approve the merge.
