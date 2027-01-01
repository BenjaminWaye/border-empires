import type { DomainTileState } from "@border-empires/game-domain";
import type { RememberedTileWire } from "@border-empires/sim-protocol";

import { withoutRetiredTileFields } from "../retired-tile-fields/retired-tile-fields.js";
import { isBarbarianOwner } from "../runtime-encirclement-application.js";
import { TILE_OVERLAY_KEYS, overlayJsonFieldsFromTile, overlaySubstructuresFrom, townWireFields, type TileOverlays } from "../tile-overlay-fields/tile-overlay-fields.js";

/**
 * Server-side memory of what stood on a tile when it left a player's vision:
 * resources (farmland, fish, ...), towns, structures (waystations, forts, ...),
 * docks and the owner then. Bare land another House garrisoned or claimed is kept too, so its
 * border still stands on the map after a reload (fast playtest run 15; claims since round 7).
 *
 * Before this existed that memory lived only in the open browser tab (the FOG
 * delta freezes the client's copy of the tile). A reload -- every server
 * update brings one -- emptied it, and INIT only carries tiles in sight, so
 * farmland or a waystation seen earlier vanished from the fog until the player
 * looked at it again. ExploredTilesStore keeps *which* tiles were explored;
 * this keeps *what was on them*.
 *
 * Captured on VisibilityCoverageCache's 1→0 edge (the tile's state right then
 * is what the player last saw, so nothing built later leaks through the fog)
 * and dropped on the 0→1 edge, when live data takes over. A leave is staged
 * until the current synchronous operation ends: drone steps and vision-radius
 * resyncs remove coverage and add it straight back, and those cells' leave
 * and re-enter cancel out instead of churning (or evicting) real memories.
 *
 * Bounds: per player, at most REMEMBERED_STRUCTURES_PER_PLAYER_MAX tiles with
 * a town/structure/dock and REMEMBERED_RESOURCES_PER_PLAYER_MAX resource-only
 * tiles and REMEMBERED_TERRITORY_PER_PLAYER_MAX bare tiles of Houses' garrisoned land and
 * REMEMBERED_CLAIMS_PER_PLAYER_MAX of their claims, each oldest
 * capture first, so a sweep over farmland cannot push out towns. Across all players at most REMEMBERED_TILES_TOTAL_MAX, evicting from
 * the largest memory. A Sovereign Siege Engine is passed over by both caps while
 * anything else can go: once it has fired, every House keeps it on the map in
 * fog for the rest of the game (worldbreaker-reveal.ts). Every eviction counts in rememberedTilesEvictedTotal().
 * `retainOnly` drops ids that are no longer players at every snapshot export.
 */
export const REMEMBERED_STRUCTURES_PER_PLAYER_MAX = 1_000;
export const REMEMBERED_RESOURCES_PER_PLAYER_MAX = 1_000;
export const REMEMBERED_TERRITORY_PER_PLAYER_MAX = 1_500;
export const REMEMBERED_CLAIMS_PER_PLAYER_MAX = 750;
export const REMEMBERED_TILES_TOTAL_MAX = 40_000;

/** Persisted shape: the tile fields the fog draws, substructures as objects (like mapTile). */
export type RememberedTileRecord = Pick<DomainTileState, "x" | "y" | "terrain"> &
  Partial<Pick<DomainTileState, "resource" | "prospectSignature" | "ownerId" | "ownershipState" | "dockId" | "town">> &
  TileOverlays;

/**
 * One remembered tile in a snapshot. Flat (one entry per tile, not per player) so the
 * snapshot stringifier's size router sees its real length (snapshot-stringifier.ts largestArrayLength).
 */
export type RememberedTilesSnapshotEntry = RememberedTileRecord & { playerId: string };

export type RememberedTilesStats = { players: number; tiles: number; evictedTotal: number };

type Kind = "structures" | "resources" | "territory" | "claims";
/** Least worth keeping first: what the global cap evicts. */
const EVICTION_ORDER = ["claims", "territory", "resources", "structures"] as const satisfies readonly Kind[];
type PlayerMemory = Record<Kind, Map<string, RememberedTileRecord>>;
type PendingLeave = { playerId: string; tileKey: string; record: RememberedTileRecord };

// Transient markers are not "something standing there": never kept, and a tile with only these is not remembered.
const TRANSIENT_OVERLAYS: ReadonlySet<string> = new Set(["muster", "sabotage"]);

/** Never evicted while anything else can be (few exist: Great Projects are one per world). */
const isPinned = (record: RememberedTileRecord): boolean => record.economicStructure?.type === "SOVEREIGN_SIEGE_ENGINE";

let evictedTotal = 0;
/** Process-wide count of remembered tiles dropped by a cap (logged at every checkpoint). */
export const rememberedTilesEvictedTotal = (): number => evictedTotal;

const hasStructure = (tile: Partial<DomainTileState>): boolean => {
  if (tile.town || tile.dockId) return true;
  for (const key of TILE_OVERLAY_KEYS) if (!TRANSIENT_OVERLAYS.has(key) && tile[key]) return true;
  return false;
};

/** True when the fog would draw something on this tile beyond bare ground. */
export const hasRememberableContent = (tile: Partial<DomainTileState>): boolean => Boolean(tile.resource) || hasStructure(tile);

/**
 * Another House's land, garrisoned or claimed: its border is drawn on. Of the Insurgents' land only a camp (garrisoned):
 * a scouted one was "last seen unclaimed" after a reload, with a regiment trained for it (playtest 2027-01-01, pt-oldphone).
 */
const isRivalTerritory = (tile: Partial<DomainTileState>, viewerId: string): boolean =>
  Boolean(tile.ownershipState && tile.ownerId) && tile.ownerId !== viewerId && (!isBarbarianOwner(tile.ownerId!) || tile.ownershipState === "SETTLED");

const isRememberable = (tile: Partial<DomainTileState>, viewerId: string): boolean => hasRememberableContent(tile) || isRivalTerritory(tile, viewerId);

const kindOf = (record: RememberedTileRecord): Kind => (hasStructure(record) ? "structures" : record.resource ? "resources" : record.ownershipState === "FRONTIER" ? "claims" : "territory");

/** Every kind, in the order a reply and a snapshot list them. */
const KINDS = ["structures", "resources", "territory", "claims"] as const satisfies readonly Kind[];

const memorySize = (memory: PlayerMemory): number => KINDS.reduce((sum, kind) => sum + memory[kind].size, 0);

const recordFrom = (tile: DomainTileState): RememberedTileRecord => {
  const overlays = overlaySubstructuresFrom(tile);
  delete overlays.muster;
  delete overlays.sabotage;
  return {
    x: tile.x,
    y: tile.y,
    terrain: tile.terrain,
    ...(tile.resource ? { resource: tile.resource } : {}),
    ...(tile.prospectSignature ? { prospectSignature: tile.prospectSignature } : {}),
    ...(tile.ownerId ? { ownerId: tile.ownerId } : {}),
    ...(tile.ownershipState ? { ownershipState: tile.ownershipState } : {}),
    ...(tile.dockId ? { dockId: tile.dockId } : {}),
    ...(tile.town ? { town: tile.town } : {}),
    ...overlays
  };
};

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

export type RememberedTilesLimits = { structuresPerPlayer: number; resourcesPerPlayer: number; territoryPerPlayer: number; claimsPerPlayer: number; total: number };

export class RememberedTilesStore {
  private readonly byPlayer = new Map<string, PlayerMemory>();
  private readonly pending = new Map<string, PendingLeave>();
  private flushScheduled = false;
  private total = 0;
  private readonly limits: RememberedTilesLimits;

  constructor(limits: Partial<RememberedTilesLimits> = {}) {
    this.limits = {
      structuresPerPlayer: limits.structuresPerPlayer ?? REMEMBERED_STRUCTURES_PER_PLAYER_MAX,
      resourcesPerPlayer: limits.resourcesPerPlayer ?? REMEMBERED_RESOURCES_PER_PLAYER_MAX,
      territoryPerPlayer: limits.territoryPerPlayer ?? REMEMBERED_TERRITORY_PER_PLAYER_MAX,
      claimsPerPlayer: limits.claimsPerPlayer ?? REMEMBERED_CLAIMS_PER_PLAYER_MAX,
      total: limits.total ?? REMEMBERED_TILES_TOTAL_MAX
    };
  }

  /**
   * Coverage edge for one viewer. `tile` is the tile's current state; it is
   * read only on a leave edge. Callers pass only human viewers.
   */
  onCoverageEdge(viewerId: string, tileKey: string, entered: boolean, tile: DomainTileState | undefined): void {
    const pendingKey = `${viewerId}|${tileKey}`;
    if (entered) {
      // A leave staged earlier in this same operation: coverage bounced, nothing changed for the player.
      if (this.pending.delete(pendingKey)) return;
      this.forget(viewerId, tileKey);
      return;
    }
    if (!tile || !isRememberable(tile, viewerId)) {
      // Seen bare: whatever was remembered there before is out of date.
      this.pending.delete(pendingKey);
      this.forget(viewerId, tileKey);
      return;
    }
    this.pending.set(pendingKey, { playerId: viewerId, tileKey, record: recordFrom(tile) });
    if (!this.flushScheduled) {
      this.flushScheduled = true;
      queueMicrotask(() => this.flush());
    }
  }

  /**
   * Remembers a tile that is still in sight, so the memory survives even if the sight is lost without a leave edge
   * (a temporary look ended by a restart). The leave edge later replaces it with what was last seen. Human viewers only.
   */
  rememberInSight(playerId: string, tile: DomainTileState): void {
    if (hasRememberableContent(tile)) this.put(playerId, `${tile.x},${tile.y}`, recordFrom(tile));
  }

  /** Commits staged leaves. Runs at the end of the operation that staged them, and before every read. */
  flush(): void {
    this.flushScheduled = false;
    if (this.pending.size === 0) return;
    const staged = [...this.pending.values()];
    this.pending.clear();
    for (const leave of staged) this.put(leave.playerId, leave.tileKey, leave.record);
  }

  /** Wire tiles for one player's subscribe reply, oldest capture first within each kind. */
  wireFor(playerId: string, revealResource: RevealResource): RememberedTileWire[] {
    this.flush();
    const memory = this.byPlayer.get(playerId);
    if (!memory) return [];
    return KINDS.flatMap((kind) => [...memory[kind].values()]).map((record) => rememberedTileWire(record, playerId, revealResource));
  }

  /** What `playerId` remembers standing on `tileKey` ("x,y") as they last saw it, if anything; bare land is nothing. */
  recall(playerId: string, tileKey: string): RememberedTileRecord | undefined {
    this.flush();
    const memory = this.byPlayer.get(playerId);
    return memory?.structures.get(tileKey) ?? memory?.resources.get(tileKey);
  }

  /** Unions a persisted snapshot into memory. Malformed entries are skipped, never thrown. */
  restore(entries: readonly RememberedTilesSnapshotEntry[] | undefined): void {
    if (!Array.isArray(entries)) return;
    for (const entry of entries as readonly unknown[]) {
      if (!isRecord(entry) || typeof entry.playerId !== "string" || entry.playerId.length === 0) continue;
      if (!Number.isInteger(entry.x) || !Number.isInteger(entry.y) || typeof entry.terrain !== "string") continue;
      const { playerId, ...stored } = entry as RememberedTilesSnapshotEntry;
      // Memory saved before a system was removed can hold only that (e.g. a watchtower site): nothing left to draw.
      const record = withoutRetiredTileFields(stored);
      if (!isRememberable(record, playerId)) continue;
      this.put(playerId, `${record.x},${record.y}`, record);
    }
  }

  /** Drops memory for ids that are no longer players (deleted accounts, removed AI). */
  retainOnly(isPlayer: (playerId: string) => boolean): void {
    this.flush();
    for (const [playerId, memory] of [...this.byPlayer]) {
      if (isPlayer(playerId)) continue;
      this.total -= memorySize(memory);
      this.byPlayer.delete(playerId);
    }
  }

  exportSnapshot(): RememberedTilesSnapshotEntry[] {
    this.flush();
    const entries: RememberedTilesSnapshotEntry[] = [];
    for (const playerId of [...this.byPlayer.keys()].sort()) {
      const memory = this.byPlayer.get(playerId)!;
      for (const kind of KINDS) for (const record of memory[kind].values()) entries.push({ playerId, ...record });
    }
    return entries;
  }

  stats(): RememberedTilesStats {
    this.flush();
    return { players: this.byPlayer.size, tiles: this.total, evictedTotal };
  }

  private put(playerId: string, tileKey: string, record: RememberedTileRecord): void {
    this.forget(playerId, tileKey); // a tile lives in one kind at a time; re-insert keeps Map order oldest-capture-first
    let memory = this.byPlayer.get(playerId);
    if (!memory) {
      memory = { structures: new Map(), resources: new Map(), territory: new Map(), claims: new Map() };
      this.byPlayer.set(playerId, memory);
    }
    const kind = kindOf(record);
    memory[kind].set(tileKey, record);
    this.total += 1;
    const cap = this.limits[`${kind}PerPlayer`];
    while (memory[kind].size > cap) this.evictOldest(memory, kind);
    while (this.total > this.limits.total) this.evictFromLargest();
  }

  private evictOldest(memory: PlayerMemory, kind: Kind): void {
    let oldest: string | undefined;
    for (const [tileKey, record] of memory[kind]) {
      oldest ??= tileKey; // everything pinned: the cap still holds
      if (isPinned(record)) continue;
      oldest = tileKey;
      break;
    }
    if (oldest === undefined) return;
    memory[kind].delete(oldest);
    this.total -= 1;
    evictedTotal += 1;
  }

  // Rare (only past the global cap): an O(players) scan for the largest memory, bare land first, structures last.
  private evictFromLargest(): void {
    let largest: PlayerMemory | undefined;
    let largestSize = 0;
    for (const memory of this.byPlayer.values()) {
      const size = memorySize(memory);
      if (size > largestSize) {
        largest = memory;
        largestSize = size;
      }
    }
    if (!largest) return;
    const from = largest;
    this.evictOldest(from, EVICTION_ORDER.find((kind) => from[kind].size > 0) ?? "structures");
  }

  private forget(playerId: string, tileKey: string): void {
    const memory = this.byPlayer.get(playerId);
    if (!memory) return;
    if (KINDS.some((kind) => memory[kind].delete(tileKey))) this.total -= 1;
    if (memorySize(memory) === 0) this.byPlayer.delete(playerId);
  }
}

/** Size gauge for checkpoint logging: players held, tiles held, and cap evictions since boot. */
export const rememberedTilesStats = (entries: readonly RememberedTilesSnapshotEntry[] | undefined): RememberedTilesStats => ({
  players: new Set((entries ?? []).map((entry) => entry.playerId)).size,
  tiles: entries?.length ?? 0,
  evictedTotal
});
