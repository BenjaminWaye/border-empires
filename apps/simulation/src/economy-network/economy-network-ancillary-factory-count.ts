import type { DomainTileState } from "@border-empires/game-domain";
import type { ConnectedTownNetworkEntry } from "./economy-network.js";
import { countSupportedStructures, hasSupportedStructure } from "./economy-network-support-ring.js";

/**
 * Ancillary Factories a Neural Works amplifies: each adds +0.1/min manpower
 * regen on top of its own 300/day. Counts copies, not towns, because a town may
 * hold any number of factories.
 */
export const neuralWorksNetworkAncillaryFactoryCountForPlayer = (
  playerId: string,
  tiles: ReadonlyMap<string, DomainTileState>,
  townNetwork: ReadonlyMap<string, ConnectedTownNetworkEntry>,
  ownedTownTileKeys: Iterable<string>,
  dormantEconomicStructureKeys: ReadonlySet<string> = new Set()
): number => {
  let total = 0;
  for (const neuralWorksTownKey of ownedTownTileKeys) {
    const neuralWorksTown = tiles.get(neuralWorksTownKey);
    if (!neuralWorksTown || !hasSupportedStructure(playerId, neuralWorksTown, "NEURAL_WORKS", tiles, false, dormantEconomicStructureKeys)) continue;
    const connectedKeys = townNetwork.get(neuralWorksTownKey)?.connectedAncillaryFactoryKeys ?? [];
    for (const townKey of [neuralWorksTownKey, ...connectedKeys]) {
      const town = tiles.get(townKey);
      if (town) total += countSupportedStructures(playerId, town, "ANCILLARY_FACTORY", tiles, dormantEconomicStructureKeys);
    }
  }
  return total;
};
