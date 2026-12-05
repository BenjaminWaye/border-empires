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

// The server caps each player's memory at 2000 (REMEMBERED_TILES_PER_PLAYER_MAX); never apply more than that.
const REMEMBERED_TILES_MAX = 2_000;

const REMEMBERED_FIELDS = ["resource", "town", "dockId", "fort", "observatory", "siegeBattery", "economicStructure", "watchtower", "waystation", "afc", "naturalWonder"] as const satisfies readonly (keyof Tile)[];

const holdsRememberedContent = (tile: Tile): boolean => REMEMBERED_FIELDS.some((field) => Boolean(tile[field]));

const isRememberedTile = (value: unknown): value is GatewayTileUpdate =>
  Boolean(value) && typeof value === "object" && Number.isInteger((value as GatewayTileUpdate).x) && Number.isInteger((value as GatewayTileUpdate).y);

/** Paints each remembered tile the client has no better data for as a fogged tile. Returns how many. */
export const applyRememberedTiles = (deps: GatewayTileSyncDeps, raw: unknown): number => {
  if (!Array.isArray(raw)) return 0;
  let painted = 0;
  let invalidatedTerrainCache = false;
  for (const entry of raw.slice(0, REMEMBERED_TILES_MAX)) {
    if (!isRememberedTile(entry)) continue;
    const existing = deps.state.tiles.get(deps.keyFor(entry.x, entry.y));
    // Live data wins, and so does content this tab already froze (same moment, or later than a server restart).
    if (existing && (!existing.fogged || holdsRememberedContent(existing))) continue;
    invalidatedTerrainCache = applyGatewayTileUpdate(deps, { ...entry, visibilityState: "FOG" }, true) || invalidatedTerrainCache;
    recordTileRevisionChange(deps.state, entry.x, entry.y);
    painted += 1;
  }
  if (painted > 0) deps.state.tilesRevision += 1;
  if (invalidatedTerrainCache) {
    deps.clearRenderCaches?.();
    deps.buildMiniMapBase?.();
  }
  return painted;
};

/** INIT's server-held fog memory beyond explored tiles: remembered structures first, then who took land lost out of sight. */
export const applyServerFogTileMemory = (deps: GatewayTileSyncDeps, player: { rememberedTiles?: unknown; lostTiles?: unknown }): void => {
  applyRememberedTiles(deps, player.rememberedTiles);
  applyLostTileMemory(deps.state, player.lostTiles);
};
