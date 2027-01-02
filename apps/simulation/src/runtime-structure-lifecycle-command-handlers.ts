import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import {
  fortRemovalDurationMs,
  musterMarchDistanceTiles,
  musterMarchTooFarAdvice,
  siegeBatteryRemovalDurationMs,
  structureRemovalDurationMs,
  type BuildableStructureType
} from "@border-empires/shared";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import { withResourceCleared } from "./salvage-tribute/salvage-field-clear.js";
import {
  parseClearMusterPayload,
  parseSetMusterPayload,
  parseStructureTilePayload
} from "./runtime-command-parsers.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import { standingFortAfterLostUpgrade } from "./fort-upgrade-standing.js";
import type { RuntimeStructureCommandContext } from "./runtime-structure-command-handlers.js";
import { playerMusterFlagLimit } from "./runtime-muster-tick/muster-auto-fire-shared.js";
import { fittedCapLevelField } from "./runtime-muster-cap-upgrade-command.js";
import { creditManpower } from "./runtime-manpower-ceiling.js";
import { moveArmy } from "./regiments/regiment-army-move.js";
import { returnFlagToHouse } from "./regiments/flag-regiments-home.js";
import { isAlliedOrTruced } from "./runtime-player-factory.js";
import { rejectIfMusterBesieged } from "./muster-siege-guard/muster-siege-guard.js";
import { isSimulationMusterGround } from "./muster-allied-ground/muster-allied-ground.js";
import type { SimulationTileWireDelta } from "./runtime-types.js";

function rejectCommand(
  context: RuntimeStructureCommandContext,
  command: CommandEnvelope,
  code: string,
  message: string
): void {
  context.emitEvent({
    eventType: "COMMAND_REJECTED",
    commandId: command.commandId,
    playerId: command.playerId,
    code,
    message
  });
}

// Every handler in this file is "instant" (no combat lock, no async
// accept-then-resolve lifecycle) — success is fully determined by the time
// the handler returns. Without this, persistCommandStatus has no event to
// key off on the success path (only TILE_DELTA_BATCH is emitted), so the
// command's persisted status stays QUEUED forever: confirmed root cause of
// 5000+ permanently-QUEUED SET_MUSTER commands in production, re-recovered
// and re-queued on every restart. REMOVE_STRUCTURE resolves its ORIGINAL
// command here too (at dispatch, not at completeStructureRemoval) — the
// actual multi-minute completion is tracked independently via completesAt
// on the tile and re-scheduled on boot recovery, not via command replay, so
// there is no need to keep the original command non-terminal until then.
function resolveCommand(context: RuntimeStructureCommandContext, command: CommandEnvelope): void {
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
}

export {
  applyStructureCancelRefund,
  economicOrObservatoryCancelRefund,
  fortCancelRefund,
  siegeBatteryCancelRefund,
  type StructureCancelRefund
} from "./runtime-structure-cancel-refund.js";
import { applyStructureCancelRefund, economicOrObservatoryCancelRefund, fortCancelRefund, returnFreeFortAllowance, siegeBatteryCancelRefund } from "./runtime-structure-cancel-refund.js";
import { farmPlotAfterCancelledUpgrade } from "./farm-plot/farm-plot.js";
import { keptAwaitingOrders, musterOrderFields } from "./muster-order-fields/muster-order-fields.js";

export function cancelActiveOutpostAttackLocks(context: RuntimeStructureCommandContext, playerId: string, originKey: string): string[] {
  const cancelled: string[] = [];
  for (const lock of context.locksByTile.originLocksAt(originKey)) {
    if (lock.playerId !== playerId || lock.actionType !== "ATTACK") continue;
    context.locksByTile.removeLock(lock);
    context.locksByCommandId.delete(lock.commandId);
    cancelled.push(lock.commandId);
  }
  return cancelled;
}

export function handleSetMusterCommand(context: RuntimeStructureCommandContext, command: CommandEnvelope): void {
  const actor = context.players.get(command.playerId);
  const payload = parseSetMusterPayload(command.payloadJson);
  if (!actor || !payload) {
    rejectCommand(context, command, "BAD_COMMAND", "invalid command payload");
    return;
  }
  const targetKey = simulationTileKey(payload.x, payload.y);
  const target = context.tiles.get(targetKey);
  if (!target || !isSimulationMusterGround(context.tiles, actor, target)) {
    rejectCommand(context, command, "MUSTER_INVALID", "your land, or an ally's land connected to yours, required to muster");
    return;
  }
  // An ally's flag on this tile (or yours on an ally's) belongs to its raiser alone.
  if (target.muster && target.muster.ownerId !== command.playerId) {
    rejectCommand(context, command, "MUSTER_INVALID", "another House's muster flag already stands here");
    return;
  }
  if (payload.mode !== "HOLD" && target.muster && rejectIfMusterBesieged(context.locksByTile, command, targetKey, (c, code, message) => rejectCommand(context, c, code, message))) return;
  if (payload.mode === "MARCH") {
    if (payload.targetX === payload.x && payload.targetY === payload.y) {
      rejectCommand(context, command, "MUSTER_INVALID", "march target must differ from the flag tile");
      return;
    }
    const marchTarget = context.tiles.get(simulationTileKey(payload.targetX!, payload.targetY!));
    // Any terrain: unexplored targets may be impassable; maybeMarchFire stops short.
    if (!marchTarget) {
      rejectCommand(context, command, "MUSTER_INVALID", "march target must be on the map");
      return;
    }
    // To your own land a flag of regiments moves there, however far (regiments/regiment-army-move.ts).
    const armyMove = moveArmy(context, actor, target, marchTarget, command.commandId);
    if (armyMove === "moved") {
      context.emitPlayerStateUpdate(command);
      resolveCommand(context, command);
      return;
    }
    if (armyMove !== "not-a-move") {
      rejectCommand(context, command, armyMove.code, armyMove.message);
      return;
    }
    // The client checks this first and shows the same text as plain advice, so
    // this rejection is the backstop for a stale/modified client.
    const tooFarAdvice = musterMarchTooFarAdvice(musterMarchDistanceTiles(payload.x, payload.y, payload.targetX!, payload.targetY!));
    if (tooFarAdvice) {
      rejectCommand(context, command, "MUSTER_MARCH_TOO_FAR", tooFarAdvice);
      return;
    }
  }
  const isNewMuster = target.muster?.ownerId !== command.playerId;
  const orders = musterOrderFields(payload, isNewMuster ? undefined : target.muster, command.playerId, (id) => context.players.has(id) && !isAlliedOrTruced(actor, id));
  if (!orders.ok) {
    rejectCommand(context, command, "MUSTER_INVALID", orders.reason);
    return;
  }
  if (isNewMuster) {
    const musterLimit = playerMusterFlagLimit(actor);
    const activeMusters = context.musterTilesByOwner.get(command.playerId)?.size ?? 0;
    if (activeMusters >= musterLimit) {
      rejectCommand(context, command, "MUSTER_LIMIT", `max ${musterLimit} muster tiles per player`);
      return;
    }
  }
  const now = context.now();
  const updatedTile: DomainTileState = {
    ...target,
    muster: {
      ownerId: command.playerId,
      ...(!isNewMuster && target.muster?.momentum ? { momentum: target.muster.momentum } : {}),
      amount: isNewMuster ? 0 : target.muster!.amount,
      // New orders never dissolve the regiments standing on the flag (playtest 2026-12-27).
      ...(!isNewMuster && target.muster?.regiments ? { regiments: target.muster.regiments } : {}),
      ...(!isNewMuster && target.muster?.keepRegiments !== undefined ? { keepRegiments: target.muster.keepRegiments } : {}),
      // New orders don't cut an army's regrouping short (regiments/regiment-march-move.ts).
      ...(!isNewMuster && (target.muster?.regroupUntil ?? 0) > now ? { regroupUntil: target.muster!.regroupUntil } : {}),
      mode: payload.mode,
      ...(typeof payload.targetX === "number" ? { targetX: payload.targetX } : {}),
      ...(typeof payload.targetY === "number" ? { targetY: payload.targetY } : {}),
      // docs/replenishment-update-plan.md D6: a SET_MUSTER without
      // commitManpower keeps whatever was already set on this flag (e.g.
      // re-arming MARCH with a new target shouldn't silently reset the
      // player's chosen commitment) -- only an explicit new value overwrites it.
      ...(typeof payload.commitManpower === "number"
        ? { commitManpower: payload.commitManpower }
        : target.muster?.commitManpower != null
          ? { commitManpower: target.muster.commitManpower }
          : {}),
      // Keep earlier Expand Capacity presses across a mode change, and expand
      // further so a newly chosen commitment fits on the flag at all.
      ...fittedCapLevelField(context.playerManpowerCap(actor), isNewMuster ? undefined : target.muster?.capLevel, payload.commitManpower),
      ...orders.fields,
      ...(isNewMuster ? {} : keptAwaitingOrders(payload, target.muster)),
      setAt: isNewMuster ? now : (target.muster!.setAt ?? now),
      updatedAt: now
    }
  };
  context.replaceTileState(targetKey, updatedTile, command.commandId);
  // Belt-and-suspenders: replaceTileState already indexes this via
  // refreshRuntimeTileIndexesForChange's diff against the *previous* tile,
  // but that diff only fires on an ownerId transition (undefined -> playerId).
  // A muster tile that fell out of the index by any other means (e.g. a
  // boot/snapshot-hydration gap) would silently never get its inflow ticked
  // again — tickMuster and tickWatchedMusterTiles both iterate
  // musterTilesByOwner, not context.tiles, so a flag missing from this index
  // is invisible to both, no matter how much manpower or headroom it has.
  // Enforce membership explicitly here so SET_MUSTER is self-healing instead
  // of trusting the index to already agree with the tile it just wrote.
  let musterTileSet = context.musterTilesByOwner.get(command.playerId);
  if (!musterTileSet) {
    musterTileSet = new Set<string>();
    context.musterTilesByOwner.set(command.playerId, musterTileSet);
  }
  musterTileSet.add(targetKey);
  context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: command.commandId, playerId: command.playerId, tileDeltas: [context.tileDeltaFromState(updatedTile)] });
  // Broadcast stripped muster presence to all players so enemies see the flag.
  context.emitEvent({
    eventType: "TILE_DELTA_BATCH",
    commandId: `${command.commandId}:bc`,
    playerId: "__broadcast__",
    tileDeltas: [{ x: updatedTile.x, y: updatedTile.y, ownerId: updatedTile.ownerId, ownershipState: updatedTile.ownershipState, musterJson: JSON.stringify({ ownerId: command.playerId, mode: payload.mode, amount: 0, updatedAt: now, glimpse: true }) }]
  });
  context.emitPlayerStateUpdate(command);
  resolveCommand(context, command);
}

export function handleClearMusterCommand(context: RuntimeStructureCommandContext, command: CommandEnvelope): void {
  const actor = context.players.get(command.playerId);
  const payload = parseClearMusterPayload(command.payloadJson);
  if (!actor || !payload) {
    rejectCommand(context, command, "BAD_COMMAND", "invalid command payload");
    return;
  }
  const targetKey = simulationTileKey(payload.x, payload.y);
  const target = context.tiles.get(targetKey);
  // The flag's raiser clears it; the land's owner may also send an ally's flag
  // home (its troops go back to the raiser), so it can't block their own tile.
  const flagOwner = target?.muster ? context.players.get(target.muster.ownerId) : undefined;
  if (!target?.muster || !flagOwner || (flagOwner.id !== command.playerId && target.ownerId !== command.playerId)) {
    rejectCommand(context, command, "MUSTER_INVALID", "no muster flag of yours, or on your land, on this tile");
    return;
  }
  if (rejectIfMusterBesieged(context.locksByTile, command, targetKey, (c, code, message) => rejectCommand(context, c, code, message))) return;
  // A flag on an ally's land stakes that tile on every attack it launches
  // (launchTileStakeHolder): it stays until the fight resolves, so neither
  // side can lift it mid-fight to dodge losing the tile.
  // So does a flag of regiments on your own land: they would walk home whole and the attack's losses miss them
  // (review 2026-12-25). Send Home is refused the same way (regiments-runtime.ts).
  const stakes = target.ownerId !== flagOwner.id || Boolean(target.muster.regiments?.length);
  if (stakes && context.locksByTile.originLocksAt(targetKey).some((lock) => lock.playerId === flagOwner.id)) {
    rejectCommand(context, command, "MUSTER_IN_FIGHT", "this flag's attack is still being fought; send it home once it resolves");
    return;
  }
  // The flag's regiments walk home at their strength; only the rest goes back to the pool.
  returnFlagToHouse(flagOwner, target.muster, target.x, target.y, context.now(), (p, amount) => creditManpower(p, amount, context.playerManpowerCap(p)));
  const updatedTile: DomainTileState = { ...target, muster: undefined };
  context.replaceTileState(targetKey, updatedTile, command.commandId);
  for (const playerId of new Set([command.playerId, flagOwner.id])) {
    // Forced: the flag's owner may not see the tile (an ally's land it lost sight of).
    const cleared: SimulationTileWireDelta = { ...context.tileDeltaFromState(updatedTile), musterJson: "", forceVisibleForPlayerId: playerId };
    context.emitEvent({
      eventType: "TILE_DELTA_BATCH",
      commandId: playerId === command.playerId ? command.commandId : `${command.commandId}:flag-owner`,
      playerId,
      tileDeltas: [cleared]
    });
  }
  if (flagOwner.id !== command.playerId) context.emitPlayerStateUpdate(command, flagOwner.id);
  // Broadcast muster clear to all players so enemies see the flag removed.
  context.emitEvent({
    eventType: "TILE_DELTA_BATCH",
    commandId: `${command.commandId}:bc`,
    playerId: "__broadcast__",
    tileDeltas: [{ x: updatedTile.x, y: updatedTile.y, ownerId: updatedTile.ownerId, ownershipState: updatedTile.ownershipState, musterJson: "" }]
  });
  context.emitPlayerStateUpdate(command);
  resolveCommand(context, command);
}

export function handleCancelFortBuildCommand(context: RuntimeStructureCommandContext, command: CommandEnvelope): void {
  const actor = context.players.get(command.playerId);
  const payload = parseStructureTilePayload(command.payloadJson);
  if (!actor || !payload) {
    rejectCommand(context, command, "BAD_COMMAND", "invalid command payload");
    return;
  }
  const targetKey = simulationTileKey(payload.x, payload.y);
  const target = context.tiles.get(targetKey);
  if (!target?.fort || target.fort.ownerId !== command.playerId || target.fort.status !== "under_construction") {
    rejectCommand(context, command, "FORT_CANCEL_INVALID", "no fort under construction on tile");
    return;
  }
  applyStructureCancelRefund(context, actor, fortCancelRefund(actor, target.fort.variant, target.fort.freeFort));
  returnFreeFortAllowance(context, actor, target.fort.freeFort, command.commandId);
  const updatedTile: DomainTileState = { ...target, fort: standingFortAfterLostUpgrade(target.fort) };
  context.replaceTileState(targetKey, updatedTile);
  context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: command.commandId, playerId: command.playerId, tileDeltas: [context.tileDeltaFromState(updatedTile)] });
  context.emitPlayerStateUpdate(command);
  resolveCommand(context, command);
}

export function handleCancelStructureBuildCommand(context: RuntimeStructureCommandContext, command: CommandEnvelope): void {
  const actor = context.players.get(command.playerId);
  const payload = parseStructureTilePayload(command.payloadJson);
  if (!actor || !payload) {
    rejectCommand(context, command, "BAD_COMMAND", "invalid command payload");
    return;
  }
  const targetKey = simulationTileKey(payload.x, payload.y);
  const target = context.tiles.get(targetKey);
  if (!target) {
    rejectCommand(context, command, "STRUCTURE_CANCEL_INVALID", "no removable structure action on tile");
    return;
  }
  const updatedTile = cancelStructureActionTile(context, actor, target, command.playerId);
  if (!updatedTile) {
    rejectCommand(context, command, "STRUCTURE_CANCEL_INVALID", "no removable structure action on tile");
    return;
  }
  context.replaceTileState(targetKey, updatedTile);
  context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: command.commandId, playerId: command.playerId, tileDeltas: [context.tileDeltaFromState(updatedTile)] });
  context.emitPlayerStateUpdate(command);
  resolveCommand(context, command);
}

function cancelStructureActionTile(
  context: RuntimeStructureCommandContext,
  actor: DomainPlayer,
  target: DomainTileState,
  playerId: string
): DomainTileState | undefined {
  if (target.fort?.ownerId === playerId && (target.fort.status === "under_construction" || target.fort.status === "removing")) {
    if (target.fort.status === "under_construction") { applyStructureCancelRefund(context, actor, fortCancelRefund(actor, target.fort.variant, target.fort.freeFort)); returnFreeFortAllowance(context, actor, target.fort.freeFort, `cancel-fort:${playerId}`); }
    return {
      ...target,
      fort: target.fort.status === "under_construction"
        ? standingFortAfterLostUpgrade(target.fort)
        : { ...target.fort, status: target.fort.previousStatus ?? "active", previousStatus: undefined, completesAt: undefined, startedAt: undefined }
    };
  }
  if (target.observatory?.ownerId === playerId && (target.observatory.status === "under_construction" || target.observatory.status === "removing")) {
    if (target.observatory.status === "under_construction") {
      applyStructureCancelRefund(context, actor, economicOrObservatoryCancelRefund(context, playerId, "OBSERVATORY"));
    }
    return {
      ...target,
      observatory: target.observatory.status === "under_construction"
        ? undefined
        : { ...target.observatory, status: target.observatory.previousStatus ?? "active", previousStatus: undefined, completesAt: undefined, startedAt: undefined }
    };
  }
  if (target.siegeBattery?.ownerId === playerId && (target.siegeBattery.status === "under_construction" || target.siegeBattery.status === "removing")) {
    if (target.siegeBattery.status === "under_construction") {
      applyStructureCancelRefund(context, actor, siegeBatteryCancelRefund(actor, target.siegeBattery.variant));
    }
    return {
      ...target,
      siegeBattery: target.siegeBattery.status === "under_construction"
        ? undefined
        : { ...target.siegeBattery, status: target.siegeBattery.previousStatus ?? "active", previousStatus: undefined, completesAt: undefined, startedAt: undefined }
    };
  }
  if (target.economicStructure?.ownerId === playerId && (target.economicStructure.status === "under_construction" || target.economicStructure.status === "removing")) {
    if (target.economicStructure.status === "under_construction") {
      applyStructureCancelRefund(
        context,
        actor,
        economicOrObservatoryCancelRefund(context, playerId, target.economicStructure.type as BuildableStructureType)
      );
    }
    return {
      ...target,
      economicStructure: target.economicStructure.status === "under_construction"
        // A cancelled Hydrogarden Plot upgrade leaves the Farm Plot it was replacing standing.
        ? target.economicStructure.type === "HYDROGARDEN_PLOT" ? farmPlotAfterCancelledUpgrade(target.economicStructure) : undefined
        : { ...target.economicStructure, status: target.economicStructure.previousStatus ?? "inactive", previousStatus: undefined, completesAt: undefined, startedAt: undefined }
    };
  }
  return undefined;
}

export function handleRemoveStructureCommand(context: RuntimeStructureCommandContext, command: CommandEnvelope): void {
  const actor = context.players.get(command.playerId);
  const payload = parseStructureTilePayload(command.payloadJson);
  if (!actor || !payload) {
    rejectCommand(context, command, "BAD_COMMAND", "invalid command payload");
    return;
  }
  const targetKey = simulationTileKey(payload.x, payload.y);
  const target = context.tiles.get(targetKey);
  if (!target || target.terrain !== "LAND" || target.ownerId !== command.playerId || target.ownershipState !== "SETTLED") {
    rejectCommand(context, command, "STRUCTURE_REMOVE_INVALID", "structure requires a garrisoned owned tile");
    return;
  }
  const fort = target.fort?.ownerId === command.playerId ? target.fort : undefined;
  // Watchtower Engine's observatory isn't a built structure — nothing to
  // demolish, it comes and goes with the wonder tile's ownership.
  const observatory =
    target.observatory?.ownerId === command.playerId && target.naturalWonder?.type !== "WATCHTOWER_ENGINE"
      ? target.observatory
      : undefined;
  const siegeBattery = target.siegeBattery?.ownerId === command.playerId ? target.siegeBattery : undefined;
  const economicStructure = target.economicStructure?.ownerId === command.playerId ? target.economicStructure : undefined;
  const ownedStructure = fort ?? observatory ?? siegeBattery ?? economicStructure;
  if (!ownedStructure) {
    rejectCommand(context, command, "STRUCTURE_REMOVE_INVALID", "no owned structure on tile");
    return;
  }
  if (ownedStructure.status === "under_construction") {
    rejectCommand(context, command, "STRUCTURE_REMOVE_INVALID", "cancel construction instead");
    return;
  }
  if (ownedStructure.status === "removing") {
    rejectCommand(context, command, "STRUCTURE_REMOVE_INVALID", "structure is already being removed");
    return;
  }
  if (context.rejectIfNoDevelopmentSlot(command, "STRUCTURE_REMOVE_INVALID", "development slots are busy")) return;

  const now = context.now();
  let removeDurationMs: number;
  let updatedTile: DomainTileState;
  // Removal takes the flat STRUCTURE_REMOVAL_MS (structureRemovalDurationMs*,
  // shared/structure-costs), priced off the full non-discounted Relay Beacon
  // cost so it is never instant; the client's optimistic removal predicts the
  // same window.
  if (fort) {
    removeDurationMs = fortRemovalDurationMs(fort.variant);
    updatedTile = { ...target, fort: { ...fort, status: "removing", previousStatus: "active", startedAt: now, completesAt: now + removeDurationMs } };
  } else if (observatory) {
    removeDurationMs = structureRemovalDurationMs("OBSERVATORY");
    updatedTile = { ...target, observatory: { ...observatory, status: "removing", previousStatus: observatory.status === "inactive" ? "inactive" : "active", startedAt: now, completesAt: now + removeDurationMs } };
  } else if (siegeBattery) {
    removeDurationMs = siegeBatteryRemovalDurationMs(siegeBattery.variant);
    updatedTile = { ...target, siegeBattery: { ...siegeBattery, status: "removing", previousStatus: "active", startedAt: now, completesAt: now + removeDurationMs } };
  } else {
    const structure = economicStructure!;
    removeDurationMs = structureRemovalDurationMs(structure.type);
    updatedTile = { ...target, economicStructure: { ...structure, status: "removing", previousStatus: structure.status === "inactive" ? "inactive" : "active", startedAt: now, completesAt: now + removeDurationMs } };
  }
  context.replaceTileState(targetKey, updatedTile);
  context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: command.commandId, playerId: command.playerId, tileDeltas: [context.tileDeltaFromState(updatedTile)] });
  context.emitPlayerStateUpdate(command);
  resolveCommand(context, command);
  context.scheduleAfter(removeDurationMs, () => context.completeStructureRemoval(targetKey, command.playerId, command.commandId));
}

export function completeStructureRemoval(context: RuntimeStructureCommandContext, targetKey: string, ownerId: string, commandId: string): void {
  const latest = context.tiles.get(targetKey);
  if (!latest || latest.ownerId !== ownerId) return;
  let completedTile: DomainTileState | undefined;
  if (latest.fort?.ownerId === ownerId && latest.fort.status === "removing") {
    completedTile = { ...latest, fort: undefined };
  } else if (latest.observatory?.ownerId === ownerId && latest.observatory.status === "removing") {
    completedTile = { ...latest, observatory: undefined };
  } else if (latest.siegeBattery?.ownerId === ownerId && latest.siegeBattery.status === "removing") {
    completedTile = { ...latest, siegeBattery: undefined };
  } else if (latest.economicStructure?.ownerId === ownerId && latest.economicStructure.status === "removing") {
    // Dismantling a partly stripped salvage field ruins it, so a rebuild can't restore its loads.
    const stripped = latest.economicStructure.type === "RECLAMATION_WORKS" && (latest.economicStructure.salvageLoadsShipped ?? 0) > 0;
    completedTile = { ...latest, economicStructure: undefined, ...(stripped ? { resource: undefined } : {}) };
  }
  if (!completedTile) return;
  context.replaceTileState(targetKey, completedTile);
  const delta = context.tileDeltaFromState(completedTile);
  const resourceCleared = Boolean(latest.resource) && !completedTile.resource;
  context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId: ownerId, tileDeltas: [resourceCleared ? withResourceCleared(delta) : delta] });
  context.emitPlayerStateUpdate({ commandId, playerId: ownerId });
  // A removed Relay Beacon's vision bonus is dropped by reconcileOutpostVisionBonus
  // via the replaceTileState call above — runtime-outpost-vision.ts.
  // Same timer-completion flush requirement as completeStructureBuild: this
  // runs off scheduleAfter, not queueCommandForProcessing, so the border
  // contraction from deactivating a reach anchor must be flushed explicitly.
  context.flushReachUpdates(`reach-update:${commandId}`);
}

export function handleCancelSiegeBatteryBuildCommand(context: RuntimeStructureCommandContext, command: CommandEnvelope): void {
  const actor = context.players.get(command.playerId);
  const payload = parseStructureTilePayload(command.payloadJson);
  if (!actor || !payload) {
    rejectCommand(context, command, "BAD_COMMAND", "invalid command payload");
    return;
  }
  const targetKey = simulationTileKey(payload.x, payload.y);
  const target = context.tiles.get(targetKey);
  if (!target?.siegeBattery || target.siegeBattery.ownerId !== command.playerId || target.siegeBattery.status !== "under_construction") {
    rejectCommand(context, command, "SIEGE_BATTERY_CANCEL_INVALID", "no siege battery under construction on tile");
    return;
  }
  applyStructureCancelRefund(context, actor, siegeBatteryCancelRefund(actor, target.siegeBattery.variant));
  const updatedTile: DomainTileState = { ...target, siegeBattery: undefined };
  context.replaceTileState(targetKey, updatedTile);
  context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: command.commandId, playerId: command.playerId, tileDeltas: [context.tileDeltaFromState(updatedTile)] });
  context.emitPlayerStateUpdate(command);
  resolveCommand(context, command);
}
