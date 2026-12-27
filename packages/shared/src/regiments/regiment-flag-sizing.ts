// How many regiments a human flag sends at one tile while REGIMENTS_ENABLED is on (owner 2026-12-23):
//  - land that isn't garrisoned (a frontier tile, barbarian land) keeps its own cost (owner 2026-12-23: "keep it
//    at 15 for the frontier");
//  - an Insurgent camp, which fights no battles: one regiment at a time;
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

/**
 * A flag on standing orders passes over a battle it would win less often than this, and waits when it finds nothing
 * better (owner 2026-12-27: "Should a flag on standing orders wait when its odds are below 50%", yes). The player's
 * own attacks and marches go ahead at any odds.
 */
export const FLAG_MIN_BATTLE_ODDS = 0.5;

/**
 * A Light flag's own, lower floor (owner 2026-12-27: "Let Light attack"): one regiment wins 42% on plain garrisoned
 * land and goes ahead. A town, land with a regiment near it, or a regiment worn below about 93 is under it.
 */
export const FLAG_MIN_BATTLE_ODDS_LIGHT = 0.35;

/** The odds a flag on standing orders needs before it starts a battle, from its effort's ratio. */
export const flagMinBattleOdds = (ratio: number): number => (ratio <= REGIMENT_EFFORT_RATIOS[0] ? FLAG_MIN_BATTLE_ODDS_LIGHT : FLAG_MIN_BATTLE_ODDS);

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
/** "4–8", "10+" or "1": how many regiments a wait needs, as the player sees it. */
export const regimentNeedText = (wait: RegimentWait): string =>
  wait.upTo !== undefined && wait.upTo > wait.regiments ? `${wait.regiments}–${wait.upTo}` : wait.defence === "HEAVY" ? `${wait.regiments}+` : `${wait.regiments}`;

/** `regimentsHere` is how many regiments the flag holds, hurt or not (a worn one still counts as one). */
export const regimentWaitText = (wait: RegimentWait, regimentsHere: number): string => {
  const need = regimentNeedText(wait);
  const noun = need === "1" ? "regiment" : "regiments";
  const here = Math.max(0, Math.floor(regimentsHere));
  const defence = wait.defence ? `, ${DEFENCE_TEXT[wait.defence]}` : "";
  // Effort only changes what guarded land needs; open land always takes whole regiments for its cost.
  const fix = wait.defence ? "call more or lower the effort" : "call more";
  return `Needs ${need} ${noun} for (${wait.x}, ${wait.y})${defence}. ${here} here — ${fix}.`;
};
