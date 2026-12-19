// Resource slots that builds already on their way will take, which the server's slot figures (state.resourceSlots)
// don't hold yet: builds waiting in the development queue, and builds sent but not yet confirmed (their tile is
// still optimistic). hasFreeResourceSlots reads only the server figures, so with one free FOOD slot and a Vivarium
// queued, a Manufactory still looked buildable and then failed when its turn came (review of #3357).
//
// Each build's requirement comes from additionalResourceSlotRequirements, the helper the build rows' own gate uses,
// waivers and in-place upgrades included, so the counts here and on the rows agree.
import type { SlotResource, SlotStructureType } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { additionalResourceSlotRequirements } from "./client-resource-slot-gate.js";
import { freeSlotsOf, resourceSlotReasonText } from "./client-resource-slot-reason.js";

type PendingSlotState = ClientState;

/** The structure an optimistic build put on `tile`, if any (the one still under construction). */
const optimisticBuildType = (tile: Tile): SlotStructureType | undefined => {
  if (tile.economicStructure?.status === "under_construction") return tile.economicStructure.type as SlotStructureType;
  if (tile.observatory?.status === "under_construction") return "OBSERVATORY";
  if (tile.fort?.status === "under_construction") return (tile.fort.variant ?? "FORT") as SlotStructureType;
  if (tile.siegeBattery?.status === "under_construction") return (tile.siegeBattery.variant ?? "SIEGE_BATTERY") as SlotStructureType;
  return undefined;
};

/** What `tile` already holds, so an in-place upgrade only counts its extra slots. */
const currentType = (tile: Tile | undefined): SlotStructureType | undefined => {
  if (!tile) return undefined;
  if (tile.economicStructure) return tile.economicStructure.type as SlotStructureType;
  if (tile.fort) return (tile.fort.variant ?? "FORT") as SlotStructureType;
  if (tile.siegeBattery) return (tile.siegeBattery.variant ?? "SIEGE_BATTERY") as SlotStructureType;
  return tile.observatory ? "OBSERVATORY" : undefined;
};

/** Slots of each resource the queued and unconfirmed builds will take. One pass over the queue and the optimistic tiles. */
export const pendingSlotUse = (state: PendingSlotState): Partial<Record<SlotResource, number>> => {
  const used: Partial<Record<SlotResource, number>> = {};
  const add = (type: SlotStructureType, current: SlotStructureType | undefined, target: Tile | undefined): void => {
    for (const requirement of additionalResourceSlotRequirements(state, type, current, target)) {
      used[requirement.resource] = (used[requirement.resource] ?? 0) + requirement.count;
    }
  };
  for (const entry of state.developmentQueue) {
    if (entry.kind !== "BUILD" || entry.payload.type !== "BUILD_STRUCTURE") continue;
    const tile = state.tiles.get(entry.tileKey);
    add(entry.payload.structureType as SlotStructureType, currentType(tile), tile);
  }
  for (const [key, before] of state.optimisticTileSnapshots) {
    const tile = state.tiles.get(key);
    if (tile?.optimisticPending !== "structure_build") continue;
    const type = optimisticBuildType(tile);
    if (type) add(type, currentType(before), tile);
  }
  return used;
};

export type SlotFit = {
  /** How many more of the building the free slots cover after the pending builds; Infinity when it needs none. */
  count: number;
  /** The slot that runs out first, when one limits the count. */
  slot?: SlotResource;
  /** The row's disabled reason when not even one fits. */
  reason?: string;
};

/** How many more `type` fit in the free slots once the builds already on their way have taken theirs. */
export const slotFitAfterPending = (state: PendingSlotState, type: SlotStructureType, pending = pendingSlotUse(state)): SlotFit => {
  let fit: SlotFit = { count: Infinity };
  for (const requirement of additionalResourceSlotRequirements(state, type)) {
    const free = freeSlotsOf(state.resourceSlots, requirement.resource) - (pending[requirement.resource] ?? 0);
    const count = Math.max(0, Math.floor(free / requirement.count));
    if (count < fit.count) {
      fit = { count, slot: requirement.resource, ...(count === 0 ? { reason: resourceSlotReasonText(requirement.resource, requirement.count, free) } : {}) };
    }
  }
  return fit;
};
