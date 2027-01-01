// With regiments on, an attack on a House's garrisoned land is a battle (sim
// regiments/regiment-battle-attack.ts), not the single roll the preview's winChance scores. The playtest of
// 2026-12-26 found the attack sheet showed that single roll for a battle ("I'd be committing on the wrong number").
// So the preview also scores the battle at each effort ratio the sheet offers: the flag sends ratio x defending
// units whole regiments (the garrison counts as one), each at full strength.
import {
  REGIMENT_BATTLE_BASE_FRONTAGE,
  REGIMENT_EFFORT_RATIOS,
  REGIMENT_SIZE,
  garrisonUnit,
  attackingFlag,
  flankingFlag,
  regimentBattleForecast,
  regimentRanksMult,
  regimentsForFloor,
  type RegimentBattleForecast,
  type RegimentBattleUnit,
  type RegimentFlagFacts
} from "@border-empires/shared";

export type RegimentBattlePreview = {
  /** Defending units, the militia included: the flag sends ratio x this many regiments, or the tile's attack cost in regiments if more. */
  units: number;
  /** The attacker's chance to win at each ratio and what a win costs, for regiments at full strength. */
  odds: Array<{ ratio: number; regiments: number } & RegimentBattleForecast>;
  /** The same for numbers between the ratios: a march that can't have all it asked for goes with what it has. */
  between: Array<{ regiments: number; winChance: number }>;
  /** Another of the attacker's flags stands on another side of the target; already in the odds. */
  flanked: boolean;
  /** How many of the units are regiments, and their strength together: what a scout would count. */
  regiments: number;
  strength: number;
};

/** Each costs a few hundred simulated battles (~1.5 ms). */
const BETWEEN_MAX = 4;

type Point = { x: number; y: number };
/** The flank an attack from `launch` would have (shared regiment-tactics.ts), as the sim's runtime-attack-combat.ts reads it. */
export const flankAt = (launch: Point, target: Point, flags: readonly RegimentFlagFacts[] | undefined): boolean => flankingFlag(launch, target, flags ?? []) !== undefined;

/** The regiments an attack of `count` would send from the flag at `launch`, the strongest first and then the most experienced. */
const ranksFor = (launch: Point | undefined, flags: readonly RegimentFlagFacts[] | undefined, count: number): number => {
  const flag = launch ? attackingFlag(launch, flags ?? []) : undefined;
  const sent = [...(flag?.regiments ?? [])].sort((a, b) => b.size - a.size || b.wins - a.wins).slice(0, count);
  // The odds are for whole regiments, so each counts as one.
  return regimentRanksMult(sent.map(({ wins }) => ({ size: REGIMENT_SIZE, wins })), count * REGIMENT_SIZE);
};

export const regimentBattlePreview = (input: {
  /** The defender's regiments in range (AfcCombatFacts.targetRegimentDefenders); undefined: no battle. */
  defenders: readonly number[] | undefined;
  /** What each one's soldiers count for, from its rank. */
  bonuses?: readonly number[] | undefined;
  /** Where the attack comes from and the attacker's flags with regiments. */
  launch?: Point | undefined;
  flags?: readonly RegimentFlagFacts[] | undefined;
  flanked?: boolean | undefined;
  /** The tile's attack floor (the preview's requiredMuster): a flag never sends fewer regiments than cover it (sim muster-regiment-sizing.ts). */
  floor: number;
  /** Garrisoned land; false for frontier a flag of regiments holds. */
  garrisoned: boolean;
  targetHasActiveFort: boolean;
  atkEff: number;
  defEff: number;
}): RegimentBattlePreview | undefined => {
  if (!input.defenders) return undefined;
  const defenders: RegimentBattleUnit[] = [
    garrisonUnit(input.garrisoned),
    ...input.defenders.map((strength, i) => ({ id: `r${i}`, strength, bonus: input.bonuses?.[i] ?? 1 }))
  ];
  const units = defenders.length;
  const frontage = REGIMENT_BATTLE_BASE_FRONTAGE + (input.targetHasActiveFort ? 1 : 0);
  const edge = input.atkEff / Math.max(0.01, input.defEff);
  const forecastWith = (regiments: number): RegimentBattleForecast =>
    regimentBattleForecast({ attackerStrength: regiments * REGIMENT_SIZE, defenders, frontage, edge: edge * ranksFor(input.launch, input.flags, regiments) });
  const least = Math.max(regimentsForFloor(input.floor), units);
  return {
    units,
    between: Array.from({ length: units * Math.max(...REGIMENT_EFFORT_RATIOS) }, (_, i) => i + 1)
      .filter((count) => count > least && count % units !== 0)
      .slice(0, BETWEEN_MAX)
      .map((regiments) => ({ regiments, winChance: forecastWith(regiments).winChance })),
    flanked: input.flanked === true,
    regiments: input.defenders.length,
    strength: Math.round(input.defenders.reduce((sum, size) => sum + size, 0)),
    odds: REGIMENT_EFFORT_RATIOS.map((ratio) => {
      const regiments = Math.max(regimentsForFloor(input.floor), ratio * units);
      return { ratio, regiments, ...forecastWith(regiments) };
    })
  };
};
