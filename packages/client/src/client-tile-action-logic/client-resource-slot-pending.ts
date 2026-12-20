// Resource slots that builds still waiting in the development queue will take, which the server's slot figures
// (state.resourceSlots) don't hold yet. hasFreeResourceSlots reads only the server figures, so with one free FOOD
// slot and a Vivarium queued, a Manufactory still looked buildable and then failed when its turn came (#3357).
//
// Only the queue is counted: it is the client's own list, so the count is the same whichever server update lands
// first. A build already sent leaves the queue at once and is in the server's figures a moment later; in that
// short window the client may offer a build the server then refuses, and the server's refusal says why.
//
// Each build's requirement comes from additionalResourceSlotRequirements, the helper the build rows' own gate uses,
// waivers and in-place upgrades included, so the counts here and on the rows agree.
import {
  defendingFortVariant,
  resolveFortBuildTier,
  resolveSiegeBuildTier,
  type SlotResource,
  type SlotStructureType
} from "@border-empires/shared";
import { hasBuildTech } from "../client-afc-module-access/client-afc-module-access.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { additionalResourceSlotRequirements, hasFreeResourceSlots, type SlotBuildsAhead } from "./client-resource-slot-gate.js";
import { freeSlotsOf, resourceSlotReasonText } from "./client-resource-slot-reason.js";

type PendingSlotState = ClientState;

type QueuedBuild = Extract<ClientState["developmentQueue"][number], { kind: "BUILD" }>;

const FORT_FAMILY: ReadonlySet<string> = new Set(["FORT", "PALISADE"]);

/** What the queued build will put up and what it replaces on its tile, resolved as the sim resolves it. */
export const queuedBuildSlotTypes = (
  state: PendingSlotState,
  entry: QueuedBuild,
  tile: Tile | undefined
): { type: SlotStructureType; current?: SlotStructureType } | undefined => {
  if (entry.payload.type !== "BUILD_STRUCTURE") return undefined;
  const { structureType, tier } = entry.payload;
  const has = (id: string): boolean => hasBuildTech(state, id);
  if (FORT_FAMILY.has(structureType)) {
    const current = defendingFortVariant(tile?.fort);
    const resolved = resolveFortBuildTier(structureType, tier, current, has);
    if (!resolved.ok) return undefined;
    return { type: resolved.tier.variant as SlotStructureType, ...(current ? { current: current as SlotStructureType } : {}) };
  }
  if (structureType === "SIEGE_BATTERY") {
    const current = tile?.siegeBattery?.variant;
    const resolved = resolveSiegeBuildTier(tier, current, has, (variant) => hasFreeResourceSlots(state, variant));
    if (!resolved.ok) return undefined;
    return { type: resolved.tier.variant as SlotStructureType, ...(current ? { current: current as SlotStructureType } : {}) };
  }
  if (structureType === "OBSERVATORY") return { type: "OBSERVATORY" };
  const current = tile?.economicStructure?.type;
  return { type: structureType as SlotStructureType, ...(current ? { current: current as SlotStructureType } : {}) };
};

export type PendingSlotUse = {
  /** Slots of each resource the queued builds will take. */
  used: Partial<Record<SlotResource, number>>;
  /** Queued Observatories and new forts, which put the next one further up its cost and past its waiver. */
  ahead: SlotBuildsAhead;
};

/** Slots the queued builds will take, in queue order (each Observatory after the ones ahead of it). */
export const pendingSlotUse = (state: PendingSlotState): PendingSlotUse => {
  const used: Partial<Record<SlotResource, number>> = {};
  const ahead = { observatories: 0, forts: 0 };
  for (const entry of state.developmentQueue) {
    if (entry.kind !== "BUILD") continue;
    const tile = state.tiles.get(entry.tileKey);
    const build = queuedBuildSlotTypes(state, entry, tile);
    if (!build) continue;
    for (const requirement of additionalResourceSlotRequirements(state, build.type, build.current, tile, { ...ahead })) {
      used[requirement.resource] = (used[requirement.resource] ?? 0) + requirement.count;
    }
    if (build.type === "OBSERVATORY") ahead.observatories += 1;
    else if (!build.current && (FORT_FAMILY.has(build.type) || build.type.endsWith("_BASTION"))) ahead.forts += 1;
  }
  return { used, ahead };
};

export type SlotFit = {
  /** How many more of the building the free slots cover after the queued builds; Infinity when it needs none. */
  count: number;
  /** The slot that runs out first, when one limits the count. */
  slot?: SlotResource;
  /** The row's disabled reason when not even one fits. */
  reason?: string;
};

/** "FOOD slot held by a queued build": free on the server's figures, but a queued build will take it. */
export const heldByQueuedBuildText = (resource: SlotResource, count: number): string =>
  count > 1 ? `${resource} slots held by queued builds` : `${resource} slot held by a queued build`;

/**
 * How many more `type` fit in the free slots once the queued builds have taken theirs. `current`/`target`: what
 * the tile already holds, for an in-place upgrade (only the extra slots count), as on the build rows.
 */
export const slotFitAfterPending = (
  state: PendingSlotState,
  type: SlotStructureType,
  pending: PendingSlotUse = pendingSlotUse(state),
  current?: SlotStructureType,
  target?: Tile
): SlotFit => {
  let fit: SlotFit = { count: Infinity };
  for (const requirement of additionalResourceSlotRequirements(state, type, current, target, pending.ahead)) {
    const serverFree = freeSlotsOf(state.resourceSlots, requirement.resource);
    const free = serverFree - (pending.used[requirement.resource] ?? 0);
    const count = Math.max(0, Math.floor(free / requirement.count));
    if (count >= fit.count) continue;
    const reason = count > 0 ? undefined
      : serverFree >= requirement.count ? heldByQueuedBuildText(requirement.resource, requirement.count)
        : resourceSlotReasonText(requirement.resource, requirement.count, free);
    fit = { count, slot: requirement.resource, ...(reason ? { reason } : {}) };
  }
  return fit;
};
