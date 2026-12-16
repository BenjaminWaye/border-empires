import type { ProspectSignature, VisibilityState } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { ensureTileYield } from "../yield-derivation/yield-derivation.js";
import { applyCommonTileFields, recordTileRevisionChange, tileRevisionRelevantChange } from "../client-tile-merge/client-tile-merge.js";
import { debugTileLog, debugTileLoggingEnabled, debugTileSnapshot, tileMatchesDebugKey } from "../client-debug/client-debug.js";
import { enqueueDiscoveryTipForNewlySeenTile } from "../client-discovery-tips/client-discovery-tips.js";
import { noteInitialMapLoaded, noteRivalTileSeen } from "../client-ai-envoy/client-ai-envoy-contact.js";
import { firstContactTipPending, unlockMusterOnEnemyContact } from "../client-muster-unlock/client-muster-unlock.js";
import { isMusterUnlocked } from "../client-muster-unlock/client-muster-unlock-storage.js";
import { clearResolvedIncomingAttack } from "../client-siege-tracking/client-siege-tracking.js";
import {
  gatewayTownIdentity,
  gatewayTownSummary,
  parseGatewayStructureJson
} from "./client-gateway-sync-town-summary.js";
import { resetFortPerimeterCoverage } from "../client-fort-perimeter/client-fort-perimeter.js";

// Logs every real ownerId/ownershipState change, gated only by the account-level debugTileLoggingEnabled flag (not a specific watched tile).
const logOwnershipChangeIfAny = (x: number, y: number, before: Tile | undefined, after: Tile | undefined, scope: string): void => {
  if (!debugTileLoggingEnabled()) return;
  if (before?.ownerId === after?.ownerId && before?.ownershipState === after?.ownershipState) return;
  debugTileLog(`${scope}:ownership-changed`, {
    x,
    y,
    before: debugTileSnapshot(before),
    after: debugTileSnapshot(after)
  });
};

type NormalizedGatewayTileUpdate = {
  detailLevel?: Tile["detailLevel"];
  terrain?: Tile["terrain"];
  resource?: Tile["resource"] | null | undefined;
  prospectSignature?: ProspectSignature | undefined;
  dockId?: string | undefined;
  town?: Tile["town"] | undefined;
  townType?: Tile["townType"] | undefined;
  townName?: Tile["townName"] | undefined;
  townPopulationTier?: Tile["townPopulationTier"] | undefined;
  townDataPartial?: boolean;
  fort?: Tile["fort"] | undefined;
  observatory?: Tile["observatory"] | undefined;
  siegeBattery?: Tile["siegeBattery"] | undefined;
  economicStructure?: Tile["economicStructure"] | undefined;
  sabotage?: Tile["sabotage"] | undefined;
  naturalWonder?: Tile["naturalWonder"] | undefined;
  watchtower?: Tile["watchtower"] | undefined;
  waystation?: Tile["waystation"] | undefined;
  muster?: Tile["muster"] | undefined;
  afc?: Tile["afc"] | undefined;
  ownerId?: Tile["ownerId"] | undefined;
  ownershipState?: Tile["ownershipState"] | undefined;
  reachOwnerId?: Tile["reachOwnerId"] | undefined;
  frontierDecayAt?: Tile["frontierDecayAt"] | undefined;
  frontierDecayKind?: Tile["frontierDecayKind"] | undefined;
  captureHoldUntil?: Tile["captureHoldUntil"] | undefined;
  warScarLevel?: Tile["warScarLevel"] | undefined;
  warScarUntil?: Tile["warScarUntil"] | undefined;
  razedWreck?: Tile["razedWreck"] | undefined;
  razedWreckUntil?: Tile["razedWreckUntil"] | undefined;
  yieldRate?: Tile["yieldRate"] | undefined;
  upkeepEntries?: Tile["upkeepEntries"] | undefined;
  history?: Tile["history"] | undefined;
  landBiome?: Tile["landBiome"] | undefined;
  regionType?: Tile["regionType"] | undefined;
};

// One parser per tile-overlay JSON field the gateway sends. Each returns the
// NormalizedGatewayTileUpdate field it fills (an empty or missing value parses
// to undefined, which is an explicit clear). The keys must match
// TILE_OVERLAY_WIRE_FIELDS in @border-empires/sim-protocol; the client does not
// import sim-protocol at build time, so client-gateway-overlay-fields.test.ts
// enforces that instead -- a new overlay fails that test until it is added here.
const GATEWAY_OVERLAY_PARSERS = {
  naturalWonderJson: (json: string | undefined): NormalizedGatewayTileUpdate => ({ naturalWonder: parseGatewayStructureJson<NonNullable<Tile["naturalWonder"]>>(json) }),
  fortJson: (json: string | undefined): NormalizedGatewayTileUpdate => ({ fort: parseGatewayStructureJson<Tile["fort"]>(json) }),
  observatoryJson: (json: string | undefined): NormalizedGatewayTileUpdate => ({ observatory: parseGatewayStructureJson<Tile["observatory"]>(json) }),
  siegeBatteryJson: (json: string | undefined): NormalizedGatewayTileUpdate => ({ siegeBattery: parseGatewayStructureJson<Tile["siegeBattery"]>(json) }),
  economicStructureJson: (json: string | undefined): NormalizedGatewayTileUpdate => ({ economicStructure: parseGatewayStructureJson<Tile["economicStructure"]>(json) }),
  sabotageJson: (json: string | undefined): NormalizedGatewayTileUpdate => ({ sabotage: parseGatewayStructureJson<Tile["sabotage"]>(json) }),
  watchtowerJson: (json: string | undefined): NormalizedGatewayTileUpdate => ({ watchtower: parseGatewayStructureJson<NonNullable<Tile["watchtower"]>>(json) }),
  waystationJson: (json: string | undefined): NormalizedGatewayTileUpdate => {
    const waystation = parseGatewayStructureJson<NonNullable<Tile["waystation"]>>(json);
    // Activated records describe the reward. Only dormant waystations occupy the map.
    return { waystation: waystation?.activated ? undefined : waystation };
  },
  musterJson: (json: string | undefined): NormalizedGatewayTileUpdate => ({ muster: parseGatewayStructureJson<Tile["muster"]>(json) }),
  afcJson: (json: string | undefined): NormalizedGatewayTileUpdate => ({ afc: parseGatewayStructureJson<Tile["afc"]>(json) })
};

export type GatewayOverlayJsonField = keyof typeof GATEWAY_OVERLAY_PARSERS;
export const GATEWAY_OVERLAY_JSON_FIELDS = Object.keys(GATEWAY_OVERLAY_PARSERS) as GatewayOverlayJsonField[];

/** True when a gateway tile update carries any overlay field (and so needs normalizeGatewayTileUpdate). */
export const hasGatewayOverlayField = (update: object): boolean => GATEWAY_OVERLAY_JSON_FIELDS.some((field) => field in update);

export type GatewayTileUpdate = {
  x: number;
  y: number;
  terrain?: Tile["terrain"];
  detailLevel?: Tile["detailLevel"];
  resource?: string | null;
  prospectSignature?: ProspectSignature;
  dockId?: string;
  ownerId?: string | null;
  ownershipState?: "FRONTIER" | "SETTLED" | "BARBARIAN" | null;
  reachOwnerId?: string | null;
  frontierDecayAt?: number | null;
  frontierDecayKind?: Tile["frontierDecayKind"] | null;
  captureHoldUntil?: number | null;
  warScarLevel?: number | null;
  warScarUntil?: number | null;
  razedWreck?: string | null;
  razedWreckUntil?: number | null;
  townJson?: string;
  townType?: "MARKET" | "FARMING";
  townName?: string;
  townPopulationTier?: "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS";
  yieldRate?: Tile["yieldRate"];
  upkeepEntries?: Tile["upkeepEntries"];
  history?: Tile["history"];
  landBiome?: Tile["landBiome"];
  regionType?: Tile["regionType"];
  visibilityState?: VisibilityState;
  ownershipClearOnly?: boolean; combatJson?: string;
} & { [F in GatewayOverlayJsonField]?: string };

export type GatewayTileSyncDeps = {
  state: Pick<ClientState, "tiles" | "tilesRevision" | "tilesRevisionChangedKeys" | "tilesRevisionOverflowed" | "incomingAttacksByTile" | "discoveredTiles"> & {
    me?: string | undefined;
    allies?: readonly string[];
    mods?: Partial<ClientState["mods"]>;
    upkeepLastTick: { foodCoverage?: number };
    discoveryTipQueue?: ClientState["discoveryTipQueue"];
    authEmail?: ClientState["authEmail"];
    bridgeDebugSeasonId?: ClientState["bridgeDebugSeasonId"];
  };
  keyFor: (x: number, y: number) => string;
  mergeIncomingTileDetail: (existing: Tile | undefined, incoming: Tile) => Tile;
  mergeServerTileWithOptimisticState: (tile: Tile) => Tile;
  clearRenderCaches?: () => void;
  buildMiniMapBase?: () => void;
};

export const normalizeGatewayTileUpdate = (
  update: GatewayTileUpdate,
  args: {
    existing: Tile | undefined;
    tiles: ReadonlyMap<string, Tile>;
    keyFor: (x: number, y: number) => string;
    foodCoverage: number | undefined;
  }
): NormalizedGatewayTileUpdate => {
  const normalized: NormalizedGatewayTileUpdate = {};
  if (update.detailLevel) normalized.detailLevel = update.detailLevel;
  if (update.terrain) normalized.terrain = update.terrain;
  if ("resource" in update) normalized.resource = update.resource;
  if ("prospectSignature" in update) normalized.prospectSignature = update.prospectSignature;
  if ("dockId" in update) normalized.dockId = update.dockId;
  if ("townJson" in update || "townType" in update || "townName" in update || "townPopulationTier" in update) {
    const summary = gatewayTownSummary(update, args.existing);
    normalized.town = summary.town;
    normalized.townDataPartial = summary.partial;
    const townIdentity = gatewayTownIdentity(update, args.existing, normalized.town);
    if (townIdentity) Object.assign(normalized, townIdentity);
  }
  for (const field of GATEWAY_OVERLAY_JSON_FIELDS) {
    if (field in update) Object.assign(normalized, GATEWAY_OVERLAY_PARSERS[field](update[field]));
  }
  if ("ownerId" in update) normalized.ownerId = typeof update.ownerId === "string" ? update.ownerId : undefined;
  if ("reachOwnerId" in update) normalized.reachOwnerId = typeof update.reachOwnerId === "string" ? update.reachOwnerId : undefined;
  if ("ownershipState" in update) {
    normalized.ownershipState =
      update.ownershipState === "FRONTIER" || update.ownershipState === "SETTLED" || update.ownershipState === "BARBARIAN"
        ? update.ownershipState
        : undefined;
  }
  if ("frontierDecayAt" in update) {
    normalized.frontierDecayAt = typeof update.frontierDecayAt === "number" && update.frontierDecayAt > 0
      ? update.frontierDecayAt
      : undefined;
  }
  if ("frontierDecayKind" in update) {
    normalized.frontierDecayKind =
      update.frontierDecayKind === "ENCIRCLEMENT" || update.frontierDecayKind === "OUT_OF_REACH"
        ? update.frontierDecayKind
        : undefined;
  }
  if ("captureHoldUntil" in update) {
    normalized.captureHoldUntil = typeof update.captureHoldUntil === "number" && update.captureHoldUntil > 0 ? update.captureHoldUntil : undefined;
  }
  if ("warScarLevel" in update) normalized.warScarLevel = typeof update.warScarLevel === "number" && update.warScarLevel > 0 ? update.warScarLevel : undefined;
  if ("warScarUntil" in update) normalized.warScarUntil = typeof update.warScarUntil === "number" && update.warScarUntil > 0 ? update.warScarUntil : undefined;
  if ("razedWreck" in update) normalized.razedWreck = typeof update.razedWreck === "string" && update.razedWreck ? update.razedWreck : undefined;
  if ("razedWreckUntil" in update) normalized.razedWreckUntil = typeof update.razedWreckUntil === "number" && update.razedWreckUntil > 0 ? update.razedWreckUntil : undefined;
  if ("yieldRate" in update) normalized.yieldRate = update.yieldRate;
  if ("upkeepEntries" in update) normalized.upkeepEntries = update.upkeepEntries;
  if ("history" in update) normalized.history = update.history;
  if ("landBiome" in update) normalized.landBiome = update.landBiome;
  if ("regionType" in update) normalized.regionType = update.regionType;
  return normalized;
};

export const refreshAllGatewayDerivedTownSummaries = (
  _deps: Pick<GatewayTileSyncDeps, "state" | "keyFor">
): void => {};

export const refreshGatewayDerivedTownSummariesAroundTile = (
  _deps: Pick<GatewayTileSyncDeps, "state" | "keyFor">,
  _x: number,
  _y: number
): void => {};

export const applyGatewayTileUpdate = (deps: GatewayTileSyncDeps, update: GatewayTileUpdate, skipRevision = false): boolean => {
  const tileKey = deps.keyFor(update.x, update.y);
  const existing = deps.state.tiles.get(tileKey);
  clearResolvedIncomingAttack(deps.state, tileKey, update, existing);

  // Broadcast-only ghost-ownership cleanup: sent to every player regardless of visibility (see tile-delta-visibility-filter.ts). Must update stale ownership on a tile we already know about, but must NEVER discover or unfog a tile.
  if (update.ownershipClearOnly === true) {
    // Nothing to correct if never seen or already unowned — skip the revision bump so a flood of distant barbarian clears can't churn re-renders.
    if (!existing || (existing.ownerId === undefined && existing.ownershipState === undefined)) {
      if (tileMatchesDebugKey(update.x, update.y, 1)) {
        debugTileLog("ownership-clear-only-skip", {
          x: update.x,
          y: update.y,
          reason: !existing ? "tile-not-known" : "already-unowned",
          existing: debugTileSnapshot(existing)
        });
      }
      return false;
    }
    const cleared: Tile = { ...existing };
    delete cleared.ownerId;
    delete cleared.ownershipState;
    if (tileMatchesDebugKey(update.x, update.y, 1)) {
      debugTileLog("ownership-clear-only-applied", {
        x: update.x,
        y: update.y,
        before: debugTileSnapshot(existing),
        after: debugTileSnapshot(cleared)
      });
    }
    logOwnershipChangeIfAny(update.x, update.y, existing, cleared, "ownership-clear-only");
    deps.state.tiles.set(tileKey, cleared);
    if (!skipRevision) { deps.state.tilesRevision += 1; recordTileRevisionChange(deps.state, update.x, update.y); }
    return false;
  }

  deps.state.discoveredTiles.add(tileKey);
  const previousTerrain = existing?.terrain;
  const previousLandBiome = existing?.landBiome;
  const previousRegionType = existing?.regionType;
  const merged: Tile = existing
    ? { ...existing, x: update.x, y: update.y }
    : {
        x: update.x,
        y: update.y,
        terrain: update.terrain ?? "LAND",
        detailLevel: "summary",
        fogged: false
      };
  merged.fogged = update.visibilityState === "FOG"; // freezes at this delta's post-mutation fields (e.g. a witnessed ownership flip); VISIBLE/omitted clears fogged

  const normalizedGateway = normalizeGatewayTileUpdate(update, {
    existing,
    tiles: deps.state.tiles,
    keyFor: deps.keyFor,
    foodCoverage: deps.state.upkeepLastTick.foodCoverage
  });

  if (normalizedGateway.terrain) merged.terrain = normalizedGateway.terrain;
  if (normalizedGateway.detailLevel) merged.detailLevel = normalizedGateway.detailLevel;
  const terrainChanged = previousTerrain !== merged.terrain;
  if (merged.terrain !== "LAND") {
    delete merged.landBiome;
    delete merged.regionType;
  } else if (terrainChanged) {
    if (!("landBiome" in normalizedGateway)) delete merged.landBiome;
    if (!("regionType" in normalizedGateway)) delete merged.regionType;
  }
  // Resource/dock clears stay inline: unlike TILE_DELTA, this path clears
  // explicit falsy values.
  if ("resource" in normalizedGateway) {
    if (normalizedGateway.resource) merged.resource = normalizedGateway.resource;
    else delete merged.resource;
  }
  if ("prospectSignature" in normalizedGateway) {
    if (normalizedGateway.prospectSignature) (merged as Tile & { prospectSignature?: ProspectSignature }).prospectSignature = normalizedGateway.prospectSignature;
    else delete (merged as Tile & { prospectSignature?: ProspectSignature }).prospectSignature;
  }
  if ("dockId" in normalizedGateway) {
    if (normalizedGateway.dockId) merged.dockId = normalizedGateway.dockId;
    else delete merged.dockId;
  }
  // Confirmed-identical fields (ownerId/ownershipState/frontierDecayAt/
  // frontierDecayKind/town/fort/observatory/economicStructure/
  // siegeBattery/sabotage/muster/yieldRate/upkeepEntries/
  // history) merged via the shared helper -- see client-tile-merge.ts.
  applyCommonTileFields(existing, merged, normalizedGateway, { me: deps.state.me });

  // townType/townName/townPopulationTier derivation is gateway-only and
  // depends on merged.town, which the call above just populated.
  if ("townType" in normalizedGateway) {
    if (normalizedGateway.townType) merged.townType = normalizedGateway.townType;
    else delete merged.townType;
  }
  if ("townName" in normalizedGateway) {
    if (normalizedGateway.townName) merged.townName = normalizedGateway.townName;
    else delete merged.townName;
  }
  if ("townPopulationTier" in normalizedGateway) {
    if (normalizedGateway.townPopulationTier) merged.townPopulationTier = normalizedGateway.townPopulationTier;
    else delete merged.townPopulationTier;
  }
  if (merged.town) {
    merged.townType = merged.town.type;
    if (merged.town.name) merged.townName = merged.town.name;
    merged.townPopulationTier = merged.town.populationTier;
  }
  if ("townDataPartial" in normalizedGateway) {
    if (normalizedGateway.townDataPartial) merged.townDataPartial = true;
    else delete merged.townDataPartial;
  }
  if ("landBiome" in normalizedGateway) {
    if (normalizedGateway.landBiome) merged.landBiome = normalizedGateway.landBiome;
    else delete merged.landBiome;
  }
  if ("regionType" in normalizedGateway) {
    if (normalizedGateway.regionType) merged.regionType = normalizedGateway.regionType;
    else delete merged.regionType;
  }

  const detailMerged = deps.mergeIncomingTileDetail(existing, merged);
  // The detail-preserving merge spreads existing fields back into summary
  // tiles. Reapply an explicit resource clear so depleted salvage stays gone.
  if ("resource" in normalizedGateway && !normalizedGateway.resource) delete detailMerged.resource;
  const resolved = deps.mergeServerTileWithOptimisticState(detailMerged);
  if (tileMatchesDebugKey(update.x, update.y, 1)) {
    debugTileLog("apply-gateway-tile-update", {
      x: update.x,
      y: update.y,
      wireOwnerId: update.ownerId,
      wireOwnershipState: update.ownershipState,
      existing: debugTileSnapshot(existing),
      merged: debugTileSnapshot(merged),
      detailMerged: debugTileSnapshot(detailMerged),
      resolved: debugTileSnapshot(resolved)
    });
  }
  logOwnershipChangeIfAny(update.x, update.y, existing, resolved, "apply-gateway-tile-update");
  // Structure/resource/dock/town-income change without a fresh server rate clears the stale value (radius-yield-delivery plan Phase 4).
  const staleYieldInputsChanged =
    ("economicStructure" in normalizedGateway && JSON.stringify(normalizedGateway.economicStructure) !== JSON.stringify(existing?.economicStructure)) ||
    ("resource" in normalizedGateway && normalizedGateway.resource !== existing?.resource) ||
    ("dockId" in normalizedGateway && normalizedGateway.dockId !== existing?.dockId) ||
    ("town" in normalizedGateway && normalizedGateway.town?.goldPerMinute !== existing?.town?.goldPerMinute);
  if (staleYieldInputsChanged && !("yieldRate" in normalizedGateway)) delete resolved.yieldRate;
  const ownIncomeMultiplier =
    resolved.ownerId && deps.state.me && resolved.ownerId === deps.state.me
      ? deps.state.mods?.income ?? 1.0
      : 1.0;
  const revisionRelevant = tileRevisionRelevantChange(existing, resolved);
  ensureTileYield(resolved as Parameters<typeof ensureTileYield>[0], ownIncomeMultiplier);
  deps.state.tiles.set(tileKey, resolved);
  // Computed against the PRE-ensureTileYield snapshot: that call unconditionally
  // recomputes yieldRate on every single tile update as part of
  // the ordinary economy tick, which would otherwise make almost every gateway
  // delta look "changed" and defeat the whole point of this check.
  if (!skipRevision && revisionRelevant) { deps.state.tilesRevision += 1; recordTileRevisionChange(deps.state, update.x, update.y); }
  refreshGatewayDerivedTownSummariesAroundTile(deps, update.x, update.y);
  return previousTerrain !== resolved.terrain || previousLandBiome !== resolved.landBiome || previousRegionType !== resolved.regionType;
};

// Every key a redacted lock-target stub can carry (runtime-visible-state.ts
// visibleTileProjection returns {x, y, terrain}; the live filter adds ownership).
const RECONNECT_STUB_KEYS = new Set(["x", "y", "terrain", "visibilityState", "ownerId", "ownershipState"]);

/**
 * A reconnect INIT keeps the cached tiles and merges the snapshot over them.
 * The login projection sends every overlay a tile has and omits the rest, so
 * merged as-is an omitted overlay read as "unchanged" and a structure razed
 * while the socket was down (a captured Relay Beacon) stayed drawn. Each
 * omitted overlay becomes an explicit clear, as does the town when the tile
 * carries no town identity at all, and the reach owner when none is sent. Only where the snapshot is authoritative:
 * the viewer's own and allied tiles are never redacted, but another player's
 * tile that is only a lock target arrives as a stub, indistinguishable from a
 * bare tile, so a tile with nothing beyond the stub keys keeps its cache. Tile
 * fields the projection never sends (capture hold, war scar, wreck) are left
 * alone, and the ended-season overview (no structures at all) matches what a
 * fresh load of that overview shows.
 */
export const withReconnectSnapshotClears = (tile: GatewayTileUpdate, viewerSideIds: ReadonlySet<string>): GatewayTileUpdate => {
  if (tile.ownershipClearOnly === true) return tile;
  const viewerSide = typeof tile.ownerId === "string" && viewerSideIds.has(tile.ownerId);
  if (!viewerSide && Object.keys(tile).every((key) => RECONNECT_STUB_KEYS.has(key))) return tile;
  const cleared: GatewayTileUpdate = { ...tile };
  for (const field of GATEWAY_OVERLAY_JSON_FIELDS) if (!(field in tile)) cleared[field] = "";
  const hasTownIdentity = "townJson" in tile || "townType" in tile || "townName" in tile || "townPopulationTier" in tile;
  if (!hasTownIdentity) cleared.townJson = "";
  // Every INIT tile source (login projection, sparse/reveal deltas feeding the
  // snapshot caches) carries reachOwnerId whenever reach covers the tile, so
  // its absence on a non-stub tile means no reach (e.g. boot restore dropped
  // a rival's dead reach without a live delta). See game-mechanics.md.
  if (!("reachOwnerId" in tile)) cleared.reachOwnerId = null;
  return cleared;
};

export const applyGatewayInitialState = (
  deps: GatewayTileSyncDeps,
  initialState?: { tiles?: GatewayTileUpdate[] },
  options?: { preserveExistingDiscoveredTiles?: boolean }
): number => {
  const tiles = initialState?.tiles;
  // Missing tiles field is a no-op. An EMPTY tiles array is a valid replacement intent (TILE_SNAPSHOT_REPLACE can hand back a small/empty fog-on snapshot) and must still clear state.tiles.
  if (!Array.isArray(tiles)) return 0;
  const preserveExistingDiscoveredTiles = options?.preserveExistingDiscoveredTiles === true;
  if (preserveExistingDiscoveredTiles) {
    for (const [tileKey, tile] of deps.state.tiles) {
      deps.state.tiles.set(tileKey, {
        ...tile,
        fogged: true
      });
    }
    deps.state.incomingAttacksByTile.clear();
  } else {
    deps.state.tiles.clear();
    deps.state.incomingAttacksByTile.clear();
    deps.state.discoveredTiles.clear();
  }
  deps.state.tilesRevision += 1; // single bump for the whole batch
  resetFortPerimeterCoverage(); // a replaced snapshot is not forts falling
  // A full snapshot replace touches everything -- no point enumerating tile
  // keys individually, just tell the 3D renderer's window-relevance check to
  // treat this as window-relevant unconditionally (see recordTileRevisionChange).
  deps.state.tilesRevisionChangedKeys.clear();
  deps.state.tilesRevisionOverflowed = true;
  let invalidatedTerrainCache = false;
  // Re-derive the muster unlock from the bootstrap snapshot too: a fresh
  // device has no localStorage flag, and without this an already-visible
  // rival tile in the initial load would leave mustering hidden until some
  // later delta happened to touch an enemy tile. This also enqueues the
  // ENEMY_EMPIRE discovery tip on that first-ever contact, same as the live
  // delta path. `musterUnlockPending` stops the per-tile localStorage check
  // once unlocked instead of re-reading storage for every remaining tile.
  const viewerSideIds = preserveExistingDiscoveredTiles ? new Set([deps.state.me, ...(deps.state.allies ?? [])].filter((id): id is string => Boolean(id))) : undefined;
  // First Contact waits for a House's land even once Insurgents unlocked mustering (client-muster-unlock.ts).
  let firstContactPending = firstContactTipPending(deps.state.authEmail, deps.state.discoveryTipQueue);
  let musterUnlockPending = !isMusterUnlocked(deps.state.authEmail, deps.state.bridgeDebugSeasonId);
  for (const tile of tiles) {
    const snapshotTile = viewerSideIds ? withReconnectSnapshotClears(tile, viewerSideIds) : tile;
    invalidatedTerrainCache = applyGatewayTileUpdate(deps, snapshotTile, true) || invalidatedTerrainCache;
    if (musterUnlockPending || firstContactPending) {
      const seenTile = deps.state.tiles.get(deps.keyFor(tile.x, tile.y));
      if (unlockMusterOnEnemyContact(seenTile, deps.state.me, deps.state.authEmail, deps.state.discoveryTipQueue, deps.state.bridgeDebugSeasonId)) firstContactPending = false;
      musterUnlockPending = !isMusterUnlocked(deps.state.authEmail, deps.state.bridgeDebugSeasonId);
    }
    noteRivalTileSeen(deps.state.tiles.get(deps.keyFor(tile.x, tile.y)), deps.state.me, deps.state.allies, { initial: true });
  }
  noteInitialMapLoaded(); // the first full load's Houses are met already: no first-contact cards for them (client-ai-envoy-contact.ts)
  if (invalidatedTerrainCache) {
    deps.clearRenderCaches?.();
    deps.buildMiniMapBase?.();
  }
  return tiles.length;
};

export const applyGatewayTileDeltaBatch = (
  deps: GatewayTileSyncDeps,
  updates?: GatewayTileUpdate[]
): void => {
  if (!Array.isArray(updates) || updates.length === 0) return;
  let invalidatedTerrainCache = false;
  for (const update of updates) {
    // "Newly seen" gates first-discovery tips (first town/resource of a kind) to live deltas only, to avoid spamming them all at once on load — the initial bootstrap has its own muster-unlock pass above, which can still enqueue the one-off ENEMY_EMPIRE tip on first contact.
    const tileKey = deps.keyFor(update.x, update.y);
    const wasKnown = deps.state.tiles.has(tileKey); const priorOwnerId = deps.state.tiles.get(tileKey)?.ownerId; // priorOwnerId: read before the merge, so an ownership FLIP (not just a first sighting) can also unlock mustering
    invalidatedTerrainCache = applyGatewayTileUpdate(deps, update) || invalidatedTerrainCache; const seenTile = deps.state.tiles.get(tileKey);
    if (!wasKnown && deps.state.discoveryTipQueue) enqueueDiscoveryTipForNewlySeenTile(deps.state.discoveryTipQueue, seenTile, deps.state.authEmail); if (seenTile?.ownerId !== priorOwnerId) unlockMusterOnEnemyContact(seenTile, deps.state.me, deps.state.authEmail, deps.state.discoveryTipQueue, deps.state.bridgeDebugSeasonId);
    // First sighting of a rival House's land may bring its envoy (client-ai-envoy-contact.ts).
    if (seenTile?.ownerId !== priorOwnerId) noteRivalTileSeen(seenTile, deps.state.me, deps.state.allies);
  }
  if (invalidatedTerrainCache) {
    deps.clearRenderCaches?.();
    deps.buildMiniMapBase?.();
  }
};
