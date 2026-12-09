// The battle screen's "Effective" strengths must explain the odds it shows next to them. The server's preview
// (and its locked result) report each side's strength before the committed effort; the effort then scales the
// attacker's odds ratio (applyOddsScale in frontier-combat.ts, commit / floor), as does an enemy shield flag
// (shieldDefenseMultiplier), and neither shows up in atkEff/defEff. So Extra or Double effort read e.g.
// "Effective 10 vs 15" (31% by the formula) beside a 47% ring (Playtest Run 6, pt-warlord). The odds are right;
// the strengths were missing a row. This adds it to the attacker: the strength that, through the same formula
// (combatWinChance, COMBAT_WIN_CHANCE_EXPONENT), gives the odds shown.
import { COMBAT_WIN_CHANCE_EXPONENT, combatWinChance } from "@border-empires/shared";
import type { TileCombatBreakdown } from "../client-types.js";

/** Below this the strengths already match the odds (rounding noise in the server's numbers). */
const MATCH_EPSILON = 0.0005;

/**
 * `breakdown` with the attacker's strength scaled so its Effective numbers give `winChance` (default: the
 * breakdown's own). Unchanged when they already agree, or when the odds can't come from a strength (0%, 100%,
 * an undefended target). `label` names the added row; without it the row is named from its direction, which
 * can't tell a bigger effort from a shield it partly cancels: pass it when the cause is known.
 */
export const breakdownMatchingOdds = (
  breakdown: TileCombatBreakdown | undefined,
  winChance: number | undefined = breakdown?.winChance,
  label?: string
): TileCombatBreakdown | undefined => {
  if (!breakdown || winChance === undefined) return breakdown;
  const atk = breakdown.attacker.effective;
  const def = breakdown.defender.effective;
  if (!(atk > 0) || !(def > 0) || !(winChance > 0) || !(winChance < 1)) return breakdown;
  if (Math.abs(combatWinChance(atk, def) - winChance) < MATCH_EPSILON) return { ...breakdown, winChance };
  // combatWinChance = a^k / (a^k + d^k), so a = d * (p / (1 - p))^(1/k).
  const target = def * (winChance / (1 - winChance)) ** (1 / COMBAT_WIN_CHANCE_EXPONENT);
  const mult = target / atk;
  return {
    ...breakdown,
    winChance,
    attacker: {
      ...breakdown.attacker,
      battle: [...breakdown.attacker.battle, { label: label ?? (mult >= 1 ? "Effort" : "Enemy shield flag"), mult }],
      battleMult: breakdown.attacker.battleMult * mult,
      effective: target
    }
  };
};
