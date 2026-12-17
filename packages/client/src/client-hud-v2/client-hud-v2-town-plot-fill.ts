// Which town plot buildings can be built many times in one go ("Build on all", "Place on every open plot",
// and the phone pick staying open after Build here), and how many of them the player can pay for now.
import {
  isRefineryType,
  isTownSupportPlacementStructure,
  structureBuildGoldCost,
  structureBuildManpowerCostScaled,
  structureRequiresTownOrSupportTile,
  type BuildableStructureType
} from "@border-empires/shared";
import { structureTypeForTileAction } from "../client-tile-action-support/client-tile-action-support.js";
import type { ClientState } from "../client-state/client-state.js";
import type { TileActionDef } from "../client-types.js";

/**
 * A plot building that stacks: it goes on the town's plots and a town can hold many (Manufactory, Ancillary
 * Depot, the Weapons Factories). One-per-town buildings (Census Hall, Trade Nexus, monument parts, ...) would
 * queue a copy per plot that the server then refuses, and a refinery row opens its field picker instead.
 */
export const repeatablePlotBuilding = (actionId: string): BuildableStructureType | undefined => {
  const type = structureTypeForTileAction(actionId as TileActionDef["id"]);
  if (!type || !structureRequiresTownOrSupportTile(type) || isTownSupportPlacementStructure(type) || isRefineryType(type)) return undefined;
  return type;
};

/**
 * How many more of `type` the player's coin and manpower cover now. Queued builds don't reserve anything on
 * the client, so the ones of this type already waiting in the queue are paid for first; a batch past this
 * count would only queue builds the server refuses when their turn comes.
 */
export const affordablePlotBuilds = (
  state: Pick<ClientState, "tiles" | "me" | "gold" | "manpower" | "developmentQueue">,
  type: BuildableStructureType,
  max: number
): number => {
  let owned = 0;
  for (const tile of state.tiles.values()) if (tile.ownerId === state.me && tile.economicStructure?.type === type) owned += 1;
  const queued = state.developmentQueue.filter((entry) => entry.kind === "BUILD" && entry.optimisticKind === type).length;
  let gold = state.gold;
  let manpower = state.manpower;
  let count = 0;
  for (let i = 0; count < max; i += 1) {
    const goldCost = structureBuildGoldCost(type, owned + i);
    const manpowerCost = structureBuildManpowerCostScaled(type, owned + i);
    if (gold < goldCost || manpower < manpowerCost) break;
    gold -= goldCost;
    manpower -= manpowerCost;
    if (i >= queued) count += 1;
  }
  return count;
};
