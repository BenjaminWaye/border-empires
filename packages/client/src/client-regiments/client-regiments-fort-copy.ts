// What forts and siege engines do while the server runs standing regiments (shared regiments/regiment-walls.ts):
// a fort's tier decides the regiments it holds, never its wall, and an engine only breaks walls.
import {
  FORT_PERIMETER_BY_VARIANT,
  FORT_TIER_LADDER,
  SIEGE_TIER_LADDER,
  fortPerimeterDefenseMult,
  regimentFortCapacity,
  regimentPerimeterMult,
  regimentWallMult,
  siegeRangeRadius,
  siegeVersusWallMult,
  REGIMENT_FORT_WALL_MULT,
  type FortVariant,
  type SiegeBatteryVariant
} from "@border-empires/shared";
import type { StructureModifier } from "@border-empires/game-domain";
import { flagsFillFromRegimentsOnly } from "./client-regiments-flag-note.js";

const short = (mult: number): string => `×${Number(mult.toFixed(2))}`;

/** A fort tier's own wall, before fort tech. */
export const fortWallMult = (variant: FortVariant): number => (flagsFillFromRegimentsOnly() ? regimentWallMult(variant) : FORT_TIER_LADDER[variant].defenseMult);

/** What a fort tier gives your garrisoned land around it, before fort tech. */
export const fortRingMult = (variant: FortVariant): number => (flagsFillFromRegimentsOnly() ? regimentPerimeterMult(variant) : fortPerimeterDefenseMult(variant));

/** The tier picker's line: "Holds 3 regiments · walls ×2 · ×1.33 within 2 tiles". */
export const regimentFortStat = (variant: FortVariant): string => {
  const holds = regimentFortCapacity(variant);
  const radius = FORT_PERIMETER_BY_VARIANT[variant].radius;
  return `${holds ? `Holds ${holds} regiments · walls` : "Walls"} ${short(regimentWallMult(variant))} · ${short(regimentPerimeterMult(variant))} within ${radius} tile${radius === 1 ? "" : "s"}`;
};

const wallLeft = (variant: SiegeBatteryVariant): string => short(REGIMENT_FORT_WALL_MULT / siegeVersusWallMult(SIEGE_TIER_LADDER[variant].attackMult, REGIMENT_FORT_WALL_MULT));

/** The tier picker's line: "Fort walls ×2 → ×1.2 · Range 7". */
export const regimentSiegeStat = (variant: SiegeBatteryVariant): string => `Fort walls ${short(REGIMENT_FORT_WALL_MULT)} → ${wallLeft(variant)} · Range ${siegeRangeRadius(variant)}`;

/** The structure card's one line, or undefined for anything else, and while regiments are off. */
export const regimentStructureRole = (kind: string): string | undefined => {
  if (!flagsFillFromRegimentsOnly()) return undefined;
  if (kind in FORT_TIER_LADDER) {
    const variant = kind as FortVariant;
    return regimentFortCapacity(variant) ? `A base for regiments. ${regimentFortStat(variant)}. Empty, it holds little.` : `A light wall. ${regimentFortStat(variant)}.`;
  }
  return kind in SIEGE_TIER_LADDER ? `Breaks walls, not regiments. ${regimentSiegeStat(kind as SiegeBatteryVariant)}.` : undefined;
};

/** The structure card's numbers, in place of the tier's own ×2.5 defence or +100% attack; undefined while regiments are off. */
export const regimentStructureModifiers = (kind: string): StructureModifier[] | undefined => {
  if (!flagsFillFromRegimentsOnly()) return undefined;
  const line = (statLabel: string, valueText: string): StructureModifier => ({ statLabel, valueText, tone: "positive", isTownWide: false });
  if (kind in FORT_TIER_LADDER) {
    const holds = regimentFortCapacity(kind as FortVariant);
    return [...(holds ? [line("Regiments", `${holds}`)] : []), line("Walls", short(regimentWallMult(kind as FortVariant)))];
  }
  return kind in SIEGE_TIER_LADDER ? [line("Fort walls", `${short(REGIMENT_FORT_WALL_MULT)} → ${wallLeft(kind as SiegeBatteryVariant)}`)] : undefined;
};

/** The Fortify and Siege rows' lines while regiments are on. */
export const regimentFortifyDetail = (upgrade: boolean): string | undefined =>
  flagsFillFromRegimentsOnly() ? (upgrade ? "A stronger tier holds more regiments. The wall stays the same." : "A fort holds regiments that guard the land around it. A Palisade is only a wall.") : undefined;
export const regimentSiegeDetail = (): string | undefined => (flagsFillFromRegimentsOnly() ? "Breaks the walls of forts in range. No help against regiments." : undefined);
