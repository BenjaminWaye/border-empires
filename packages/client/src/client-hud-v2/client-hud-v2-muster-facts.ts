// A muster flag's size and order in the tile panel's fact strip. The staged/cap
// figure used to live only in the muster buttons' tooltips, which a phone never
// shows, so tapping a flag gave no way to read its size (2026-11-16 playtest).

import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { musterStagedAndCap } from "../client-muster-tile-actions.js";
import { isOwnFlagOnFriendlyGround } from "../client-muster-allied-ground/client-muster-allied-ground.js";
import type { TileFact } from "./client-hud-v2-tile-facts.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { regimentCountText } from "../client-regiments/client-regiments-flag-text.js";
import { musterOrderName } from "../client-muster-orders/client-muster-order-name.js";

// The same name the Orders row and the tracker give it (a HOLD flag reads "Stay", not "Hold").
const musterOrder = (muster: NonNullable<Tile["muster"]>): string => musterOrderName(muster.mode, muster.focus);

/** Facts for your own muster flag on this tile; empty for anything else. */
export const musterFactsFor = (
  tile: Tile | undefined,
  state: Pick<ClientState, "me" | "manpowerCap" | "manpower" | "musterAmountRateByTile"> & Partial<Pick<ClientState, "allies">>
): TileFact[] => {
  // Your flag on your (or an ally's) tile: a flag left on a tile a rival just took, or a stale flag owner, shows nothing.
  if (!tile?.muster || !isOwnFlagOnFriendlyGround(state, tile)) return [];
  // With regiments on, the flag holds regiments, not pool manpower (owner 2026-12-25).
  if (flagsFillFromRegimentsOnly()) {
    const regiments = tile.muster.regiments;
    return [
      { label: "Flag", value: regimentCountText(regiments), ...(regiments?.length ? {} : { tone: "warn" as const }) },
      { label: "Order", value: musterOrder(tile.muster) }
    ];
  }
  const size = musterStagedAndCap(tile, state);
  if (!size) return [];
  return [
    { label: "Muster", value: Number.isFinite(size.cap) ? `${size.staged} / ${size.cap} manpower` : `${size.staged} manpower`, ...(size.staged >= size.cap ? { tone: "good" as const } : {}) },
    { label: "Order", value: musterOrder(tile.muster) }
  ];
};

/**
 * The flag's facts first, then the tile's; when that is too many, the tile's plain facts give way before
 * its warnings (an unfed town, a dormant building), which must stay visible.
 */
export const leadWithMusterFacts = (muster: readonly TileFact[], tile: readonly TileFact[], max: number): TileFact[] => {
  const out = [...muster, ...tile];
  for (let i = out.length - 1; out.length > max && i >= muster.length; i -= 1) {
    if (out[i]?.tone !== "warn") out.splice(i, 1);
  }
  return out.slice(0, max);
};
