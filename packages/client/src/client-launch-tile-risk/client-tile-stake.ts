// What a lost tile takes with it, in words. The attack sheets (client-launch-tile-risk.ts) and the march sheet
// (client-march-tile-risk.ts) both name it from here: the building changes hands or falls with its tile
// (apps/simulation/src/runtime-lock-resolution-lost-origin.ts), and "you lose (603, 130)" alone cost a player an
// Ancillary Depot they did not know was at stake.
import type { Tile } from "../client-types.js";
import { structureLabelForRemoval, type RemovableStructures } from "../client-structure-time-labels/client-structure-time-labels.js";

export type StakeTile = Partial<Pick<Tile, "town" | "afc">> & RemovableStructures;

/** The town, AFC or building on the tile; undefined on bare land. `whose` is "their" on an ally's tile. */
export const stakeOnTile = (tile: StakeTile, whose: "your" | "their" = "your"): string | undefined => {
  if (tile.town) return tile.town.name || `${whose} town`;
  return tile.afc ? `${whose} AFC` : structureLabelForRemoval(tile)?.label;
};
