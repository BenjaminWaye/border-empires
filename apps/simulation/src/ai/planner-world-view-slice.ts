import type { DomainTileState } from "@border-empires/game-domain";
import { WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";

import { buildDockLinksByDockTileKey, type DockRouteDefinition } from "../dock-network/dock-network.js";
import { forEachFrontierNeighbor } from "../frontier-topology.js";
import type { PlannerTileView } from "./planner-world-view.js";

export const DEFAULT_PLANNER_TILE_RADIUS = 2;

type PlannerSummarySlice = {
  territoryTileKeys: ReadonlySet<string>;
};

type PlannerTileSliceOptions = {
  playerIds: readonly string[];
  tiles: ReadonlyMap<string, DomainTileState>;
  docks: readonly DockRouteDefinition[];
  summaryForPlayer: (playerId: string) => PlannerSummarySlice;
  radius?: number;
};

const parseTileKey = (tileKey: string): { x: number; y: number } | undefined => {
  const [rawX, rawY] = tileKey.split(",");
  const x = Number(rawX);
  const y = Number(rawY);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  return { x, y };
};

export const toPlannerTileView = (tile: DomainTileState): PlannerTileView => ({
  x: tile.x,
  y: tile.y,
  terrain: tile.terrain,
  ...(tile.resource ? { resource: tile.resource } : {}),
  ...(tile.dockId ? { dockId: tile.dockId } : {}),
  ...(tile.naturalWonder ? { naturalWonder: true } : {}),
  ...(tile.ownerId ? { ownerId: tile.ownerId } : {}),
  ...(tile.ownershipState ? { ownershipState: tile.ownershipState } : {}),
  ...(tile.afc ? { afc: { ownerId: tile.afc.ownerId, ...(tile.afc.newcomerProtection ? { newcomerProtection: tile.afc.newcomerProtection } : {}) } } : {}),
  ...(typeof tile.captureHoldUntil === "number" ? { captureHoldUntil: tile.captureHoldUntil } : {}),
  ...(tile.town
    ? {
        town: {
          ...(typeof tile.town.population === "number" ? { population: tile.town.population } : {}),
          ...(typeof tile.town.supportMax === "number" ? { supportMax: tile.town.supportMax } : {}),
          ...(typeof tile.town.supportCurrent === "number" ? { supportCurrent: tile.town.supportCurrent } : {}),
          ...(tile.town.type ? { type: tile.town.type } : {}),
          ...(tile.town.name ? { name: tile.town.name } : {}),
          ...(tile.town.newcomerProtection ? { newcomerProtection: tile.town.newcomerProtection } : {}),
          ...(tile.town.populationTier ? { populationTier: tile.town.populationTier } : {})
        }
      }
    : {}),
  ...(tile.fort ? { fort: { ownerId: tile.fort.ownerId, status: tile.fort.status, ...(tile.fort.variant ? { variant: tile.fort.variant } : {}), ...(tile.fort.upgradingFrom ? { upgradingFrom: tile.fort.upgradingFrom } : {}) } } : {}),
  ...(tile.observatory ? { observatory: { ownerId: tile.observatory.ownerId, status: tile.observatory.status,
    ...(tile.observatory.cooldownUntil !== undefined ? { cooldownUntil: tile.observatory.cooldownUntil } : {}),
    ...(tile.observatory.siphon ? { siphon: { targetX: tile.observatory.siphon.targetX, targetY: tile.observatory.siphon.targetY } } : {}) } } : {}),
  ...(tile.muster ? { muster: { ownerId: tile.muster.ownerId, amount: tile.muster.amount, mode: tile.muster.mode } } : {}),
  ...(tile.sabotage ? { sabotage: { ownerId: tile.sabotage.ownerId, endsAt: tile.sabotage.endsAt } } : {}),
  ...(tile.siegeBattery ? { siegeBattery: { ownerId: tile.siegeBattery.ownerId, status: tile.siegeBattery.status, ...(tile.siegeBattery.variant ? { variant: tile.siegeBattery.variant } : {}) } } : {}),
  ...(tile.economicStructure
    ? {
        economicStructure: {
          ownerId: tile.economicStructure.ownerId,
          type: tile.economicStructure.type,
          status: tile.economicStructure.status,
          ...(tile.economicStructure.disabledUntil !== undefined ? { disabledUntil: tile.economicStructure.disabledUntil } : {}),
          ...(tile.economicStructure.inactiveReason ? { inactiveReason: tile.economicStructure.inactiveReason } : {}),
          ...(tile.economicStructure.refineryField ? { refineryField: { ...tile.economicStructure.refineryField } } : {})
        }
      }
    : {})
});

export const buildPlannerTileSlice = ({
  playerIds,
  tiles,
  docks,
  summaryForPlayer,
  radius = DEFAULT_PLANNER_TILE_RADIUS
}: PlannerTileSliceOptions): PlannerTileView[] => {
  const safeRadius = Math.max(0, Math.floor(radius));
  const tileKeysInScope = new Set<string>();
  const dockLinksByDockTileKey = buildDockLinksByDockTileKey(docks);

  for (const playerId of playerIds) {
    const summary = summaryForPlayer(playerId);
    for (const tileKey of summary.territoryTileKeys) {
      tileKeysInScope.add(tileKey);
      const coords = parseTileKey(tileKey);
      if (!coords) continue;
      for (let dy = -safeRadius; dy <= safeRadius; dy += 1) {
        for (let dx = -safeRadius; dx <= safeRadius; dx += 1) {
          tileKeysInScope.add(`${wrapX(coords.x + dx, WORLD_WIDTH)},${wrapY(coords.y + dy, WORLD_HEIGHT)}`);
        }
      }
      const tile = tiles.get(tileKey);
      if (!tile?.dockId) continue;
      for (const linkedDockTileKey of dockLinksByDockTileKey.get(tileKey) ?? []) {
        tileKeysInScope.add(linkedDockTileKey);
        const linkedDockCoords = parseTileKey(linkedDockTileKey);
        if (!linkedDockCoords) continue;
        forEachFrontierNeighbor(linkedDockCoords.x, linkedDockCoords.y, (nx, ny) => tileKeysInScope.add(`${nx},${ny}`));
      }
    }
  }

  const scopedTiles: PlannerTileView[] = [];
  for (const tileKey of tileKeysInScope) {
    const tile = tiles.get(tileKey);
    if (!tile) continue;
    scopedTiles.push(toPlannerTileView(tile));
  }

  scopedTiles.sort((left, right) => (left.x - right.x) || (left.y - right.y));
  return scopedTiles;
};
