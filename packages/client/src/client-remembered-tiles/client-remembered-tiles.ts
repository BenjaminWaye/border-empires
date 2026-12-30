// What stood on explored land out of sight, painted into the fog on INIT. The FOG delta freezes the client's
// copy of a tile as it leaves vision, but that copy only lives in the open tab: after a reload (every server
// update brings one) INIT carries only tiles in sight, so farmland or a waystation seen earlier vanished from the
// fog until the player looked again. The SubscribePlayer reply now carries `rememberedTiles` (apps/simulation
// remembered-tiles-store.ts): each tile as last seen (resource, structures, owner), captured when it left vision.
// Each is applied as a fogged tile unless the client already holds live data or its own remembered content
// there. Both renderers draw fogged tiles as remembered (client-map-3d-remembered-buildings.ts,
// drawRememberedStructures2D).
import type { Tile } from "../client-types.js";
import { applyGatewayTileUpdate, type GatewayTileSyncDeps, type GatewayTileUpdate } from "../client-gateway-sync/client-gateway-sync.js";
import { applyLostTileMemory } from "../client-lost-tile-memory/client-lost-tile-memory.js";
import { recordTileRevisionChange } from "../client-tile-merge/client-tile-merge.js";

// The server keeps at most 1000 structure, 1000 resource and 1500 bare House-land tiles per player (remembered-tiles-store.ts).
const REMEMBERED_TILES_MAX = 3_500;

const REMEMBERED_FIELDS = ["resource", "town", "dockId", "fort", "observatory", "siegeBattery", "economicStructure", "waystation", "afc", "naturalWonder"] as const satisfies readonly (keyof Tile)[];

const holdsRememberedContent = (tile: Tile): boolean => REMEMBERED_FIELDS.some((field) => Boolean(tile[field]));

const isRememberedTile = (value: unknown): value is GatewayTileUpdate =>
  Boolean(value) && typeof value === "object" && Number.isInteger((value as GatewayTileUpdate).x) && Number.isInteger((value as GatewayTileUpdate).y);

/** Paints each remembered tile the client has no better data for as a fogged tile. Returns the keys it painted. */
export const applyRememberedTiles = (deps: GatewayTileSyncDeps, raw: unknown): Set<string> => {
  const painted = new Set<string>();
  if (!Array.isArray(raw)) return painted;
  let invalidatedTerrainCache = false;
  for (const entry of raw.slice(0, REMEMBERED_TILES_MAX)) {
    if (!isRememberedTile(entry)) continue;
    const key = deps.keyFor(entry.x, entry.y);
    const existing = deps.state.tiles.get(key);
    // Live data wins. So does content this tab froze itself: it froze at the same leave edge the server captured,
    // and an in-place reconnect after a server restart may find the server's copy older (checkpoint lag).
    if (existing && (!existing.fogged || holdsRememberedContent(existing))) continue;
    invalidatedTerrainCache = applyGatewayTileUpdate(deps, { ...entry, visibilityState: "FOG" }, true) || invalidatedTerrainCache;
    recordTileRevisionChange(deps.state, entry.x, entry.y);
    painted.add(key);
  }
  if (painted.size > 0) deps.state.tilesRevision += 1;
  if (invalidatedTerrainCache) {
    deps.clearRenderCaches?.();
    deps.buildMiniMapBase?.();
  }
  return painted;
};

const lostTileKey = (entry: unknown): string | undefined =>
  entry && typeof entry === "object" ? `${(entry as { x?: unknown }).x},${(entry as { y?: unknown }).y}` : undefined;

/**
 * INIT's server-held fog memory beyond explored tiles: remembered tiles first, then who took land lost out of
 * sight -- except where a remembered tile was just painted, which is newer (captured when it last left vision).
 */
export const applyServerFogTileMemory = (deps: GatewayTileSyncDeps, player: { rememberedTiles?: unknown; lostTiles?: unknown }): void => {
  const remembered = applyRememberedTiles(deps, player.rememberedTiles);
  const lost = Array.isArray(player.lostTiles) && remembered.size > 0
    ? player.lostTiles.filter((entry) => !remembered.has(lostTileKey(entry) ?? ""))
    : player.lostTiles;
  applyLostTileMemory(deps.state, lost);
};
