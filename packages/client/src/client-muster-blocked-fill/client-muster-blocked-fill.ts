// The fill time on a refused attack. An attack draws only from a flag (packages/game-domain index.ts: the
// INSUFFICIENT_MUSTER gate reads the flag, never the pool), so "needs 120 mustered" showed while the pool held
// thousands and nothing said how long the flag would take (playtest Run 7). Whether an attack should top a flag up
// from the pool is an open owner decision; this only says when the flag will have enough.
//
// The flag is the one nearest the refused target that could fund it (findClosestOwnedMusterTile, using the target
// as the launch point: the server funds from any flag within 10 tiles of the launch tile, which borders the target).
// The time uses the flag's server-reported refill rate, like the Launch Attack sheet (client-muster-fill-eta.ts).

import { musterFillRatePerMin } from "@border-empires/shared";
import { findClosestOwnedMusterTile } from "../client-muster-attack-gate/client-muster-attack-gate.js";
import { fillDurationText, musterFillEtaMs } from "../client-muster-fill-eta/client-muster-fill-eta.js";
import { musterAvailableAt } from "../client-muster-transit/client-muster-transit.js";
import { REGIMENTS_FLAG_FILL_NOTE, flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { FLAG_BUSY_NOTE, flagBusyFor } from "../client-muster-transit/client-flag-busy.js";
import type { ClientState } from "../client-state/client-state.js";

export type BlockedFillState = Pick<ClientState, "tiles" | "me" | "manpower" | "manpowerCap" | "musterTransitByCommand" | "dockPairs" | "actionCurrent">;

/**
 * "Flag fills in ~3m" for the flag the refused attack on `state.actionCurrent` would use, short of `needed`;
 * "Flag paused: give it orders" for a stopped / awaiting-orders flag (its refill is paused, runtime-muster-tick.ts);
 * "Flag waits for manpower" when the pool can't cover the gap now; "" when there is no such flag or it already has it.
 */
export const blockedAttackFillNote = (state: BlockedFillState, needed: number): string => {
  const target = state.actionCurrent;
  if (!target) return "";
  const flag = findClosestOwnedMusterTile(state, target.x, target.y, target.x, target.y)?.tile;
  if (!flag?.muster) return "";
  const shortfall = needed - musterAvailableAt(state, flag, needed);
  if (shortfall <= 0) return "";
  if (flagsFillFromRegimentsOnly()) return REGIMENTS_FLAG_FILL_NOTE;
  if (flag.muster.marchStopped || flag.muster.awaitingOrders) return "Flag paused: give it orders";
  if (flagBusyFor(flag, needed)) return FLAG_BUSY_NOTE;
  let flagCount = 0;
  for (const tile of state.tiles.values()) if (tile.muster?.ownerId === state.me) flagCount += 1;
  const rate = flag.muster.ratePerMin ?? musterFillRatePerMin(state.manpowerCap, state.manpower) / Math.max(1, flagCount);
  const eta = musterFillEtaMs(shortfall, rate, state.manpower);
  return eta === undefined ? "Flag waits for manpower" : `Flag fills in ~${fillDurationText(eta)}`;
};
