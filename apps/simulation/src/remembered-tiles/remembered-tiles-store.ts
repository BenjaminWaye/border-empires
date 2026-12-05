import type { DomainTileState } from "@border-empires/game-domain";
import type { RememberedTileWire } from "@border-empires/sim-protocol";

import { TILE_OVERLAY_KEYS, overlayJsonFieldsFromTile, overlaySubstructuresFrom, townWireFields, type TileOverlays } from "../tile-overlay-fields/tile-overlay-fields.js";

/**
 * Server-side memory of what stood on a tile when it left a player's vision:
 * resources (farmland, fish, ...), towns, structures (waystations, forts, ...), docks and the owner then.
 *
 * Before this existed that memory lived only in the open browser tab (the FOG
 * delta freezes the client's copy of the tile). A reload -- every server
 * update brings one -- emptied it, and INIT only carries tiles in sight, so
 * a farm or waystation seen earlier vanished from the fog until the player
 * looked at it again. ExploredTilesStore keeps *which* tiles were explored;
 * this keeps *what was on them*.
 *
 * Captured on VisibilityCoverageCache's 1→0 edge (the tile's state right then
 * is what the player last saw, so nothing built later leaks through the fog)
 * and dropped on the 0→1 edge, when live data takes over. Only tiles with
 * something on them are kept, only for human players.
 *
 * Bounds: at most REMEMBERED_TILES_PER_PLAYER_MAX entries per player, oldest
 * capture evicted first (counted in `evictedTotal`); `retainOnly` drops ids
 * that are no longer players at every snapshot export.
 */
export const REMEMBERED_TILES_PER_PLAYER_MAX = 2_000;

/** Persisted shape: the tile fields the fog draws, substructures as objects (like mapTile). */
export type RememberedTileRecord = Pick<DomainTileState, "x" | "y" | "terrain"> &
  Partial<Pick<DomainTileState, "resource" | "prospectSignature" | "ownerId" | "ownershipState" | "dockId" | "town">> &
  TileOverlays;

export type RememberedTilesSnapshotEntry = { playerId: string; tiles: RememberedTileRecord[] };

export type RememberedTilesStats = { players: number; tiles: number; evictedTotal: number };

// Transient markers are not "something standing there": a tile with only these is not worth remembering.
const TRANSIENT_OVERLAYS: ReadonlySet<string> = new Set(["muster", "sabotage"]);

/** True when the fog would draw something on this tile beyond bare ground. */
export const hasRememberableContent = (tile: Partial<DomainTileState>): boolean => {
  if (tile.resource || tile.town || tile.dockId) return true;
  for (const key of TILE_OVERLAY_KEYS) if (!TRANSIENT_OVERLAYS.has(key) && tile[key]) return true;
  return false;
};

const recordFrom = (tile: DomainTileState): RememberedTileRecord => ({
  x: tile.x,
  y: tile.y,
  terrain: tile.terrain,
  ...(tile.resource ? { resource: tile.resource } : {}),
  ...(tile.prospectSignature ? { prospectSignature: tile.prospectSignature } : {}),
  ...(tile.ownerId ? { ownerId: tile.ownerId } : {}),
  ...(tile.ownershipState ? { ownershipState: tile.ownershipState } : {}),
  ...(tile.dockId ? { dockId: tile.dockId } : {}),
  ...(tile.town ? { town: tile.town } : {}),
  ...overlaySubstructuresFrom(tile)
});

/**
 * Gates a remembered resource by the viewer's tech *now* (revealedResourceValueForPlayer), the same rule as the
 * login export, so memory never names a resource the viewer cannot identify yet.
 */
export type RevealResource = (resource: DomainTileState["resource"]) => string | undefined;

/** Wire projection sent on subscribe; same overlay/town encoding as the login export (runtime-visible-state.ts). */
export const rememberedTileWire = (record: RememberedTileRecord, viewerId: string, revealResource: RevealResource): RememberedTileWire => {
  const resource = record.resource ? revealResource(record.resource) : undefined;
  return {
    x: record.x,
    y: record.y,
    terrain: record.terrain,
    ...(resource ? { resource } : {}),
    ...(record.prospectSignature ? { prospectSignature: record.prospectSignature } : {}),
    ...(record.ownerId ? { ownerId: record.ownerId } : {}),
    ...(record.ownershipState ? { ownershipState: record.ownershipState } : {}),
    ...(record.dockId ? { dockId: record.dockId } : {}),
    ...townWireFields(record.town),
    ...overlayJsonFieldsFromTile(record, viewerId),
    visibilityState: "FOG"
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object";

export class RememberedTilesStore {
  private readonly byPlayer = new Map<string, Map<string, RememberedTileRecord>>();
  private evicted = 0;

  constructor(private readonly maxPerPlayer = REMEMBERED_TILES_PER_PLAYER_MAX) {}

  /**
   * Coverage edge for one viewer. `tile` is the tile's current state; it is
   * read only on a leave edge. Callers pass only human viewers.
   */
  onCoverageEdge(viewerId: string, tileKey: string, entered: boolean, tile: DomainTileState | undefined): void {
    if (entered) {
      this.forget(viewerId, tileKey);
      return;
    }
    if (!tile || !hasRememberableContent(tile)) {
      // Seen bare: whatever was remembered there before is out of date.
      this.forget(viewerId, tileKey);
      return;
    }
    this.put(viewerId, tileKey, recordFrom(tile));
  }

  /** Wire tiles for one player's subscribe reply, oldest capture first. */
  wireFor(playerId: string, revealResource: RevealResource): RememberedTileWire[] {
    const tiles = this.byPlayer.get(playerId);
    return tiles ? [...tiles.values()].map((record) => rememberedTileWire(record, playerId, revealResource)) : [];
  }

  /** Unions a persisted snapshot into memory. Malformed entries are skipped, never thrown. */
  restore(entries: readonly RememberedTilesSnapshotEntry[] | undefined): void {
    if (!Array.isArray(entries)) return;
    for (const entry of entries as readonly unknown[]) {
      if (!isRecord(entry) || typeof entry.playerId !== "string" || entry.playerId.length === 0 || !Array.isArray(entry.tiles)) continue;
      for (const tile of entry.tiles as readonly unknown[]) {
        if (!isRecord(tile) || !Number.isInteger(tile.x) || !Number.isInteger(tile.y) || typeof tile.terrain !== "string") continue;
        const record = tile as RememberedTileRecord;
        const key = `${record.x},${record.y}`;
        // A live capture since boot is newer than the snapshot's.
        if (this.byPlayer.get(entry.playerId)?.has(key)) continue;
        this.put(entry.playerId, key, record);
      }
    }
  }

  /** Drops memory for ids that are no longer players (deleted accounts, removed AI). */
  retainOnly(isPlayer: (playerId: string) => boolean): void {
    for (const playerId of [...this.byPlayer.keys()]) if (!isPlayer(playerId)) this.byPlayer.delete(playerId);
  }

  exportSnapshot(): RememberedTilesSnapshotEntry[] {
    return [...this.byPlayer.keys()].sort().map((playerId) => ({ playerId, tiles: [...this.byPlayer.get(playerId)!.values()] }));
  }

  stats(): RememberedTilesStats {
    let tiles = 0;
    for (const memory of this.byPlayer.values()) tiles += memory.size;
    return { players: this.byPlayer.size, tiles, evictedTotal: this.evicted };
  }

  private put(playerId: string, tileKey: string, record: RememberedTileRecord): void {
    let memory = this.byPlayer.get(playerId);
    if (!memory) {
      memory = new Map();
      this.byPlayer.set(playerId, memory);
    }
    memory.delete(tileKey); // re-insert so Map order stays oldest-capture-first
    memory.set(tileKey, record);
    while (memory.size > this.maxPerPlayer) {
      const oldest = memory.keys().next().value;
      if (oldest === undefined) break;
      memory.delete(oldest);
      this.evicted += 1;
    }
  }

  private forget(playerId: string, tileKey: string): void {
    const memory = this.byPlayer.get(playerId);
    if (!memory) return;
    memory.delete(tileKey);
    if (memory.size === 0) this.byPlayer.delete(playerId);
  }
}

/** Size gauge for checkpoint logging: players held, tiles held, and players at the cap (so evicting). */
export const rememberedTilesStats = (
  entries: readonly RememberedTilesSnapshotEntry[] | undefined,
  maxPerPlayer = REMEMBERED_TILES_PER_PLAYER_MAX
): { players: number; tiles: number; playersAtCap: number } => ({
  players: entries?.length ?? 0,
  tiles: (entries ?? []).reduce((total, entry) => total + entry.tiles.length, 0),
  playersAtCap: (entries ?? []).filter((entry) => entry.tiles.length >= maxPerPlayer).length
});
