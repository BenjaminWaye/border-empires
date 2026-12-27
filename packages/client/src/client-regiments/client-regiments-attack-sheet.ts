// The Attack sheet with standing regiments on (owner 2026-12-23: "make manual attacks use regiments too"). The
// server sends whole regiments at an enemy's garrisoned tile (apps/simulation/src/regiments/regiment-manual-attack.ts):
// one at open land, and where a town or AFC guards it the effort's 2, 3 or 4 for every defending unit. So on such a
// tile the sheet offers the three ratios, not a manpower slider, and says what it sends. A frontier tile keeps its
// own cost (owner: "keep it at 15 for the frontier"), so its sheet is unchanged.
import { MUSTER_ATTACK_COST, REGIMENT_SIZE, regimentEffortRatio, regimentsForFloor } from "@border-empires/shared";
import { flagsFillFromRegimentsOnly } from "./client-regiments-flag-note.js";
import { regimentEffortRatioFor } from "../client-muster-advance-effort/client-muster-advance-effort.js";
import type { MusterCommitPreset } from "../client-muster-commit-tab/client-muster-commit-tab.js";
import type { Tile } from "../client-types.js";
import { regimentBattleOddsFor, type RegimentBattleOdds } from "./client-regiments-battle-odds.js";

/** True when the server will size an attack on `tile` in whole regiments: regiments on, another House's garrisoned land. */
export const regimentSizedAttackTarget = (me: string, tile: Pick<Tile, "ownerId" | "ownershipState">): boolean =>
  flagsFillFromRegimentsOnly() && Boolean(tile.ownerId) && tile.ownerId !== me && tile.ownershipState === "SETTLED";

/** The battle an attack on `tile` would be, with its odds at each ratio; undefined for open land, or before the preview lands. */
export const regimentBattleAt = (me: string, tile: Pick<Tile, "x" | "y" | "ownerId" | "ownershipState"> | undefined): RegimentBattleOdds | undefined =>
  tile && regimentSizedAttackTarget(me, tile) ? regimentBattleOddsFor(`${tile.x},${tile.y}`) : undefined;

/** What an attack at open garrisoned land commits whatever the effort: the whole regiments that cover the tile's cost. */
export const openLandRegimentCommit = (floor: number): number => regimentsForFloor(floor) * REGIMENT_SIZE;

/** The small line under a preset on a regiment-sized sheet: "2:1". */
export const regimentAttackPresetNote = (preset: MusterCommitPreset): string => `${regimentEffortRatioFor(preset)}:1`;

/**
 * The ratio the server reads from a commitment (the same as regimentSizedManualAttack): the commitment over the
 * tile's own floor, as Normal/Extra/Double.
 */
export const regimentAttackRatio = (commitManpower: number, floor: number): number =>
  regimentEffortRatio((commitManpower * MUSTER_ATTACK_COST) / Math.max(1, floor));

/** What the attack sends, in place of "Spends N MP". */
export const regimentAttackSpendLine = (ratio: number): string =>
  `Sends 1 regiment at open land, losing only the tile's cost · ${ratio} for each defender where a town or AFC guards it (its militia counts as one)`;

/**
 * "Needs 4 regiments (2 defenders × 2) · flag at (5, 6) has 1, it waits for the rest": what a battle takes and what
 * the flag that pays holds (playtest 2026-12-26: "show Need 3 regiments, have 2"). Undefined until the preview says
 * the target is a battle; open land keeps regimentAttackSpendLine.
 */
export const regimentAttackNeedLine = (
  battle: RegimentBattleOdds | undefined,
  ratio: number,
  flag: Pick<Tile, "x" | "y" | "muster"> | undefined
): string | undefined => {
  const entry = battle?.odds.find((o) => o.ratio === ratio);
  if (!battle || !entry) return undefined;
  const need = `Needs ${entry.regiments === 1 ? "1 regiment" : `${entry.regiments} regiments`} (${battle.units} defender${battle.units === 1 ? "" : "s"} × ${ratio}, the militia counts as one)`;
  if (!flag) return need;
  const have = flag.muster?.regiments?.length ?? 0;
  return `${need} · flag at (${flag.x}, ${flag.y}) has ${have}${have < entry.regiments ? ", it waits for the rest" : ""}`;
};
