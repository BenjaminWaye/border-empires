/**
 * Tile fields of systems that were removed from the game but that worlds
 * saved before the removal can still carry: in the persisted worldgen
 * baseline (`worldgen_baselines`), in v0/v1 snapshots and in stored
 * TILE_DELTA_BATCH events.
 *
 *   - `watchtower` / `watchtowerJson`: world-generated Watchtower sites,
 *     removed on 2026-12-23 (owner decision). Not to be confused with the
 *     Watchtower Engine natural wonder, which is kept.
 *
 * Snapshot hydration (runtime-hydration.ts), event recovery
 * (event-recovery.ts) and the overlay table (TILE_OVERLAY_WIRE_FIELDS) list
 * the fields they copy, so they already drop these. This strips them where a
 * stored tile is otherwise passed through whole: the worldgen baseline read
 * back from SQLite, which every v1 snapshot expands on top of.
 */
export const RETIRED_TILE_FIELDS = ["watchtower", "watchtowerJson"] as const;

const hasRetiredField = (tile: object): boolean => RETIRED_TILE_FIELDS.some((field) => field in tile);

/** `tile` without any retired field; the same object when it has none. */
export const withoutRetiredTileFields = <T extends object>(tile: T): T => {
  if (!hasRetiredField(tile)) return tile;
  const copy: Partial<Record<string, unknown>> = { ...(tile as Record<string, unknown>) };
  for (const field of RETIRED_TILE_FIELDS) delete copy[field];
  return copy as T;
};

/** Strips retired fields from every tile; returns the input array when no tile had one, and how many tiles changed. */
export const stripRetiredTileFields = <T extends object>(tiles: T[]): { tiles: T[]; strippedTileCount: number } => {
  let strippedTileCount = 0;
  const out = tiles.map((tile) => {
    const stripped = withoutRetiredTileFields(tile);
    if (stripped !== tile) strippedTileCount += 1;
    return stripped;
  });
  return strippedTileCount === 0 ? { tiles, strippedTileCount } : { tiles: out, strippedTileCount };
};
