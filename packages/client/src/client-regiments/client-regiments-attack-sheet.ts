// The Attack sheet with standing regiments on (owner 2026-12-23: "make manual attacks use regiments too"). The
// server sends whole regiments at an enemy's garrisoned tile (apps/simulation/src/regiments/regiment-manual-attack.ts):
// one at open land, and where a town or AFC guards it the effort's 2, 3 or 4 for every defending unit. So on such a
// tile the sheet offers the three ratios, not a manpower slider, and says what it sends. A frontier tile keeps its
// own cost (owner: "keep it at 15 for the frontier"), so its sheet is unchanged.
import { MUSTER_ATTACK_COST, regimentEffortRatio } from "@border-empires/shared";
import { flagsFillFromRegimentsOnly } from "./client-regiments-flag-note.js";
import { regimentEffortRatioFor } from "../client-muster-advance-effort/client-muster-advance-effort.js";
import type { MusterCommitPreset } from "../client-muster-commit-tab/client-muster-commit-tab.js";
import type { Tile } from "../client-types.js";

/** True when the server will size an attack on `tile` in whole regiments: regiments on, another House's garrisoned land. */
export const regimentSizedAttackTarget = (me: string, tile: Pick<Tile, "ownerId" | "ownershipState">): boolean =>
  flagsFillFromRegimentsOnly() && Boolean(tile.ownerId) && tile.ownerId !== me && tile.ownershipState === "SETTLED";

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
