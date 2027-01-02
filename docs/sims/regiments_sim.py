"""
Monte Carlo sketch of standing regiments meeting at a muster front
(docs/standing-regiments-plan.md, section 9).

Mirrors the live combat rules in packages/shared/src/frontier-combat/frontier-combat.ts:
  * Every tile is its own battle; committed attacker manpower is always lost.
  * The attacker commits BASE per battle (Normal effort). Commit scales the odds
    ratio by commit / BASE (commitOddsMultiplier).
  * A defending shield (stationed regiment or HOLD flag) matches the commit up to
    what it holds and divides the odds by 1 + match / BASE
    (shieldDefenseMultiplier). Both sides pay.
  * Proposed composition term: a counter multiplies the odds ratio by ADV,
    averaged in log space over the two sides' type fractions. It applies only
    when a shield (regiments) defends the tile.

Assumptions: a line of plain settled tiles, BASE = 60, p0 = 40% at Normal commit
against an unshielded tile. No forts, terrain, siege, tech or reach. The numbers
show direction, not final balance.

Run: python3 -I docs/sims/regiments_sim.py
"""
import math
import random

BASE = 60
P0 = 0.40
ADV = 1.5
# Guard (Titanium) beats Raiders; Raiders (Crystal) beat Gunners; Gunners (Umbrite) beat Guard.
BEATS = {("G", "R"), ("R", "U"), ("U", "G")}


def composition_mult(att, dfn):
    if not att or not dfn:
        return 1.0
    log_sum = 0.0
    for a, fa in att.items():
        for d, fd in dfn.items():
            if (a, d) in BEATS:
                log_sum += fa * fd * math.log(ADV)
            elif (d, a) in BEATS:
                log_sum -= fa * fd * math.log(ADV)
    return math.exp(log_sum)


def scale_odds(p, k):
    odds = p / (1 - p) * k
    return odds / (1 + odds)


def tiles_taken(attacker_mp, defender_mp, att_comp, def_comp, runs=4000, seed=7):
    rng = random.Random(seed)
    total = 0
    for _ in range(runs):
        a, d, taken = attacker_mp, defender_mp, 0
        while a >= BASE:
            match = min(BASE, d)
            k = (BASE / BASE) / (1 + match / BASE)
            if d > 0:
                k *= composition_mult(att_comp, def_comp)
            a -= BASE
            d -= match
            if rng.random() < scale_odds(P0, k):
                taken += 1
        total += taken
    return total / runs


G, U, R = {"G": 1}, {"U": 1}, {"R": 1}
MIX = {"G": 1 / 3, "U": 1 / 3, "R": 1 / 3}

if __name__ == "__main__":
    print("Tiles taken by a 600 MP attacker, by defender stationed MP")
    print(f"{'matchup':30s}" + "".join(f"{d:>8d}" for d in (0, 300, 600, 1200)))
    for name, ac, dc in [
        ("neutral", None, None),
        ("Gunners into Guard (counter)", U, G),
        ("Guard into Gunners (countered)", G, U),
        ("mix into Guard", MIX, G),
        ("Gunners into mix", U, MIX),
    ]:
        row = [tiles_taken(600, d, ac, dc) for d in (0, 300, 600, 1200)]
        print(f"{name:30s}" + "".join(f"{x:8.1f}" for x in row))
    print()
    print("One Normal attack into a full shield:")
    for name, ac, dc in [("neutral", None, None), ("counter", U, G), ("countered", G, U)]:
        k = 0.5 * (composition_mult(ac, dc) if ac else 1)
        print(f"  {name:10s} {scale_odds(P0, k) * 100:.0f}%")
    print(f"  no shield  {P0 * 100:.0f}%")
