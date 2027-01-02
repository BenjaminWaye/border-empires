// Guide input for the "First battle" regiment step: which of the player's flags have regiments on them or coming.
// Undefined while the server runs without standing regiments, so the step and its wording never show there.
import { newcomerProtectedUntil } from "@border-empires/shared";
import { socialRemainingLabel } from "../client-panel-html/client-panel-html.js";
import { regimentsComing, waitingRegimentsFor } from "../client-regiments/client-regiments-flag-actions.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { clientRegiments } from "../client-regiments/client-regiments-state.js";
import type { Tile } from "../client-types.js";

type Point = { x: number; y: number };

export type GuideRegiments = {
  /** Standing on the player's flags. */
  onFlags: number;
  /** Marching to one of them, or training for it. */
  coming: number;
  /** A regiment waits in a town or AFC: Call Regiment brings it, nothing to train. */
  waiting: boolean;
  /** Every regiment the player has, on flags included. */
  owned: number;
  /** They have attacked with regiments already: no First battle to lead to. */
  fought?: true;
  /** How long the player's first town and AFC still can't be taken: "46h 10m". */
  protectedFor?: string;
  /** The player's flags: where the step points. */
  flagTiles: ReadonlyArray<Point>;
};

export const guideRegimentsOf = (tiles: ReadonlyMap<string, Tile>, flagTiles: ReadonlyArray<Point>, town?: Point, nowMs = Date.now()): GuideRegiments | undefined => {
  if (!flagsFillFromRegimentsOnly()) return undefined;
  const protectedUntil = newcomerProtectedUntil((town && tiles.get(`${town.x},${town.y}`)) ?? {}, nowMs);
  let onFlags = 0;
  let coming = 0;
  for (const flag of flagTiles) {
    onFlags += tiles.get(`${flag.x},${flag.y}`)?.muster?.regiments?.length ?? 0;
    coming += regimentsComing(flag);
  }
  return { onFlags, coming, waiting: waitingRegimentsFor(flagTiles[0] ?? { x: 0, y: 0 }).length > 0, owned: onFlags + (clientRegiments()?.regiments.length ?? 0), ...(clientRegiments()?.battles.some((battle) => battle.side === "ATTACKER") ? { fought: true as const } : {}), ...(protectedUntil === undefined ? {} : { protectedFor: socialRemainingLabel(protectedUntil, nowMs) }), flagTiles };
};
