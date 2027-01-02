// The battle odds the attack preview scores for a target with regiments on (gateway
// attack-preview-regiment-battle.ts): its defending units and the win chance at each effort ratio. The sheet reads
// them in place of the single roll, which the sim doesn't fight there (playtest 2026-12-26: "I'd be committing on
// the wrong number"). Kept per target tile, newest preview wins; bounded like the preview cache it rides on.
import { REGIMENT_SIZE } from "@border-empires/shared";

export type RegimentBattleOdds = {
  units: number;
  /** How many of the units are regiments, and their strength together. */
  regiments?: number;
  strength?: number;
  /** Another of your flags stands on another side of the target; already in the odds. */
  flanked?: boolean;
  odds: Array<{ ratio: number; regiments: number; winChance: number; winCost?: { low: number; high: number } }>;
  /** The same for numbers of regiments between the ratios. */
  between?: Array<{ regiments: number; winChance: number }>;
};

/**
 * A battle is fought with dice, so it is never promised: 100% on the card, then the whole army lost (six-player playtest
 * 2027-01-07, pt-warlord). Every screen reads its odds from here.
 */
const BEST_SHOWN = 0.99;
const shown = <T extends { winChance: number }>(odds: T): T => (odds.winChance > BEST_SHOWN ? { ...odds, winChance: BEST_SHOWN } : odds);

const KEPT = 64;
const byTarget = new Map<string, RegimentBattleOdds>();

const parse = (raw: unknown): RegimentBattleOdds | undefined => {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as { units?: unknown; odds?: unknown; regiments?: unknown; strength?: unknown; flanked?: unknown; between?: unknown };
  if (typeof r.units !== "number" || !Array.isArray(r.odds)) return undefined;
  const odds = r.odds.filter((o): o is RegimentBattleOdds["odds"][number] =>
    Boolean(o) && typeof o === "object" && typeof o.ratio === "number" && typeof o.regiments === "number" && typeof o.winChance === "number").map(shown);
  const between = (Array.isArray(r.between) ? r.between : []).filter((o): o is { regiments: number; winChance: number } =>
    Boolean(o) && typeof o === "object" && typeof o.regiments === "number" && typeof o.winChance === "number").map(shown);
  return {
    units: r.units,
    odds,
    ...(between.length > 0 ? { between } : {}),
    ...(typeof r.regiments === "number" ? { regiments: r.regiments } : {}),
    ...(typeof r.strength === "number" ? { strength: r.strength } : {}),
    ...(typeof r.flanked === "boolean" ? { flanked: r.flanked } : {})
  };
};

/** From an ATTACK_PREVIEW_RESULT: remembers (or forgets) the target's battle. */
export const rememberRegimentBattleOdds = (toKey: string, raw: unknown): void => {
  const odds = parse(raw);
  byTarget.delete(toKey);
  if (!odds) return;
  byTarget.set(toKey, odds);
  if (byTarget.size > KEPT) byTarget.delete(byTarget.keys().next().value as string);
};

export const regimentBattleOddsFor = (toKey: string): RegimentBattleOdds | undefined => byTarget.get(toKey);

/** The battle's win chance at `ratio`, or undefined when the target is no battle (or its odds haven't come). */
export const regimentBattleWinChanceAt = (toKey: string, ratio: number): number | undefined =>
  byTarget.get(toKey)?.odds.find((o) => o.ratio === ratio)?.winChance;

/** "A win usually costs 60–210 strength, a loss up to 200": four wins in five fall between; "" when the target is no battle or the server sent none. */
export const regimentWinCostLine = (toKey: string, ratio: number): string => {
  const scored = byTarget.get(toKey)?.odds.find((o) => o.ratio === ratio);
  const cost = scored?.winCost;
  if (!cost || typeof cost.low !== "number" || typeof cost.high !== "number") return "";
  const [low, high] = [Math.floor(cost.low / 10) * 10, Math.ceil(cost.high / 10) * 10];
  // A 96% attack that lost took both its regiments, and only the win's price had been named (playtest 2027-01-06, pt-warlord).
  // "Usually": one win in five falls outside the range, and a win at "20-140" took 201 (round 19, pt-predator).
  const loss = `a loss up to ${scored.regiments * REGIMENT_SIZE}`;
  return low > 0 ? `A win usually costs ${low}–${high} strength, ${loss}` : `A win usually costs up to ${high} strength, ${loss}`;
};

/**
 * The win chance with `count` regiments, when they outnumber the defenders; undefined otherwise. Between two scored
 * numbers it is the lower one's, so it never promises more than the army has.
 */
export const regimentBattleWinChanceWith = (toKey: string, count: number): number | undefined => {
  const battle = byTarget.get(toKey);
  if (!battle || count <= battle.units) return undefined;
  const scored = [...battle.odds, ...(battle.between ?? [])].filter((o) => o.regiments > battle.units && o.regiments <= count);
  return scored.sort((a, b) => b.regiments - a.regiments)[0]?.winChance;
};

/** Test seam. */
export const resetRegimentBattleOdds = (): void => byTarget.clear();
