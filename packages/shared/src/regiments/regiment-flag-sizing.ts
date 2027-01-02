// How many regiments a human flag sends at one tile while REGIMENTS_ENABLED is on (owner 2026-12-23):
//  - land that isn't garrisoned (a frontier tile, barbarian land) keeps its own cost (owner 2026-12-23: "keep it
//    at 15 for the frontier");
//  - an Insurgent camp, which fights no battles: the effort's 1, 2, 3 or 4 regiments, each one more lifting the odds of
//    its single roll (2026-12-29; one regiment whatever the effort before that);
//  - a House's garrisoned land (regiment-battle.ts): the flag's effort is a ratio, 1, 2, 3 or 4 of its regiments (1:1 added 2026-12-25) for every unit defending
//    the tile, its garrison counting as one. It waits until it holds them all, then sends them
//    together as one attack.
// The player is told why a flag waits, but only how big the defence roughly is (owner 2026-12-23: "Rough
// size"), never the defender's exact regiment count.
import { MUSTER_ATTACK_COST } from "../config.js";
import { REGIMENT_SIZE } from "./regiments.js";

/** The ratios a flag's effort picks between: Light, Normal, Extra, Double. Normal (2:1) is the default. */
export const REGIMENT_EFFORT_RATIOS = [1, 2, 3, 4] as const;
const DEFAULT_RATIO = REGIMENT_EFFORT_RATIOS[1];

/**
 * The ratio a flag's saved effort stands for. Its effort is still saved as a commitment over the generic
 * MUSTER_ATTACK_COST floor (Light 30, Normal 60 or none, Extra 90, Double 120), so the flag keeps one meaning for it
 * with regiments on or off.
 */
export const regimentEffortRatio = (commitManpower: number | undefined): number => {
  if (!commitManpower || !Number.isFinite(commitManpower)) return DEFAULT_RATIO;
  const ratio = DEFAULT_RATIO + Math.round((commitManpower / MUSTER_ATTACK_COST - 1) * 2);
  return Math.min(REGIMENT_EFFORT_RATIOS[3], Math.max(REGIMENT_EFFORT_RATIOS[0], ratio));
};

/** The commitment an order carries for `ratio`: what regimentEffortRatio reads back, whatever the target costs. */
export const regimentEffortCommit = (ratio: number): number => MUSTER_ATTACK_COST * (1 + (ratio - DEFAULT_RATIO) / 2);

/** Whole regiments that cover a tile's own attack cost: one for ordinary land. */
export const regimentsForFloor = (floor: number): number => Math.max(1, Math.ceil(floor / REGIMENT_SIZE));

export type RegimentDefence = "LIGHT" | "DEFENDED" | "HEAVY";

/** The rough size of a defence, by its units (militia included): 1-2 light, 3-4 defended, 5 or more heavy. */
export const regimentDefenceBand = (units: number): RegimentDefence => (units <= 2 ? "LIGHT" : units <= 4 ? "DEFENDED" : "HEAVY");

const BAND_UNITS: Readonly<Record<RegimentDefence, { min: number; max: number | undefined }>> = {
  LIGHT: { min: 1, max: 2 },
  DEFENDED: { min: 3, max: 4 },
  HEAVY: { min: 5, max: undefined }
};

/** What a flag waiting on a tile reports (MusterState.regimentWait). */
export type RegimentWait = {
  x: number;
  y: number;
  /** Regiments the attack needs; for guarded land the low end of the range its rough defence allows. */
  regiments: number;
  /** Guarded land only: the high end of that range; absent for a heavy defence (no upper end). */
  upTo?: number | undefined;
  /** Guarded land only: the defence's rough size. Absent for land no regiment guards. */
  defence?: RegimentDefence | undefined;
};

/** The wait report for a tile: exact for unguarded land, a range from the rough size for guarded land. */
export const regimentWaitFor = (x: number, y: number, floorRegiments: number, ratio: number, defenders: number | undefined): RegimentWait => {
  if (defenders === undefined) return { x, y, regiments: floorRegiments };
  const defence = regimentDefenceBand(defenders);
  const band = BAND_UNITS[defence];
  const regiments = Math.max(floorRegiments, band.min * ratio);
  return { x, y, regiments, defence, ...(band.max !== undefined ? { upTo: Math.max(regiments, band.max * ratio) } : {}) };
};

const DEFENCE_TEXT: Readonly<Record<RegimentDefence, string>> = { LIGHT: "lightly defended", DEFENDED: "defended", HEAVY: "heavily defended" };

/** "Needs 4–8 regiments for (368, 161), lightly defended. 3 here." -- the flag's status while it waits. */
/**
 * "4–8", "10+" or "1": how many regiments a wait needs, as the player sees it. With that many standing there already it
 * is the top of the range that counts, and worn ones are why: "Needs 4–8 regiments, 6 here" read as enough (round 22,
 * pt-warlord).
 */
export const regimentNeedText = (wait: RegimentWait, here = 0): string =>
  here >= wait.regiments && wait.defence !== "HEAVY" && (wait.upTo ?? 0) > wait.regiments ? `${here < wait.upTo! ? "up to " : ""}${wait.upTo} full-strength` :
  wait.upTo !== undefined && wait.upTo > wait.regiments ? `${wait.regiments}–${wait.upTo}` : wait.defence === "HEAVY" ? `${wait.regiments}+` : `${wait.regiments}`;

/** `coming` is how many are on the way or in training: once they cover the need, there is nothing left to call. `regimentsHere` is how many regiments the flag holds, hurt or not (a worn one still counts as one). */
export const regimentWaitText = (wait: RegimentWait, regimentsHere: number, coming = 0): string => {
  const here = Math.max(0, Math.floor(regimentsHere));
  const need = regimentNeedText(wait, here);
  const noun = need === "1" ? "regiment" : "regiments";
  const defence = wait.defence ? `, ${DEFENCE_TEXT[wait.defence]}` : "";
  // Effort changes what guarded land and camps need; one regiment is the least there is.
  const fix = wait.defence || wait.regiments > 1 ? "call more, or attack again at a lower effort" : "call more";
  const needs = `Needs ${need} ${noun} for (${wait.x}, ${wait.y})${defence}. ${here} here`;
  if (coming <= 0) return `${needs} — ${fix}.`;
  return here + coming >= wait.regiments ? `${needs}, ${coming} coming.` : `${needs}, ${coming} coming — ${fix}.`;
};
