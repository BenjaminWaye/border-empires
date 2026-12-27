// Fort walls and siege engines while standing regiments are on (owner 2026-12-27; docs/standing-regiments-plan.md,
// "Forts as bases"). A fort is a base: every tier has the same wall and differs in the regiments it holds
// (regimentFortCapacity). A siege engine only breaks walls; it adds nothing against regiments or land without a wall.
// Applies to one House attacking another's garrisoned land (FrontierCombatModifiers.regimentWalls); Insurgents and
// worlds without regiments keep the tier multipliers.
import type { FortVariant } from "../types.js";

const isInsurgent = (id: string | undefined): boolean => id === undefined || id.startsWith("barbarian");

/** The combat modifier for an attack between two Houses, given whether regiments are on. */
export const regimentWallsModifier = (enabled: boolean, attackerId: string, defenderId: string | undefined): { regimentWalls?: true } =>
  enabled && !isInsurgent(attackerId) && !isInsurgent(defenderId) ? { regimentWalls: true } : {};

export const REGIMENT_FORT_WALL_MULT = 2;
export const REGIMENT_PALISADE_WALL_MULT = 1.35;
/** The part of a fort's wall that covers the land around it, whatever the tier. */
export const REGIMENT_PERIMETER_SHARE = 1 / 3;

export const regimentWallMult = (variant: FortVariant): number => (variant === "PALISADE" ? REGIMENT_PALISADE_WALL_MULT : REGIMENT_FORT_WALL_MULT);

export const regimentPerimeterMult = (variant: FortVariant, techMult = 1): number => 1 + (regimentWallMult(variant) * techMult - 1) * REGIMENT_PERIMETER_SHARE;

/**
 * The part of a wall an engine breaks, from its attack multiplier: a Siege Battery (1.6) 40%, a Siege Tower (1.8)
 * 60%, a Dread Tower (2.0) 80%, so a fort's x2 is left at x1.6, x1.4 or x1.2.
 */
export const siegeWallBreach = (siegeMult: number | undefined): number => (siegeMult && siegeMult > 1 ? Math.min(0.8, Math.max(0, siegeMult - 1.2)) : 0);

/** What an engine is worth to the attacker against a wall of `wallMult`: the wall over what is left of it. */
export const siegeVersusWallMult = (siegeMult: number | undefined, wallMult: number): number =>
  wallMult > 1 ? wallMult / (1 + (wallMult - 1) * (1 - siegeWallBreach(siegeMult))) : 1;
