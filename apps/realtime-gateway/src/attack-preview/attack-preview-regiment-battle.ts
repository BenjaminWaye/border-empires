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
  regimentBattleWinChance,
  regimentsForFloor,
  type RegimentBattleUnit
} from "@border-empires/shared";

export type RegimentBattlePreview = {
  /** Defending units, the militia included: the flag sends ratio x this many regiments, or the tile's attack cost in regiments if more. */
  units: number;
  /** The attacker's chance to win at each ratio, for regiments at full strength. */
  odds: Array<{ ratio: number; regiments: number; winChance: number }>;
};

export const regimentBattlePreview = (input: {
  /** The defender's regiments in range (AfcCombatFacts.targetRegimentDefenders); undefined: no battle. */
  defenders: readonly number[] | undefined;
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
    ...input.defenders.map((strength, i) => ({ id: `r${i}`, strength }))
  ];
  const units = defenders.length;
  const frontage = REGIMENT_BATTLE_BASE_FRONTAGE + (input.targetHasActiveFort ? 1 : 0);
  const edge = input.atkEff / Math.max(0.01, input.defEff);
  return {
    units,
    odds: REGIMENT_EFFORT_RATIOS.map((ratio) => {
      const regiments = Math.max(regimentsForFloor(input.floor), ratio * units);
      const winChance = regimentBattleWinChance({ attackerStrength: regiments * REGIMENT_SIZE, defenders, frontage, edge });
      return { ratio, regiments, winChance };
    })
  };
};
