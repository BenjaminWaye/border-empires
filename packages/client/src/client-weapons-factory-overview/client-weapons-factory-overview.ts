import {
  TITANIUM_WEAPONS_FACTORY_ATTACK_MULT_PER_BUILDING,
  TITANIUM_WEAPONS_FACTORY_DEFENSE_MULT_PER_BUILDING,
  UMBRITE_WEAPONS_FACTORY_ATTACK_MULT_PER_BUILDING,
  UMBRITE_WEAPONS_FACTORY_DEFENSE_MULT_PER_BUILDING,
  type ArsenalTotals
} from "@border-empires/shared";
import type { Tile } from "../client-types.js";

export const formatPercent = (mult: number): string => `${mult >= 0 ? "+" : ""}${(mult * 100).toFixed(1).replace(/\.0$/, "")}%`;

/** Attack and defense these plain copies add to the whole empire, as shares. */
export const arsenalShares = (copies: ArsenalTotals, defenseContributionMult = 1): { attack: number; defense: number } => ({
  attack: copies.titanium * TITANIUM_WEAPONS_FACTORY_ATTACK_MULT_PER_BUILDING + copies.umbrite * UMBRITE_WEAPONS_FACTORY_ATTACK_MULT_PER_BUILDING,
  defense: (copies.titanium * TITANIUM_WEAPONS_FACTORY_DEFENSE_MULT_PER_BUILDING + copies.umbrite * UMBRITE_WEAPONS_FACTORY_DEFENSE_MULT_PER_BUILDING) * defenseContributionMult
});

// This one building's own contribution, empire-wide however far the fight is.
// `strength`: what its place makes it worth in plain copies (standingFactoryStrength). The empire-wide total is
// shown on the tech tab's Attack/Defense stats.
export const weaponsFactoryOwnBonusLine = (tile: Tile, defenseContributionMult = 1, strength = 1): string | undefined => {
  if (tile.economicStructure?.status !== "active") return undefined;
  const type = tile.economicStructure.type;
  if (type !== "TITANIUM_WEAPONS_FACTORY" && type !== "UMBRITE_WEAPONS_FACTORY") return undefined;
  const titanium = type === "TITANIUM_WEAPONS_FACTORY";
  const { attack, defense } = arsenalShares({ titanium: titanium ? strength : 0, umbrite: titanium ? 0 : strength }, defenseContributionMult);
  return `This ${titanium ? "Titanium" : "Umbrite"} Weapons Factory contributes ${formatPercent(attack)} attack / ${formatPercent(defense)} defense to your empire.`;
};
