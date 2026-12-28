// The Attack sheet with standing regiments on (owner 2026-12-23: "make manual attacks use regiments too"). The
// server sends whole regiments at an enemy's garrisoned tile (apps/simulation/src/regiments/regiment-manual-attack.ts):
// the effort's 1 to 4 for every defending unit, the tile's garrison counting as one. So on such a
// tile the sheet offers the three ratios, not a manpower slider, and says what it sends. A frontier tile keeps its
// own cost (owner: "keep it at 15 for the frontier"), so its sheet is unchanged.
import { MUSTER_ATTACK_COST, REGIMENT_SIZE, isFlagHeldFrontierTile, regimentEffortRatio, regimentsForFloor } from "@border-empires/shared";
import { flagsFillFromRegimentsOnly } from "./client-regiments-flag-note.js";
import { regimentEffortRatioFor } from "../client-muster-advance-effort/client-muster-advance-effort.js";
import type { MusterCommitPreset } from "../client-muster-commit-tab/client-muster-commit-tab.js";
import type { Tile } from "../client-types.js";
import { regimentBattleOddsFor, type RegimentBattleOdds } from "./client-regiments-battle-odds.js";

/** True when the server will size an attack on `tile` in whole regiments: regiments on, another House's garrisoned land, or frontier its regiments' flag holds. */
export const regimentSizedAttackTarget = (me: string, tile: Pick<Tile, "ownerId" | "ownershipState" | "muster">): boolean =>
  flagsFillFromRegimentsOnly() && Boolean(tile.ownerId) && tile.ownerId !== me && (tile.ownershipState === "SETTLED" || isFlagHeldFrontierTile(tile));

/** The battle an attack on `tile` would be, with its odds at each ratio; undefined for other land, or before the preview lands. */
export const regimentBattleAt = (me: string, tile: Pick<Tile, "x" | "y" | "ownerId" | "ownershipState" | "muster"> | undefined): RegimentBattleOdds | undefined =>
  tile && regimentSizedAttackTarget(me, tile) ? regimentBattleOddsFor(`${tile.x},${tile.y}`) : undefined;

/** An Insurgent camp fights no battle: the single roll decides it, for whole regiments whatever the effort. */
export const isRegimentCampTarget = (tile: Pick<Tile, "ownerId">): boolean => tile.ownerId?.startsWith("barbarian") === true;

/** What an attack at a camp commits: the whole regiments that cover the tile's cost. */
export const campRegimentCommit = (floor: number): number => regimentsForFloor(floor) * REGIMENT_SIZE;

/** The small line under a preset on a regiment-sized sheet: "2:1". */
export const regimentAttackPresetNote = (preset: MusterCommitPreset): string => `${regimentEffortRatioFor(preset)}:1`;

/**
 * The ratio the server reads from a commitment (the same as regimentSizedManualAttack): the commitment over the
 * tile's own floor, as Normal/Extra/Double.
 */
export const regimentAttackRatio = (commitManpower: number, floor: number): number =>
  regimentEffortRatio((commitManpower * MUSTER_ATTACK_COST) / Math.max(1, floor));

/**
 * "Sends 4 of 6 regiments", or "Needs 4 regiments, has 1" while the flag that pays is short: the only line under the efforts (owner
 * 2026-12-27: "Remove all that text! … this is a game not a book"). Open land takes 1; before the preview says what
 * guards the tile it reads the same. `keptBack`: regiments a flag on orders won't send, counted in what it needs.
 */
export const regimentAttackNeedLine = (battle: RegimentBattleOdds | undefined, ratio: number, flag: Pick<Tile, "muster"> | undefined, keptBack = 0): string => {
  const need = regimentsNeeded(battle, ratio);
  const have = flag?.muster?.regiments?.length ?? 0;
  const needed = need + keptBack;
  return have >= needed ? `Sends ${need} of ${have} regiment${have === 1 ? "" : "s"}` : `Needs ${needed} regiment${needed === 1 ? "" : "s"}, has ${have}`;
};

/** Regiments an attack at `ratio` takes: the battle's, or 1 before the preview says what defends the tile. */
export const regimentsNeeded = (battle: RegimentBattleOdds | undefined, ratio: number): number =>
  battle?.odds.find((o) => o.ratio === ratio)?.regiments ?? 1;
