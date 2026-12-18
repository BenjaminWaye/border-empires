// Which town plot buildings can be built many times in one go (the plot pick's "how many" slider, the town
// screen's "Place several…", and the pick staying open after Build here), how many of them the player can pay
// for now, and what that many cost together.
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

type FillState = Pick<ClientState, "tiles" | "me" | "gold" | "manpower" | "developmentQueue">;

/** The price of each further `type` after those already standing and queued, in build order. */
const nextCosts = function* (state: FillState, type: BuildableStructureType): Generator<{ gold: number; manpower: number; queued: boolean }> {
  let owned = 0;
  for (const tile of state.tiles.values()) if (tile.ownerId === state.me && tile.economicStructure?.type === type) owned += 1;
  const queued = state.developmentQueue.filter((entry) => entry.kind === "BUILD" && entry.optimisticKind === type).length;
  for (let i = 0; ; i += 1) {
    yield { gold: structureBuildGoldCost(type, owned + i), manpower: structureBuildManpowerCostScaled(type, owned + i), queued: i < queued };
  }
};

/**
 * How many more of `type` the player's coin and manpower cover now. Queued builds don't reserve anything on
 * the client, so the ones of this type already waiting in the queue are paid for first; a batch past this
 * count would only queue builds the server refuses when their turn comes.
 */
export const affordablePlotBuilds = (state: FillState, type: BuildableStructureType, max: number): number => {
  let gold = state.gold;
  let manpower = state.manpower;
  let count = 0;
  for (const cost of nextCosts(state, type)) {
    if (count >= max || gold < cost.gold || manpower < cost.manpower) break;
    gold -= cost.gold;
    manpower -= cost.manpower;
    if (!cost.queued) count += 1;
  }
  return count;
};

/** What the next `count` of `type` cost together (after those already queued): the slider's running total. */
export const plotBuildsCost = (state: FillState, type: BuildableStructureType, count: number): { gold: number; manpower: number } => {
  const total = { gold: 0, manpower: 0 };
  let added = 0;
  for (const cost of nextCosts(state, type)) {
    if (added >= count) break;
    if (cost.queued) continue;
    total.gold += cost.gold;
    total.manpower += cost.manpower;
    added += 1;
  }
  return total;
};
