import { parsePlannerObservatory, parsePlannerMuster, parsePlannerSabotage } from "./ai-tactical-tile.js";
/**
 * Shared tile-delta merge helpers used by the AI planner worker and the AI
 * and system command producer workers. Single canonical implementation to
 * avoid duplicating the merge/convert logic (previously this and
 * planner-apply-tile-delta.ts independently reimplemented the same merge,
 * with the latter being the only one that applied town/fort/observatory/
 * siegeBattery/economicStructure deltas — the former silently dropped those
 * fields for its callers).
 */

import { parseProtection, parseTownSupport, parseOwnedStructure, parseEconomicStructure, parseFortVariant, parseSiegeVariant } from "./planner-tile-delta-parse.js";
import type { SimulationTileDelta } from "./planner-tile-delta-parse.js";
import type { PlannerTileView } from "./planner-world-view.js";

export type { SimulationTileDelta };

export const mergePlannerTileDelta = (
  existing: PlannerTileView | undefined,
  tileDelta: SimulationTileDelta
): PlannerTileView | undefined => {
  const terrain = tileDelta.terrain ?? existing?.terrain;
  if (!terrain) return undefined;
  const next: PlannerTileView = existing ? { ...existing } : { x: tileDelta.x, y: tileDelta.y, terrain };
  if (tileDelta.terrain) next.terrain = tileDelta.terrain;
  if ("resource" in tileDelta) {
    if (tileDelta.resource) next.resource = tileDelta.resource as PlannerTileView["resource"];
    else delete next.resource;
  }
  if ("dockId" in tileDelta) {
    if (tileDelta.dockId) next.dockId = tileDelta.dockId;
    else delete next.dockId;
  }
  if ("naturalWonderJson" in tileDelta) {
    if (tileDelta.naturalWonderJson) next.naturalWonder = true;
    else delete next.naturalWonder;
  }
  if ("ownerId" in tileDelta) {
    if (tileDelta.ownerId) next.ownerId = tileDelta.ownerId;
    else delete next.ownerId;
  }
  if ("ownershipState" in tileDelta) {
    if (tileDelta.ownershipState) next.ownershipState = tileDelta.ownershipState as PlannerTileView["ownershipState"];
    else delete next.ownershipState;
  }
  if ("captureHoldUntil" in tileDelta) {
    if (typeof tileDelta.captureHoldUntil === "number") next.captureHoldUntil = tileDelta.captureHoldUntil;
    else delete next.captureHoldUntil;
  }
  if ("townJson" in tileDelta) {
    const town = parseTownSupport(tileDelta.townJson);
    if (town) next.town = town;
    else delete next.town;
  }
  if ("afcJson" in tileDelta) {
    const afc = parseOwnedStructure(tileDelta.afcJson);
    if (afc?.ownerId) next.afc = { ownerId: afc.ownerId, ...(afc.status ? { status: afc.status } : {}), ...parseProtection(tileDelta.afcJson) };
    else delete next.afc;
  }
  if ("fortJson" in tileDelta) {
    const fort = parseOwnedStructure(tileDelta.fortJson);
    if (fort) next.fort = { ...fort, ...parseFortVariant(tileDelta.fortJson) };
    else delete next.fort;
  }
  if ("observatoryJson" in tileDelta) {
    const observatory = parsePlannerObservatory(tileDelta.observatoryJson);
    if (observatory) next.observatory = observatory;
    else delete next.observatory;
  }
  if ("sabotageJson" in tileDelta) {
    const sabotage = parsePlannerSabotage(tileDelta.sabotageJson);
    if (sabotage) next.sabotage = sabotage;
    else delete next.sabotage;
  }
  if ("musterJson" in tileDelta) {
    const muster = parsePlannerMuster(tileDelta.musterJson);
    if (muster) next.muster = muster;
    else delete next.muster;
  }
  if ("siegeBatteryJson" in tileDelta) {
    const siegeBattery = parseOwnedStructure(tileDelta.siegeBatteryJson);
    if (siegeBattery) next.siegeBattery = { ...siegeBattery, ...parseSiegeVariant(tileDelta.siegeBatteryJson) };
    else delete next.siegeBattery;
  }
  if ("economicStructureJson" in tileDelta) {
    const economicStructure = parseEconomicStructure(tileDelta.economicStructureJson);
    if (economicStructure) next.economicStructure = economicStructure;
    else delete next.economicStructure;
  }
  return next;
};

/**
 * Applies a tile delta directly to an in-memory tile map (get-merge-set),
 * for callers that own their tile map outright rather than needing the
 * immutable merge result inline (see mergePlannerTileDelta for that case).
 */
export const applyTileDelta = (tilesByKey: Map<string, PlannerTileView>, delta: SimulationTileDelta): void => {
  const key = `${delta.x},${delta.y}`;
  const existing = tilesByKey.get(key);
  const nextTile = mergePlannerTileDelta(existing, delta);
  if (!nextTile) return;
  if (!existing) {
    tilesByKey.set(key, nextTile);
    return;
  }
  // The worker's resolved-player arrays hold these objects until the next
  // collection-version sync. Keep their references current between syncs,
  // without invalidating/rebuilding every player's territory arrays.
  for (const field of Object.keys(existing) as (keyof PlannerTileView)[]) {
    if (!(field in nextTile)) delete existing[field];
  }
  Object.assign(existing, nextTile);
};

/**
 * Converts a PlannerTileView back to the SimulationTileDelta wire format so
 * backfilled tiles can be sent to the worker via the existing "tile_deltas"
 * message path.
 */
export const toPlannerTileDelta = (tile: PlannerTileView): SimulationTileDelta => ({
  x: tile.x,
  y: tile.y,
  terrain: tile.terrain,
  ...(tile.resource !== undefined ? { resource: tile.resource } : {}),
  ...(tile.dockId !== undefined ? { dockId: tile.dockId } : {}),
  ...(tile.naturalWonder !== undefined ? { naturalWonderJson: tile.naturalWonder ? "1" : undefined } : {}),
  ...(tile.ownerId !== undefined ? { ownerId: tile.ownerId } : {}),
  ...(tile.ownershipState !== undefined ? { ownershipState: tile.ownershipState } : {}),
  ...(tile.captureHoldUntil !== undefined ? { captureHoldUntil: tile.captureHoldUntil } : {}),
  ...(tile.town !== undefined ? { townJson: JSON.stringify(tile.town) } : {}),
  ...(tile.afc !== undefined ? { afcJson: JSON.stringify(tile.afc) } : {}),
  ...(tile.fort !== undefined ? { fortJson: JSON.stringify(tile.fort) } : {}),
  ...(tile.sabotage !== undefined ? { sabotageJson: JSON.stringify(tile.sabotage) } : {}),
  ...(tile.muster !== undefined ? { musterJson: JSON.stringify(tile.muster) } : {}),
  ...(tile.observatory !== undefined ? { observatoryJson: JSON.stringify(tile.observatory) } : {}),
  ...(tile.siegeBattery !== undefined ? { siegeBatteryJson: JSON.stringify(tile.siegeBattery) } : {}),
  ...(tile.economicStructure !== undefined ? { economicStructureJson: JSON.stringify(tile.economicStructure) } : {})
});
