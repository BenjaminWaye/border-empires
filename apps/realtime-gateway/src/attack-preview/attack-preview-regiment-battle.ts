// With regiments on, an attack on garrisoned land near the defender's town or AFC is a battle (sim
// regiments/regiment-battle-attack.ts), not the single roll the preview's winChance scores. The playtest of
// 2026-12-26 found the attack sheet showed that single roll for a battle ("I'd be committing on the wrong number").
// So the preview also scores the battle at each effort ratio the sheet offers: the flag sends ratio x defending
// units whole regiments (the militia counts as one), each at full strength.
import {
  REGIMENT_BATTLE_BASE_FRONTAGE,
  REGIMENT_EFFORT_RATIOS,
  REGIMENT_MILITIA_SHARE,
  REGIMENT_SIZE,
  regimentBattleWinChance,
  type RegimentBattleUnit
} from "@border-empires/shared";

export type RegimentBattlePreview = {
  /** Defending units, the militia included: the flag sends ratio x this many regiments. */
  units: number;
  /** The attacker's chance to win at each ratio, for regiments at full strength. */
  odds: Array<{ ratio: number; regiments: number; winChance: number }>;
};

/** Enough samples for a steady percentage; the battle is at most 10 cheap rounds. */
const SAMPLES = 400;

export const regimentBattlePreview = (input: {
  /** The defender's regiments in range (AfcCombatFacts.targetRegimentDefenders); undefined: no battle. */
  defenders: readonly number[] | undefined;
  /** The tile's attack floor (the preview's requiredMuster): the militia is a share of it. */
  floor: number;
  targetHasActiveFort: boolean;
  atkEff: number;
  defEff: number;
  random?: () => number;
}): RegimentBattlePreview | undefined => {
  if (!input.defenders) return undefined;
  const defenders: RegimentBattleUnit[] = [
    { id: "militia", strength: Math.round(input.floor * REGIMENT_MILITIA_SHARE) },
    ...input.defenders.map((strength, i) => ({ id: `r${i}`, strength }))
  ];
  const units = defenders.length;
  const frontage = REGIMENT_BATTLE_BASE_FRONTAGE + (input.targetHasActiveFort ? 1 : 0);
  const edge = input.atkEff / Math.max(0.01, input.defEff);
  return {
    units,
    odds: REGIMENT_EFFORT_RATIOS.map((ratio) => {
      const regiments = ratio * units;
      const winChance = regimentBattleWinChance({ attackerStrength: regiments * REGIMENT_SIZE, defenders, frontage, edge }, SAMPLES, input.random);
      return { ratio, regiments, winChance };
    })
  };
};
