// A muster flag's standing orders (docs/game-mechanics.md, "Flag orders"). A flag's mode says how it
// moves (HOLD stays, ADVANCE attacks what it can reach, MARCH heads for one tile); its focus says what
// it goes after. No focus is the plain behaviour: a HOLD flag only stages manpower, an ADVANCE flag
// ("Clear nearby") attacks the nearest hostile tile in reach.
//
//   BORDER (HOLD)    Hold the border: retake enemy frontier that creeps within HOLD_BORDER_RANGE_STEPS
//                    of the flag; never attacks settled land, never leaves.
//   TOWNS (ADVANCE)  Take towns: attacks toward the nearest visible enemy town in reach.
//   LOSSES (ADVANCE) Inflict losses on one House (focusOwnerId): its muster flags, relay beacons and the
//                    frontier tiles its supply hangs on come first, then its nearest land.

export type MusterFocus = "BORDER" | "TOWNS" | "LOSSES";

/** SET_MUSTER's focus: NONE clears a flag's focus, a missing one keeps it when the mode is unchanged. */
export type MusterFocusCommand = MusterFocus | "NONE";

/** How far (in muster walk steps) a Hold the border flag reaches to retake its frontier. */
export const HOLD_BORDER_RANGE_STEPS = 3;

/** Whether `focus` goes with `mode`: BORDER is a HOLD order, TOWNS and LOSSES are ADVANCE orders. */
export const musterFocusFitsMode = (mode: "HOLD" | "ADVANCE" | "MARCH", focus: MusterFocus): boolean =>
  focus === "BORDER" ? mode === "HOLD" : mode === "ADVANCE";

/**
 * The most a flag stages: its capacity, or less when the player set a spending limit on its orders
 * (MusterState.spendCap) so the rest of the pool stays free.
 */
export const musterStageLimit = (flagCap: number, spendCap: number | undefined): number =>
  spendCap !== undefined && spendCap > 0 ? Math.min(flagCap, spendCap) : flagCap;

/**
 * A flag marching with manpower set aside for its target. Other attacks take from it only when no other flag in range
 * can pay: a region attack beside the march drained it, so a 595 strike "filling in ~4m" stood at 85 four minutes
 * later (fast playtest run 5, pt-predator).
 */
export const flagSavesForStrike = (muster: { mode?: string | undefined; commitManpower?: number | undefined } | undefined): boolean =>
  muster?.mode === "MARCH" && (muster.commitManpower ?? 0) > 0;

type SupplyTile = { ownerId?: string | undefined; ownershipState?: string | undefined; terrain?: string | undefined };

const RING: ReadonlyArray<readonly [number, number]> = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];

/**
 * A FRONTIER tile its owner's supply hangs on, judged locally: the owner's land around it falls into
 * two or more separate arms (8-neighbour ring), so taking it splits that land and can cut the far arm
 * off from supply (encirclement, docs/game-mechanics.md "Frontier supply"). A cheap stand-in for the
 * client's full cut-vertex search: 8 tile reads, no graph walk. Settled tiles are supply themselves.
 */
export const isLocalSupplyCut = (
  tile: { x: number; y: number } & SupplyTile,
  tileAt: (x: number, y: number) => SupplyTile | undefined
): boolean => {
  if (tile.ownershipState !== "FRONTIER" || !tile.ownerId) return false;
  const owned = RING.map(([dx, dy]) => {
    const n = tileAt(tile.x + dx, tile.y + dy);
    return Boolean(n && n.terrain === "LAND" && n.ownerId === tile.ownerId);
  });
  if (owned.every(Boolean)) return false;
  // Count runs of owned tiles around the ring; a diagonal owned tile between two unowned edge
  // tiles still only touches its neighbours in the ring, so runs are counted on the 8-ring as is.
  let runs = 0;
  for (let i = 0; i < RING.length; i += 1) {
    if (owned[i] && !owned[(i + RING.length - 1) % RING.length]) runs += 1;
  }
  return runs >= 2;
};
