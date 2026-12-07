import { FRONTIER_ATTACK_MUSTER_COST, landmarkSuperTileAt, requiredMusterForTarget } from "@border-empires/shared";
import type { Tile } from "../client-types.js";

export function attackFloorForPlayer(
  state: { domainIds?: readonly string[]; tiles?: { get(key: string): Tile | undefined } | undefined },
  aimed: Tile | undefined
): number {
  // Like the sim, an attack on any tile of an AFC/relic site fights the centre (and any fort on it).
  const tile = aimed && state.tiles ? landmarkSuperTileAt(state.tiles, aimed.x, aimed.y)?.centre ?? aimed : aimed;
  if (tile?.ownershipState === "FRONTIER") return FRONTIER_ATTACK_MUSTER_COST;
  return requiredMusterForTarget(tile, state.domainIds);
}
