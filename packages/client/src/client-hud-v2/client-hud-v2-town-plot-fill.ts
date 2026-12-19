// Which town plot buildings can be built many times in one go (the plot pick's "how many" slider, the town
// screen's "Place several…", and the pick staying open after Build here), how many of them the player can pay
// for and has free resource slots for now, and what that many cost together.
import {
  isRefineryType,
  isTownSupportPlacementStructure,
  structureBuildGoldCost,
  structureBuildManpowerCostScaled,
  structureRequiresTownOrSupportTile,
  structureSlotRequirements,
  type BuildableStructureType,
  type SlotResource,
  type SlotStructureType
} from "@border-empires/shared";
import { additionalResourceSlotRequirements } from "../client-tile-action-logic/client-resource-slot-gate.js";
import { freeSlotsOf } from "../client-tile-action-logic/client-resource-slot-reason.js";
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
/** additionalResourceSlotRequirements reads the rest of the state (domain waivers, owned forts and towers). */
type SlotFillState = ClientState;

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
const coinCoveredPlotBuilds = (state: FillState, type: BuildableStructureType, max: number): number => {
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

/** Slots of `resource` the builds already queued will take when they run (the server's demand doesn't hold them yet). */
const queuedSlotUse = (state: FillState, resource: SlotResource): number => {
  let used = 0;
  for (const entry of state.developmentQueue) {
    if (entry.kind !== "BUILD" || entry.payload.type !== "BUILD_STRUCTURE") continue;
    const requirement = structureSlotRequirements(entry.payload.structureType as SlotStructureType).find((r) => r.resource === resource);
    used += requirement?.count ?? 0;
  }
  return used;
};

export type PlotBuildLimit = {
  count: number;
  /** Set when free resource slots, not coin or manpower, hold the count down: the slot that runs out. */
  slot?: SlotResource;
};

/**
 * How many more of `type` can go up now, at most `max`: what coin and manpower cover, capped by the free
 * resource slots each one needs (the server's hasFreeResourceSlots gate). Playtest Run 7: "Build 6" was offered
 * with FOOD for one, and the server refused the other five without a word.
 */
export const plotBuildLimit = (state: SlotFillState, type: BuildableStructureType, max: number): PlotBuildLimit => {
  const covered = coinCoveredPlotBuilds(state, type, max);
  let limit: PlotBuildLimit = { count: covered };
  for (const requirement of additionalResourceSlotRequirements(state, type)) {
    const free = freeSlotsOf(state.resourceSlots, requirement.resource) - queuedSlotUse(state, requirement.resource);
    const fits = Math.max(0, Math.floor(free / requirement.count));
    if (fits < limit.count) limit = { count: fits, slot: requirement.resource };
  }
  return limit;
};

/** plotBuildLimit's count. */
export const affordablePlotBuilds = (state: SlotFillState, type: BuildableStructureType, max: number): number =>
  plotBuildLimit(state, type, max).count;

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
