import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { handleAssignRefineryFieldCommand, refineryFieldForBuild } from "./refineries/refinery-commands.js";
import { handleSetTownFocusCommand } from "./town-focus/town-focus-command.js";
import {
  farmPlotUpgradeForChoice,
  resolveFortBuildTier,
  resolveSiegeBuildTier,
  STRUCTURE_REGISTRY,
  landmarkConstructionBlocker,
  defendingFortVariant,
  relayBeaconBuildDurationMs,
  structureBuildDurationMsForManpowerCost,
  structureBuildSpeedEffectKey,
  buildDurationWithSpeedMult,
  structureBuildGoldCost,
  structureBuildManpowerCostScaled,
  structureCostDefinition,
  structureShowsOnTile,
  type BuildableStructureType,
  type EconomicStructureType,
  type SiegeTierInfo,
  type SlotStructureType
} from "@border-empires/shared";
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import { parseBuildStructurePayload } from "./runtime-command-parsers.js";
import { type ResourceSlotTotals } from "./resource-slot-view/resource-slot-view.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import { releaseQueuedBuildReservation } from "./dev-queue-build-release/dev-queue-build-release.js";
import { multiplicativeEffectForPlayer, techEntryById } from "./tech-domain-bridge/tech-domain-bridge.js";
import type { PlayerRuntimeSummary } from "./player-runtime-summary.js";
import { isMonumentBaseType, monumentBaseTypeForPartType, monumentClaimOwnerId, monumentPartTypesForBaseType } from "./monument-uniqueness.js";
import type { LockRecord, SimulationTileWireDelta, StrategicResourceKey } from "./runtime-types.js";
import { activeOrInactive, rejectCommand, structureLabel } from "./runtime-structure-command-handlers-reject.js";
import { resolveTownSupportTarget } from "./runtime-structure-town-support-target.js";
import { announceMonumentConstructionStarted } from "./runtime-monument-claim.js";
import { handleBuildAfcCommand } from "./runtime-build-afc-command-handler.js";
import { afcPlayerStatePayload } from "./afc-specializations/afc-player-state.js";
import { afcInstantBuild, fortBuildManpowerCharge, fortTechWaived, structureManpowerCostForPlayer } from "./structure-manpower-cost/structure-manpower-cost.js";
import { handleRedeployAfcModuleCommand } from "./runtime-redeploy-afc-module-command-handler.js";
import { installedAfcModuleTechIds, isAfcModuleTech } from "./afc-module-build-access/afc-module-build-access.js";
import type { PersonalImpactBuildingCompleted } from "./personal-impact-log/personal-impact-log.js";
import { CombatLockIndex } from "./combat-lock-index/combat-lock-index.js";
import { hasFreeResourceSlots, missingResourceSlotMessage } from "./runtime-structure-slot-gate.js";
import { scheduleStructureCompletion } from "./attack-development-hold/attack-development-hold.js";

export { structureLabel } from "./runtime-structure-command-handlers-reject.js";

export type RuntimeStructureCommandContext = {
  afcGlobalLosses?: () => number;
  /** A rival's active Aegis Lock covers (x, y) against actorId; an AFC landing strike can't touch it. */
  isTileShieldedByAegisLock?: (actorId: string, x: number, y: number) => boolean;
  players: Map<string, DomainPlayer>;
  tiles: Map<string, DomainTileState>;
  musterTilesByOwner: Map<string, Set<string>>;
  locksByTile: CombatLockIndex;
  locksByCommandId: Map<string, LockRecord>;
  now: () => number;
  emitEvent: (event: SimulationEvent) => void;
  emitPlayerStateUpdate: (command: Pick<CommandEnvelope, "commandId" | "playerId">, playerId?: string) => void;
  scheduleAfter: (delayMs: number, callback: () => void) => void;
  applyManpowerRegen: (player: DomainPlayer) => void;
  playerManpowerCap: (player: DomainPlayer) => number;
  rejectIfNoDevelopmentSlot: (command: CommandEnvelope, code: string, message: string) => boolean;
  strategicResourceAmount: (player: DomainPlayer, resource: StrategicResourceKey) => number;
  spendStrategicResource: (player: DomainPlayer, resource: StrategicResourceKey, amount: number) => boolean;
  ownedStructureCountForPlayer: (playerId: string, type: BuildableStructureType) => number;
  summaryForPlayer?: (playerId: string) => PlayerRuntimeSummary;
  // Persistent-border reach owner at (x, y), independent of ownerId/ownershipState
  // (see reachBorderOwnerAt's doc comment in runtime-aether-bridge-reach.ts).
  // Used by the outpost-family OUT_OF_REACH gate below to tell "no one's
  // reach reaches here at all" (still blocked -- true leapfrogging) apart
  // from "another player's reach currently covers this tile I own" (allowed
  // -- a siege battery's whole point is projecting into contested/enemy
  // territory, not just your own settled core).
  reachBorderOwnerAt: (x: number, y: number) => string | undefined;
  // §5 (resource slots): the player's current global slot supply/demand
  // pool (§5.6 v1 scope). Demand includes the structure this command would
  // replace on the SAME tile field (upgrades overwrite it synchronously —
  // see currentTileFieldSlotRequirements), so hasFreeResourceSlots nets that
  // back out before checking the new structure's requirement fits.
  resourceSlotSupplyForPlayer: (playerId: string) => ResourceSlotTotals;
  resourceSlotDemandForPlayer: (playerId: string) => ResourceSlotTotals;
  supportedTownKeysForTile: (playerId: string, x: number, y: number) => string[];
  supportedDockKeysForTile: (playerId: string, x: number, y: number) => string[];
  economicStructureForSupportedTown: (playerId: string, townKey: string, type: EconomicStructureType) => DomainTileState | undefined;
  firstAvailableTownSupportTile: (playerId: string, townKey: string, type: EconomicStructureType) => DomainTileState | undefined;
  assignedTownKeyForSupportTile: (playerId: string, x: number, y: number) => string | undefined;
  // "only one Neural Works may be
  // built per connected-town network" — true when townKey's own network
  // already has an active Neural Works, at that town or any town it's connected to.
  neuralWorksAlreadyInNetwork: (playerId: string, townKey: string) => boolean;
  // Same shape, retargeted at Reserve Lattice (tech-tree redesign): "only one
  // Reserve Lattice may be built per connected-town network."
  reserveLatticeAlreadyInNetwork: (playerId: string, townKey: string) => boolean;
  replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string) => void;
  tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
  bumpTerrainEpoch: () => void;
  completeStructureBuild: (targetKey: string, ownerId: string, structureType: string, commandId: string) => void;
  completeStructureRemoval: (targetKey: string, ownerId: string, commandId: string) => void;
  // Timer completions (scheduleAfter) skip queueCommandForProcessing's flush, so
  // completion handlers must flush reach updates themselves (Relay Beacon border lag).
  flushReachUpdates: (causeCommandId: string) => void;
  // §20/§16: durable per-player log entry, used here for monument-claim/
  // race-consolation notices broadcast to every player.
  appendPlayerEventLogEntry: (
    player: DomainPlayer,
    input: {
      type: "MONUMENT_CLAIMED" | "MONUMENT_LOST_TO_RIVAL" | "MONUMENT_CONSTRUCTION_STARTED";
      text: string;
      occurredAt: number;
      x?: number;
      y?: number;
    }
  ) => void;
  recordPersonalImpact?: (event: PersonalImpactBuildingCompleted) => void;
};

type StrategicCost = Partial<Record<StrategicResourceKey, number>>;

function upgradeBaseType(structureType: BuildableStructureType): string | undefined {
  if (structureType === "HYDROGARDEN_PLOT") return "FARM_PLOT";
  if (structureType === "HIGH_YIELD_UMBRITE_WORKS") return "UMBRITE_WORKS";
  if (structureType === "HIGH_YIELD_TITANIUM_WORKS") return "TITANIUM_WORKS";
  if (structureType === "HIGH_YIELD_AETHER_CONDENSER") return "AETHER_CONDENSER";
  return undefined;
}

// §6.4's former "hard-capped at 1 per family, forever" rule (base + Advanced
// counted as the same slot) is removed per the converter-mode-flip plan
// (Decision 5): unlimited SYNTHESIZE-mode converters per family, flat
// upkeep, no curve. The slot gate is still bypassed for synthesizers because
// they are supply sources (§6.4) — they must be buildable even with zero
// free slots.

function strategicCostForStructure(
  structureType: BuildableStructureType,
  registryStrategicCost: StrategicCost | undefined
): StrategicCost | undefined {
  if (registryStrategicCost) return registryStrategicCost;
  const strategicDef = structureCostDefinition(structureType);
  if (!strategicDef?.resourceCost) return undefined;
  return { [strategicDef.resourceCost.resource]: strategicDef.resourceCost.amount };
}

// Step 5 item 3 (Slice A): FOOD/TITANIUM/CRYSTAL/UMBRITE are retired as a
// spendable build-time stockpile -- hasFreeResourceSlots (§5.1) is the real
// gate for those four keys now. Exported so applyStructureCancelRefund's refund builders
// (runtime-structure-lifecycle-command-handlers.ts) apply the identical
// filter and can never refund a key that build time never actually spent.
const RETIRED_STOCKPILE_RESOURCE_KEYS: ReadonlySet<StrategicResourceKey> = new Set(["FOOD", "TITANIUM", "CRYSTAL", "UMBRITE"]);

export function stripRetiredStockpileCost(cost: StrategicCost | undefined): StrategicCost {
  const filtered: StrategicCost = {};
  if (!cost) return filtered;
  for (const resource of Object.keys(cost) as StrategicResourceKey[]) {
    if (!RETIRED_STOCKPILE_RESOURCE_KEYS.has(resource)) filtered[resource] = cost[resource] ?? 0;
  }
  return filtered;
}

function spendStrategicCost(
  context: RuntimeStructureCommandContext,
  actor: DomainPlayer,
  command: CommandEnvelope,
  structureType: BuildableStructureType,
  cost: StrategicCost | undefined
): boolean {
  if (!cost) return true;
  const orderedKeys = Object.keys(cost).sort() as StrategicResourceKey[];
  for (const resource of orderedKeys) {
    const amount = cost[resource] ?? 0;
    if (amount > 0 && context.strategicResourceAmount(actor, resource) + 1e-6 < amount) {
      rejectCommand(context, command, "BUILD_INVALID", `insufficient ${resource} for ${structureLabel(structureType)}`);
      return false;
    }
  }
  for (const resource of orderedKeys) {
    const amount = cost[resource] ?? 0;
    if (amount > 0) context.spendStrategicResource(actor, resource, amount);
  }
  return true;
}

export function handleBuildStructureCommand(context: RuntimeStructureCommandContext, command: CommandEnvelope): void {
  if (command.type === "BUILD_AFC") return handleBuildAfcCommand(context, command);
  if (command.type === "REDEPLOY_AFC_MODULE") return handleRedeployAfcModuleCommand(context, command);
  if (command.type === "ASSIGN_REFINERY_FIELD") return handleAssignRefineryFieldCommand(context, command);
  if (command.type === "SET_TOWN_FOCUS") return handleSetTownFocusCommand(context, command);
  const actor = context.players.get(command.playerId);
  const payload = parseBuildStructurePayload(command.payloadJson);
  if (!actor || !payload) {
    rejectCommand(context, command, "BAD_COMMAND", "invalid command payload");
    return;
  }
  const structureType = payload.structureType as BuildableStructureType;
  const spec = STRUCTURE_REGISTRY[structureType];
  if (!spec) {
    rejectCommand(context, command, "UNKNOWN_STRUCTURE", `unknown structure type: ${payload.structureType}`);
    return;
  }
  let target = context.tiles.get(simulationTileKey(payload.x, payload.y));
  if (!target) return rejectCommand(context, command, "UNKNOWN_TILE", "tile not found");
  if (target.ownerId !== actor.id) return rejectCommand(context, command, "BUILD_INVALID", "tile must be owned");
  if (context.summaryForPlayer && context.summaryForPlayer(actor.id).ownedAfcTileKeys.size === 0) {
    return rejectCommand(context, command, "AFC_REQUIRED", "An operational AFC is required to continue construction. Call down a replacement or garrison your captured AFC.");
  }
  context.applyManpowerRegen(actor);

  // A module tech counts once a copy is installed on an active, settled AFC
  // the actor owns -- researched or captured with the AFC (afc-module-build-access.ts).
  // Lazy: most builds name no module tech and never need the AFC scan.
  let installedCache: ReadonlySet<string> | undefined;
  const installedModules = (): ReadonlySet<string> =>
    (installedCache ??= installedAfcModuleTechIds(actor.id, context.tiles, context.summaryForPlayer?.(actor.id).ownedAfcTileKeys));
  for (const techId of spec.techIds) {
    // Fortification Patterns waives the Fort module outright: no research and no installed copy.
    if (spec.kind === "FORT" && fortTechWaived(actor, techId)) continue;
    if (isAfcModuleTech(techId)) {
      if (installedModules().has(techId)) continue;
      const reason = actor.techIds.has(techId)
        ? `Requires an active AFC with ${techEntryById.get(techId)?.name ?? techId} installed`
        : `unlock ${structureLabel(structureType)} first`;
      rejectCommand(context, command, "BUILD_INVALID", reason);
      return;
    }
    if (!actor.techIds.has(techId)) {
      rejectCommand(context, command, "BUILD_INVALID", `unlock ${structureLabel(structureType)} first`);
      return;
    }
  }

  // §16: each monument type (Imperial Exchange/Sovereign Siege Engine/Aegis Dome/
  // Astral Dock) is a single, global, season-unique prize — once anyone's
  // assembly is complete, nobody (including the winner, since only one can
  // ever stand) may build another part or assembly of that type.
  const monumentBaseType = isMonumentBaseType(structureType) ? structureType : monumentBaseTypeForPartType(structureType);
  if (monumentBaseType) {
    const claimedBy = monumentClaimOwnerId(context.tiles, monumentBaseType);
    if (claimedBy) {
      rejectCommand(context, command, "MONUMENT_CLAIMED", `${structureLabel(monumentBaseType)} has already been claimed this Sector Contest`);
      return;
    }
  }

  // A monument component (e.g. IMPERIAL_EXCHANGE_PART_2) is a uniquely-named
  // one-of, not a stackable structure -- a player assembles exactly one of
  // each of the 3 parts before the base monument itself can go up. Without
  // this gate a player could spam the same part type on multiple tiles
  // (each one individually a legal CRYSTAL-slot build) and never actually
  // need the other two.
  if (monumentBaseType && monumentBaseType !== structureType) {
    for (const tile of context.tiles.values()) {
      if (
        tile.economicStructure?.ownerId === command.playerId &&
        tile.economicStructure.type === structureType &&
        (tile.economicStructure.status === "active" || tile.economicStructure.status === "under_construction")
      ) {
        rejectCommand(context, command, "BUILD_INVALID", `${structureLabel(structureType)} already built`);
        return;
      }
    }
  }

  if (spec.kind === "ECONOMIC") {
    const supportTarget = resolveTownSupportTarget(context, command, target, structureType);
    if (!supportTarget) return;
    target = supportTarget;
  }

  if (target.terrain !== "LAND") {
    rejectCommand(context, command, "BUILD_INVALID", "structure requires land tile");
    return;
  }
  if (target.ownerId !== actor.id) return rejectCommand(context, command, "BUILD_INVALID", "tile must be owned");
  // Forts are the one build an AFC takes, and only on the AFC tile itself: every attack on the site fights there.
  const blocker = spec.kind === "FORT" && target.afc ? undefined : landmarkConstructionBlocker(context.tiles, target.x, target.y);
  if (blocker) return rejectCommand(context, command, "BUILD_INVALID", blocker === "AFC" ? "Cannot build inside an AFC footprint" : "Cannot build inside a relic footprint");
  const targetKey = simulationTileKey(target.x, target.y);
  if (!structureShowsOnTile(structureType, {
    ownershipState: target.ownershipState,
    resource: target.resource,
    dockId: target.dockId,
    townPopulationTier: target.town?.populationTier,
    supportedTownCount: context.supportedTownKeysForTile(command.playerId, target.x, target.y).length,
    supportedDockCount: context.supportedDockKeysForTile(command.playerId, target.x, target.y).length
  })) {
    rejectCommand(context, command, "BUILD_INVALID", `${structureLabel(structureType)} cannot be built on this tile`);
    return;
  }
  if ((spec.kind !== "OUTPOST" || structureType === "RELAY_BEACON") && target.ownershipState !== "SETTLED") {
    rejectCommand(context, command, "BUILD_INVALID", "tile must be garrisoned");
    return;
  }
  // Development on a tile is frozen while an attack on it is unresolved (attack-development-hold.ts).
  // After the ownership gate on purpose: before it, BUILD on any coordinate would reveal whether
  // someone is attacking a tile the caller neither owns nor can see.
  if (context.locksByTile.targetLockAt(simulationTileKey(payload.x, payload.y))?.actionType === "ATTACK") {
    rejectCommand(context, command, "BUILD_INVALID", "tile is under attack");
    return;
  }
  // Outposts skip SETTLED above; a FRONTIER target must still be inside
  // *someone's* persistent-border reach (no-op once settled — settled tiles
  // are always already inside the border). This still blocks true
  // leapfrogging onto a tile no one's reach covers at all, but an owned
  // FRONTIER tile currently sitting inside another player's reach (their
  // disk grew to overlap it, or yours retreated) is fair game -- a siege
  // outpost is meant to be pushed into contested/enemy territory, not
  // confined to your own settled core.
  if (target.ownershipState !== "SETTLED" && context.reachBorderOwnerAt(target.x, target.y) === undefined) {
    rejectCommand(context, command, "OUT_OF_REACH", "target is outside your reach");
    return;
  }

  const refineryField = refineryFieldForBuild(context, command, target, structureType, payload.field);
  if (refineryField === null) return;
  const hasTech = (id: string) => actor.techIds.has(id) || installedModules().has(id);
  const buildingFort = spec.kind === "FORT";
  const buildingRelayBeacon = spec.kind === "OUTPOST" && structureType === "RELAY_BEACON";
  let upgrading = false;
  if (spec.kind === "ECONOMIC") {
    const base = upgradeBaseType(structureType);
    upgrading = !!base &&
      target.economicStructure?.ownerId === command.playerId &&
      target.economicStructure.type === base &&
      activeOrInactive(target.economicStructure);
  }
  // A Hydrogarden Plot only ever replaces a standing Farm Plot (never a fresh build).
  const plotUpgrade = structureType === "HYDROGARDEN_PLOT"
    ? farmPlotUpgradeForChoice(target.economicStructure?.ownerId === command.playerId && activeOrInactive(target.economicStructure) ? target.economicStructure.type : undefined, hasTech)
    : undefined;
  if (plotUpgrade && !plotUpgrade.ok) return rejectCommand(context, command, "BUILD_INVALID", plotUpgrade.reason);

  const sameFamilyUpgrade = (spec.kind === "FORT" && target.fort?.ownerId === command.playerId) ||
    (spec.kind === "OUTPOST" && structureType !== "RELAY_BEACON" && target.siegeBattery?.ownerId === command.playerId);
  // A fortification (Palisade or any Fort tier, all in tile.fort) may share a
  // tile with any building -- every economic structure and an Aether Tower --
  // in either build order; only a siege engine excludes it (a fort build
  // ignores economicStructure/observatory, and those builds ignore tile.fort).
  // A Relay Beacon is the one outpost that may share a fortified tile.
  const economicConflict = !!target.economicStructure && !buildingFort;
  const observatoryConflict = !!target.observatory && !buildingFort;
  const fortConflict = !!target.fort && spec.kind === "OUTPOST" && !buildingRelayBeacon;
  if (!upgrading && !sameFamilyUpgrade && (observatoryConflict || target.siegeBattery || economicConflict || fortConflict)) {
    rejectCommand(context, command, "BUILD_INVALID", "tile already has structure");
    return;
  }

  const buildingSiege = spec.kind === "OUTPOST" && !buildingRelayBeacon;
  if (payload.tier !== undefined && !buildingFort && !buildingSiege) return rejectCommand(context, command, "BUILD_INVALID", "tier does not match the structure");
  const fortResolution = buildingFort ? resolveFortBuildTier(structureType, payload.tier, target.fort?.variant, hasTech) : undefined;
  if (fortResolution && !fortResolution.ok) return rejectCommand(context, command, "BUILD_INVALID", fortResolution.reason);
  const fortTier = fortResolution?.tier;
  // A fresh default build steps down to the best tier the player's UMBRITE slots can cover (Siege Battery if a Tower won't fit).
  const siegeTarget = target;
  const siegeResolution = buildingSiege
    ? resolveSiegeBuildTier(payload.tier, target.siegeBattery?.variant, hasTech, (variant) => missingResourceSlotMessage(context, command.playerId, structureType, variant, siegeTarget, spec.tileField) === undefined)
    : undefined;
  if (siegeResolution && !siegeResolution.ok) return rejectCommand(context, command, "BUILD_INVALID", siegeResolution.reason);
  if (context.rejectIfNoDevelopmentSlot(command, "BUILD_INVALID", "development slots are busy")) return;

  let goldCost: number;
  let manpowerCost: number;
  let strategicCost = spec.cost.strategic as StrategicCost | undefined;
  let slotStructureType: SlotStructureType = structureType;
  const siegeTier: SiegeTierInfo | undefined = siegeResolution?.tier;
  if (fortTier) {
    goldCost = Math.max(0, Math.round(fortTier.gold * multiplicativeEffectForPlayer(actor, "fortBuildGoldCostMult")));
    manpowerCost = fortTier.manpower;
    strategicCost = { TITANIUM: fortTier.titanium };
    slotStructureType = fortTier.variant;
  } else if (siegeTier) {
    goldCost = siegeTier.gold;
    manpowerCost = siegeTier.manpower;
    strategicCost = { UMBRITE: siegeTier.umbrite, ...(siegeTier.titanium > 0 ? { TITANIUM: siegeTier.titanium } : {}) };
    slotStructureType = siegeTier.variant;
  } else {
    goldCost = structureBuildGoldCost(structureType, context.ownedStructureCountForPlayer(command.playerId, structureType));
    // structureBuildManpowerCostScaled is a flat pass-through to
    // structureBuildManpowerCost for every type except RELAY_BEACON, whose
    // first RELAY_BEACON_FIRST_TIER_COUNT owned cost a discounted flat rate
    // (structure-costs.ts).
    manpowerCost = structureBuildManpowerCostScaled(structureType, context.ownedStructureCountForPlayer(command.playerId, structureType));
  }
  const fortCharge = fortTier ? fortBuildManpowerCharge(actor, fortTier.variant, target.fort?.variant, manpowerCost) : undefined;
  manpowerCost = fortCharge ? fortCharge.manpower : structureManpowerCostForPlayer(actor, slotStructureType, manpowerCost);
  // A client-dispatched queued build pays from its own dev-queue hold, once (dev-queue-build-release.ts).
  if (context.summaryForPlayer) releaseQueuedBuildReservation(context.summaryForPlayer(actor.id), actor, simulationTileKey(payload.x, payload.y), structureType);
  if (actor.points < goldCost) {
    rejectCommand(context, command, "INSUFFICIENT_GOLD", `insufficient coin for ${structureLabel(structureType)}`);
    return;
  }
  if (actor.manpower < manpowerCost) {
    rejectCommand(context, command, "INSUFFICIENT_MANPOWER", `need ${manpowerCost.toFixed(0)} manpower for ${structureLabel(structureType)}`);
    return;
  }
  if (!hasFreeResourceSlots(context, command, structureType, slotStructureType, target, spec.tileField)) return;
  // Step 5 item 3 (Slice A): hasFreeResourceSlots above is now the ONLY gate
  // for FOOD/TITANIUM/CRYSTAL/UMBRITE at build time -- stripRetiredStockpileCost
  // strips those keys out before spendStrategicCost ever sees them, so the
  // build-time stockpile check/spend is fully retired for them. The stockpile *fields themselves*
  // (production, storage caps, ability/tech spend paths) are untouched here
  // — that's the larger, separate remainder of plan item 4.
  if (!spendStrategicCost(context, actor, command, structureType, stripRetiredStockpileCost(strategicCostForStructure(structureType, strategicCost)))) return;

  actor.points -= goldCost;
  actor.manpower = Math.max(0, actor.manpower - manpowerCost);
  if (fortCharge?.freeFort) {
    (actor.afcCampaign ??= {}).freeFortsUsed = (actor.afcCampaign.freeFortsUsed ?? 0) + 1;
    context.emitEvent({ eventType: "DOMAIN_UPDATE", commandId: command.commandId, playerId: actor.id, payloadJson: JSON.stringify(afcPlayerStatePayload(actor)) });
  }

  // Every structure that costs manpower builds in a flat STRUCTURE_BUILD_MS
  // (structure-costs.ts); a 0-manpower one is instant. RELAY_BEACON's
  // first-tier beacons build instantly (D12) while still paying manpower, so
  // its duration comes from relayBeaconBuildDurationMs, not the cost.
  const structureDurationMs = afcInstantBuild(actor, structureType) ? 0 : structureType === "RELAY_BEACON"
    ? relayBeaconBuildDurationMs(context.ownedStructureCountForPlayer(command.playerId, structureType))
    : structureBuildDurationMsForManpowerCost(fortCharge?.freeFort ? 1 : manpowerCost); // a free Fort still takes the normal build time
  // Shared with the client's build menus (structureBuildSpeedEffectKey) so
  // the time a menu shows is the time this stamps.
  const speedEffectKey = structureBuildSpeedEffectKey(structureType);
  const speed = multiplicativeEffectForPlayer(actor, "structureBuildSpeedMult") *
    (speedEffectKey ? multiplicativeEffectForPlayer(actor, speedEffectKey) : 1);
  const buildMs = structureDurationMs > 0 ? buildDurationWithSpeedMult(structureDurationMs, speed) : 0;
  const startedAt = context.now();
  const completesAt = startedAt + buildMs;
  const isSiegeFamily = spec.kind === "OUTPOST" && structureType !== "RELAY_BEACON";
  const isEcoStruct = spec.kind === "ECONOMIC" || structureType === "RELAY_BEACON";
  let resolvedVariant: string | undefined;
  if (fortTier) {
    resolvedVariant = fortTier.variant;
  } else if (isSiegeFamily) {
    resolvedVariant = siegeTier?.variant;
  }

  // A fort upgrade leaves the current fort standing (and defending) until the
  // new tier completes, so its identity carries over onto the construction.
  const standingFort = fortTier && target.fort && defendingFortVariant(target.fort) ? target.fort : undefined;
  const startedTile = {
    ...target,
    [spec.tileField]: {
      ownerId: command.playerId,
      status: "under_construction",
      ...(resolvedVariant ? { variant: resolvedVariant } : {}),
      ...(isEcoStruct ? { type: structureType } : {}),
      ...(refineryField ? { refineryField } : {}),
      ...(plotUpgrade && target.economicStructure?.activatedAt !== undefined ? { activatedAt: target.economicStructure.activatedAt } : {}),
      ...(fortCharge?.freeFort ? { freeFort: true } : {}),
      ...(standingFort
        ? {
            upgradingFrom: defendingFortVariant(standingFort),
            ...(standingFort.activatedAt !== undefined ? { activatedAt: standingFort.activatedAt } : {}),
            ...(standingFort.disabledUntil !== undefined ? { disabledUntil: standingFort.disabledUntil } : {})
          }
        : {}),
      startedAt,
      completesAt
    }
  } as DomainTileState;

  context.replaceTileState(targetKey, startedTile);
  context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: command.commandId, playerId: command.playerId, tileDeltas: [context.tileDeltaFromState(startedTile)] });
  context.emitPlayerStateUpdate(command);
  // Announce the moment ground actually breaks on a monument, not just when
  // the player queues the intent -- that's when construction on the first
  // of its 3 parts (PART_1) transitions to under_construction, above. Every
  // human player hears about it (mirrors announceMonumentClaim's "everyone
  // hears about it" §16 pattern), so rivals know a race for that monument
  // type has started.
  if (monumentBaseType && monumentBaseType !== structureType && monumentPartTypesForBaseType(monumentBaseType)[0] === structureType) {
    announceMonumentConstructionStarted(context, monumentBaseType, command.playerId, target.x, target.y);
  }
  scheduleStructureCompletion(context, { tileKey: targetKey, ownerId: command.playerId, field: spec.tileField, structureType, commandId: command.commandId, completesAt });
}

// completeStructureBuild lives in runtime-structure-build-completion.ts (500-
// line budget extraction) — re-exported here so existing importers of this
// module keep working unchanged.
export { completeStructureBuild } from "./runtime-structure-build-completion.js";
