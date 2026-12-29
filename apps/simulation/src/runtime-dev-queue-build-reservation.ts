// Dev-queue MP/slot reservation (§ queued-buildings-mp-reimbursement): a
// BUILD entry sitting in the pre-slot dev queue (runtime-dev-queue.ts) now
// reserves manpower and a resource slot up front, at enqueue time, so a
// player can't queue more BUILD entries than they can actually afford --
// refunded exactly on cancel and refunded-then-recharged when the entry
// drains into a real BUILD_STRUCTURE command, so the unchanged, fully
// validated build handler (runtime-structure-command-handlers.ts) always
// does the final, authoritative charge. See runtime-dev-queue-command-
// handlers.ts for where these hooks are called.
import { unwaivedSlotRequirements } from "./runtime-structure-slot-gate.js";
import { settleManpowerCostFor } from "./runtime-settlement-rules.js";
import {
  resolveFortBuildTier,
  resolveSiegeBuildTier,
  STRUCTURE_REGISTRY,
  bestFortTierForTech,
  bestSiegeTierForTech,
  landmarkConstructionBlocker,
  STACKING_SAME_TILE_SUPPORT_STRUCTURE_TYPES,
  structurePlacementMetadata,
  structureBuildManpowerCostScaled,
  structureSlotRequirements,
  type BuildableStructureType,
  type StructureSpec,
  type SlotResource,
  type ChosenStructureTier,
  type SlotStructureType
} from "@border-empires/shared";
import { currentTileFieldSlotRequirements, totalsFromSlotRequirements, emptyResourceSlotTotals, type ResourceSlotTotals } from "./resource-slot-view/resource-slot-view.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import { installedAfcModuleTechIds } from "./afc-module-build-access/afc-module-build-access.js";
import { structureLabel, type RuntimeStructureCommandContext } from "./runtime-structure-command-handlers.js";
import { overflowPartOfHold, refundHeldManpower, releaseHeldManpower } from "./runtime-manpower-ceiling.js";
import { fortBuildManpowerCharge, structureManpowerCostForPlayer } from "./structure-manpower-cost/structure-manpower-cost.js";
import type { DomainTileState } from "@border-empires/game-domain";

type StructureTileField = StructureSpec["tileField"];

export type DevQueueSlotRequirement = { resource: SlotResource; count: number };

export type DevQueueBuildReservation =
  | { ok: true; manpowerCost: number; slotRequirements: DevQueueSlotRequirement[] }
  | { ok: false; code: "BUILD_INVALID" | "UNKNOWN_STRUCTURE" | "INSUFFICIENT_MANPOWER" | "INSUFFICIENT_SLOT"; message: string };

export type RuntimeDevQueueReservationContext = {
  estimateBuildReservation: (
    playerId: string,
    structureType: string,
    x: number,
    y: number,
    extraSlotDemand: ResourceSlotTotals,
    tier?: ChosenStructureTier
  ) => DevQueueBuildReservation;
  estimateSettleReservation: (playerId: string) => DevQueueBuildReservation;
  /** Takes the hold; returns the part of it that came from above the cap (kept on the entry as reservedOverflow). */
  applyManpowerReservation: (playerId: string, amount: number) => number;
  refundManpowerReservation: (playerId: string, amount: number, heldOverflow?: number) => void;
  /**
   * Hands a reservation back with no cap clamp, for a held garrison about to
   * be charged by its own SETTLE straight after (drain, or a client-sent
   * SETTLE). Regen keeps refilling the pool while the hold sits outside it,
   * so a clamped refund near the cap would charge that garrison twice.
   */
  releaseManpowerReservationForCharge: (playerId: string, amount: number, heldOverflow?: number) => void;
};

/** Sums the slot requirements already reserved by other queued BUILD entries, so a new enqueue's slot check nets them out too (queue-time-only demand -- never double-counted once an entry drains, since it leaves the array). */
export function reservedSlotDemandForQueue(entries: readonly { reservedSlotRequirements?: DevQueueSlotRequirement[] }[]): ResourceSlotTotals {
  const totals = emptyResourceSlotTotals();
  for (const entry of entries) {
    for (const req of entry.reservedSlotRequirements ?? []) {
      totals[req.resource] += req.count;
    }
  }
  return totals;
}

export function devQueueBuildReservationContext(context: RuntimeStructureCommandContext): RuntimeDevQueueReservationContext {
  return {
    estimateBuildReservation: (playerId, structureType, x, y, extraSlotDemand, tier) =>
      estimateDevQueueBuildReservation(context, playerId, structureType, x, y, extraSlotDemand, tier),
    estimateSettleReservation: (playerId) => estimateDevQueueSettleReservation(context, playerId),
    applyManpowerReservation: (playerId, amount) => {
      const player = context.players.get(playerId);
      if (!player) return 0;
      const heldOverflow = overflowPartOfHold(player, amount, context.playerManpowerCap(player));
      player.manpower = Math.max(0, player.manpower - amount);
      return heldOverflow;
    },
    refundManpowerReservation: (playerId, amount, heldOverflow = 0) => {
      const player = context.players.get(playerId);
      if (player) refundHeldManpower(player, amount, heldOverflow, context.playerManpowerCap(player));
    },
    releaseManpowerReservationForCharge: (playerId, amount, heldOverflow = 0) => {
      const player = context.players.get(playerId);
      if (player) releaseHeldManpower(player, amount, heldOverflow);
    }
  };
}

// Estimated from the clicked tile's *current* state, not necessarily the
// exact eventual build target (an ECONOMIC structure may still auto-place
// onto a support tile at drain time -- its manpower cost doesn't depend on
// which support tile, so this stays exact for that case; FORT tier
// resolution only depends on the clicked tile + tech, so it's exact there
// too). A fresh siege build is the exception: siegeTierForFreshBuild steps
// down to the best tier whose UMBRITE slots fit, so the tier reserved here
// (net of other queued entries) can differ from the tier the build handler
// picks at drain time from the then-current free slots. If conditions shift
// before the entry drains (tech researched, tile lost, tier maxed out, slots
// freed or taken), the real build handler re-validates and re-charges
// from scratch after the reservation is refunded -- so a stale estimate
// here only affects the soft queue-time hold, never actual correctness.
function estimateDevQueueBuildReservation(
  context: RuntimeStructureCommandContext,
  playerId: string,
  structureType: string,
  x: number,
  y: number,
  extraSlotDemand: ResourceSlotTotals,
  tier?: ChosenStructureTier
): DevQueueBuildReservation {
  const actor = context.players.get(playerId);
  const spec = STRUCTURE_REGISTRY[structureType as BuildableStructureType];
  const target = context.tiles.get(simulationTileKey(x, y));
  if (!actor || !spec || !target) {
    return { ok: false, code: "UNKNOWN_STRUCTURE", message: `unknown structure type: ${structureType}` };
  }
  const redirectsFromTown = target.town && spec.kind === "ECONOMIC" &&
    (structurePlacementMetadata(structureType as BuildableStructureType).placementMode === "town_support" ||
      STACKING_SAME_TILE_SUPPORT_STRUCTURE_TYPES.has(structureType as BuildableStructureType));
  if (target.ownerId === playerId && !redirectsFromTown && !(spec.kind === "FORT" && target.afc) /* forts may go on the AFC tile itself */ && landmarkConstructionBlocker(context.tiles, target.x, target.y)) {
    return { ok: false, code: "BUILD_INVALID", message: "This tile is reserved by an AFC or relic" };
  }
  // Same tier rule as the build handler: research or an installed (possibly captured) module copy.
  const installedModules = installedAfcModuleTechIds(playerId, context.tiles, context.summaryForPlayer?.(playerId).ownedAfcTileKeys);
  const hasTech = (id: string) => actor.techIds.has(id) || installedModules.has(id);
  let manpowerCost: number;
  let slotStructureType: SlotStructureType = structureType as BuildableStructureType;
  let fortVariant: string | undefined;
  const buildingSiege = spec.kind === "OUTPOST" && structureType !== "RELAY_BEACON";
  if (tier !== undefined && spec.kind !== "FORT" && !buildingSiege) return { ok: false, code: "BUILD_INVALID", message: "tier does not match the structure" };
  if (spec.kind === "FORT") {
    // A default build that can't resolve right now (tier maxed, tech missing) keeps the old
    // best-tier estimate; the build handler re-validates at drain. An explicit tier that can't
    // be built is rejected here instead -- queueing it could never succeed.
    const resolved = resolveFortBuildTier(structureType, tier, target.fort?.variant, hasTech);
    if (!resolved.ok && tier !== undefined) return { ok: false, code: "BUILD_INVALID", message: resolved.reason };
    const fortTier = resolved.ok ? resolved.tier : bestFortTierForTech(hasTech);
    manpowerCost = fortTier.manpower;
    slotStructureType = fortTier.variant;
    fortVariant = fortTier.variant;
  } else if (buildingSiege) {
    // Mirrors the build handler: a fresh default build steps down to the best tier whose UMBRITE slots fit.
    const resolved = resolveSiegeBuildTier(tier, target.siegeBattery?.variant, hasTech, (variant) => !firstSlotShortfall(context, playerId, target, spec.tileField, extraSlotDemand, structureSlotRequirements(variant)));
    if (!resolved.ok && tier !== undefined) return { ok: false, code: "BUILD_INVALID", message: resolved.reason };
    const siegeTier = resolved.ok ? resolved.tier : bestSiegeTierForTech(hasTech);
    manpowerCost = siegeTier.manpower;
    slotStructureType = siegeTier.variant;
  } else {
    manpowerCost = structureBuildManpowerCostScaled(structureType as BuildableStructureType, context.ownedStructureCountForPlayer(playerId, structureType as BuildableStructureType));
  }
  manpowerCost = fortVariant
    ? fortBuildManpowerCharge(actor, fortVariant, target.fort?.variant, manpowerCost).manpower
    : structureManpowerCostForPlayer(actor, slotStructureType, manpowerCost);
  if (actor.manpower < manpowerCost) {
    return { ok: false, code: "INSUFFICIENT_MANPOWER", message: `need ${manpowerCost.toFixed(0)} manpower for ${structureLabel(structureType)}` };
  }
  const slotRequirements = unwaivedSlotRequirements(context, playerId, structureType as BuildableStructureType, slotStructureType, target, spec.tileField, queuedNewBuilds(context, playerId, structureType, spec));
  const shortfall = firstSlotShortfall(context, playerId, target, spec.tileField, extraSlotDemand, slotRequirements);
  if (shortfall) {
    const { req, free } = shortfall;
    // See the matching comment in runtime-structure-slot-gate.ts:
    // name the actual count required for a 2+-slot requirement instead
    // of always saying "no free X slot" regardless of how many are missing.
    const message = req.count === 1
      ? `no free ${req.resource} slot for ${structureLabel(structureType)}`
      : `${structureLabel(structureType)} needs ${req.count} free ${req.resource} slots, only ${Math.max(0, free)} free`;
    return { ok: false, code: "INSUFFICIENT_SLOT", message };
  }
  return { ok: true, manpowerCost, slotRequirements };
}

// Queued builds of the same kind on tiles without one yet. A free Fort's entry reserves no slot, so without this
// two Forts queued on the last free place were both accepted and the second was refused when it drained.
function queuedNewBuilds(context: RuntimeStructureCommandContext, playerId: string, structureType: string, spec: { kind: string; tileField: StructureTileField }): number {
  return (context.summaryForPlayer?.(playerId).devQueue ?? []).filter((entry) => {
    if (entry.kind !== "BUILD") return false;
    // Every fort tier shares the free Forts; the other free places are for one structure type each.
    const sameKind = spec.kind === "FORT" ? STRUCTURE_REGISTRY[entry.structureType as BuildableStructureType]?.kind === "FORT" : entry.structureType === structureType;
    return sameKind && !context.tiles.get(entry.tileKey)?.[spec.tileField];
  }).length;
}

// First requirement that doesn't fit the player's free slots (net of this
// tile's own current occupant and of other queued entries' reservations).
function firstSlotShortfall(
  context: RuntimeStructureCommandContext,
  playerId: string,
  target: DomainTileState,
  tileField: StructureTileField,
  extraSlotDemand: ResourceSlotTotals,
  requirements: readonly DevQueueSlotRequirement[]
): { req: DevQueueSlotRequirement; free: number } | undefined {
  if (requirements.length === 0) return undefined;
  const supply = context.resourceSlotSupplyForPlayer(playerId);
  const demand = context.resourceSlotDemandForPlayer(playerId);
  const alreadyOnThisTile = totalsFromSlotRequirements(currentTileFieldSlotRequirements(target, tileField, playerId));
  for (const req of requirements) {
    const reserved = extraSlotDemand[req.resource] ?? 0;
    const free = supply[req.resource] - demand[req.resource] + alreadyOnThisTile[req.resource] - reserved;
    if (free < req.count) return { req, free };
  }
  return undefined;
}

// SETTLE reserves only manpower (no resource slot -- the slot it will
// eventually occupy is a settled-tile field slot, not a dev-queue build
// slot). The gold cost (SETTLE_COST) is charged later, at
// startSettlementProcess, same as today -- only the manpower half moved
// earlier per the immediate-deduction-on-queue fix.
function estimateDevQueueSettleReservation(context: RuntimeStructureCommandContext, playerId: string): DevQueueBuildReservation {
  const actor = context.players.get(playerId);
  if (!actor) {
    return { ok: false, code: "UNKNOWN_STRUCTURE", message: "unknown player" };
  }
  const manpowerCost = settleManpowerCostFor(actor);
  if (actor.manpower < manpowerCost) {
    return { ok: false, code: "INSUFFICIENT_MANPOWER", message: `need ${manpowerCost} manpower to garrison` };
  }
  return { ok: true, manpowerCost, slotRequirements: [] };
}
