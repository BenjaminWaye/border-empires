import { TILE_OVERLAY_WIRE_FIELDS } from "@border-empires/sim-protocol";
import type { DomainTileState } from "@border-empires/game-domain";
import { supportRingCandidates, MAX_SUPPORT_RING_RADIUS } from "@border-empires/shared";
import type { SimulationTileWireDelta } from "../runtime-types.js";
import { assignedTownKeyForSupportTile } from "../town-support-lookup.js";
import { economicStructureForViewer } from "../refineries/refinery-wire-projection.js";
import {
  filterTileDeltasForPlayer, type TileDeltaVisibilityFilterDeps, type TileDeltaVisibilityFilterOptions, type VisibilityCoverageReader
} from "../tile-delta-visibility-filter.js";

export type DistrictDeltaInput = Pick<SimulationTileWireDelta, "x" | "y"> & {
  [K in Exclude<keyof SimulationTileWireDelta, "x" | "y">]?: SimulationTileWireDelta[K] | undefined;
};

// Scalar fields whose own-property presence with an undefined value is an explicit clear. Dropping the key turns
// the clear into "unchanged" for whoever merges the delta: the simulation's cached login snapshot
// (subscription-snapshot-cache.ts) then served a rival's vanished reach on every reload, and the fields that are
// `optional` in simulation.proto never cleared on the client either. `resource` is left out because
// tile-delta-visibility-filter.ts also blanks it to hide it; a real clear is sent as "" (withResourceCleared).
const CLEARABLE_SCALAR_FIELDS = [
  "ownerId", "ownershipState", "reachOwnerId", "frontierDecayAt", "frontierDecayKind", "breachShockUntil",
  "captureHoldUntil", "warScarLevel", "warScarUntil", "razedWreckUntil", "razedWreck", "campId"
] as const satisfies readonly (keyof SimulationTileWireDelta)[];

const normalizeDelta = (input: DistrictDeltaInput): SimulationTileWireDelta => {
  const out: SimulationTileWireDelta = { x: input.x, y: input.y };
  const copy = <K extends keyof SimulationTileWireDelta>(key: K): void => {
    const value = input[key];
    if (value !== undefined) out[key] = value as Exclude<SimulationTileWireDelta[K], undefined>;
  };
  for (const key of Object.keys(input) as Array<keyof SimulationTileWireDelta>) copy(key);
  // Preserve the own-property presence of explicit clears on the sparse wire.
  for (const { camel } of TILE_OVERLAY_WIRE_FIELDS) if (camel in input) out[camel] = input[camel];
  for (const field of CLEARABLE_SCALAR_FIELDS) if (field in input && input[field] === undefined) out[field] = undefined;
  return out;
};

type OverlayFields = Pick<SimulationTileWireDelta, "economicStructureJson" | "observatoryJson">;

// Derived only at the per-viewer wire boundary. Never mutate/persist a domain
// structure or cache these fields across viewers. Existing JSON overlay fields
// carry the additive metadata through both protocols without a schema break.
// A refinery also gets its derived field status (refinery-wire-projection.ts);
// without a viewer id it gets the non-owner view.
export const districtOverlayProjection = (
  tiles: ReadonlyMap<string, DomainTileState>, tile: DomainTileState,
  canSee: (key: string) => boolean, viewerId?: string
): OverlayFields => {
  if (!tile.economicStructure && !tile.observatory) return {};
  const key = tile.ownerId && tile.ownershipState === "SETTLED"
    ? assignedTownKeyForSupportTile(tiles, tile.ownerId, tile.x, tile.y) : undefined;
  const anchor = key ? tiles.get(key) : undefined;
  const supportAnchor = key && !canSee(key) ? undefined : anchor ? { x: anchor.x, y: anchor.y } : null;
  return {
    ...(tile.economicStructure ? { economicStructureJson: JSON.stringify({ ...economicStructureForViewer(tiles, tile, viewerId), supportAnchor }) } : {}),
    ...(tile.observatory ? { observatoryJson: JSON.stringify({ ...tile.observatory, supportAnchor }) } : {})
  };
};

type FilterCallbacks = Pick<TileDeltaVisibilityFilterDeps, "summaryForPlayer" | "hasFullVision" | "onVisibilityAudit">;
export type DistrictProjectionState = Pick<TileDeltaVisibilityFilterDeps, "players" | "locksByTile" | "docks" | "dockLinksByDockTileKey"> & {
  readonly tiles: ReadonlyMap<string, DomainTileState>;
  readonly visibilityCoverage: VisibilityCoverageReader;
};

export const filterDistrictDeltasForRuntime = (
  state: DistrictProjectionState, deltas: readonly DistrictDeltaInput[], playerId: string,
  options: TileDeltaVisibilityFilterOptions | undefined, callbacks: FilterCallbacks
): SimulationTileWireDelta[] => {
  const deps: TileDeltaVisibilityFilterDeps = { ...state, ...callbacks };
  const visible = filterTileDeltasForPlayer(deps, deltas, playerId, options).map(normalizeDelta);
  if (!visible.length) return visible;
  const full = callbacks.hasFullVision?.(playerId) ?? false;
  const canSee = (key: string): boolean => full || state.visibilityCoverage.isVisible(playerId, key);
  const included = new Set(visible.map(tile => `${tile.x},${tile.y}`));
  const refreshed = new Set<string>();
  const result: SimulationTileWireDelta[] = [];
  for (const delta of visible) {
    const key = `${delta.x},${delta.y}`;
    const tile = state.tiles.get(key);
    // A forced combat result or ownership clear can be delivered outside live
    // vision. Do not use it to reveal other overlays or a hidden town anchor.
    if (!tile || delta.ownershipClearOnly || !canSee(key)) { result.push(delta); continue; }
    result.push({ ...delta, ...districtOverlayProjection(state.tiles, tile, canSee, playerId) });
    // A town capture/tier change/reveal changes neighbouring assignments even
    // though those buildings themselves did not mutate. Refresh bounded local
    // overlays, without copying combat/event payloads to those neighbours.
    if (!tile.town && !("townJson" in delta)) continue;
    for (const { tile: neighbor } of supportRingCandidates(state.tiles, tile.x, tile.y, MAX_SUPPORT_RING_RADIUS)) {
      const neighborKey = `${neighbor.x},${neighbor.y}`;
      if (included.has(neighborKey) || refreshed.has(neighborKey) || !canSee(neighborKey)) continue;
      if (!neighbor.economicStructure && !neighbor.observatory) continue;
      refreshed.add(neighborKey);
      result.push({ x: neighbor.x, y: neighbor.y, terrain: neighbor.terrain,
        ownerId: neighbor.ownerId, ownershipState: neighbor.ownershipState, visibilityState: "VISIBLE",
        ...districtOverlayProjection(state.tiles, neighbor, canSee, playerId) });
    }
  }
  return result;
};
