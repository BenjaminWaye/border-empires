// Dev-queue (server-durable) command handlers -- extracted out of runtime.ts
// (which is already over the repo's per-file line cap) following the same
// context-object pattern as runtime-structure-command-handlers.ts and
// runtime-frontier-command.ts. See runtime-dev-queue.ts for the pure
// enqueue/cancel/move-to-front array ops this delegates to, and
// runtime-dev-queue-build-reservation.ts for the MP/slot reservation logic
// a BUILD entry now holds while queued (§ queued-buildings-mp-reimbursement).
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import { DEV_QUEUE_NO_SLOT_YET } from "@border-empires/shared";
import {
  devQueueCancel,
  devQueueEnqueue,
  devQueueFieldOf,
  devQueueEntryForTileKey,
  devQueueMoveToFront,
  parseDevQueueEnqueuePayload,
  parseDevQueueTileKeyPayload
} from "./runtime-dev-queue.js";
import { reservedSlotDemandForQueue, type RuntimeDevQueueReservationContext } from "./runtime-dev-queue-build-reservation.js";
import type { PlayerRuntimeSummary, ServerDevQueueEntry } from "./player-runtime-summary.js";
import { reserveAwaitingSettleManpower } from "./runtime-dev-queue-settle-manpower-wait.js";

export type RuntimeDevQueueCommandContext = RuntimeDevQueueReservationContext & {
  summaryForPlayer: (playerId: string) => PlayerRuntimeSummary;
  now: () => number;
  emitEvent: (event: SimulationEvent) => void;
  // Pushes a live PLAYER_UPDATE for this player -- keeps the gateway's
  // per-player subscribe-snapshot cache in sync with devQueue (and, since
  // this queue reserves manpower up front, with the player's manpower too)
  // between reconnects. COMMAND_RESOLVED only marks the durable command
  // resolved and never touches that cache. Same root cause and fix as the
  // waypoint queue's identical bug -- see runtime-waypoint-queue-command-
  // handlers.ts's matching field for the full mechanism writeup.
  emitPlayerStateUpdate: (command: Pick<CommandEnvelope, "commandId" | "playerId">) => void;
  rejectCommand: (command: Pick<CommandEnvelope, "commandId" | "playerId">, code: string, message: string) => void;
  hasAvailableDevelopmentSlot: (playerId: string) => boolean;
  // True while this player currently has a live gateway subscription -- a
  // direct isPlayerSubscribed check (see prepare-and-join-player.ts /
  // simulation-service.ts's subscriptionRegistry), not the waypoint queue's
  // WaypointDrainScheduler grace-period gate: that scheduler only advances
  // its "offline long enough" state via a periodic tick
  // (tickWaypointDrain), but this queue's drain has no periodic tick of its
  // own -- it only runs from sparse, event-driven callsites (slot-free,
  // enqueue, claim continuation), so a grace period timed off "elapsed
  // since first observed" could never actually elapse: the first-ever check
  // for a given player always sees zero elapsed time. A live subscription
  // check has no such history dependency. A `true` result means an active
  // client already owns this queue and the server drain must stand down.
  // Without this gate the server drained unconditionally on every slot-free
  // event in parallel with an online client's own processDevelopmentQueue
  // tick, producing a race where both sides dispatch the same queued entry
  // and the loser gets a BUILD_INVALID "tile already has structure"
  // rejection. The brief window around an actual reconnect (subscription
  // flips true/false a moment before the client's own state catches up) is
  // already tolerated client-side: see isQueuedDevelopmentActionStillValid
  // and its INIT-time reconciliation in client-network-init-message.ts.
  isPlayerOnline: (playerId: string) => boolean;
  /** True while an unresolved ATTACK targets the tile (attack-development-hold.ts). Optional so existing fixtures stay valid. */
  isTileUnderAttack?: (tileKey: string) => boolean;
  nextDrainCommandId: (playerId: string, tileKey: string) => string;
  dispatchSettle: (command: CommandEnvelope) => void;
  dispatchBuild: (command: CommandEnvelope) => void;
  dispatchRemoveStructure: (command: CommandEnvelope) => void;
};

/** True for a BUILD entry that reserves MP/a slot -- REMOVE_STRUCTURE never does (removal frees a slot, it doesn't consume one). SETTLE reserves MP too, via a separate path below, since it has no slot requirements. */
function isReservableBuildEntry(kind: ServerDevQueueEntry["kind"], structureType: string | undefined): structureType is string {
  return kind === "BUILD" && !!structureType && structureType !== "REMOVE_STRUCTURE";
}

function refundEntryReservation(context: Pick<RuntimeDevQueueCommandContext, "refundManpowerReservation">, playerId: string, entry: ServerDevQueueEntry | undefined): void {
  if (entry?.reservedManpower) context.refundManpowerReservation(playerId, entry.reservedManpower, entry.reservedOverflow);
}

export const handleDevQueueEnqueueCommand = (context: RuntimeDevQueueCommandContext, command: CommandEnvelope): void => {
  const payload = parseDevQueueEnqueuePayload(command.payloadJson);
  if (!payload) { context.rejectCommand(command, "BAD_COMMAND", "invalid command payload"); return; }
  const summary = context.summaryForPlayer(command.playerId);
  if (summary.devQueue.some((e) => e.tileKey === payload.tileKey)) {
    context.rejectCommand(command, "DEV_QUEUE_FULL", "dev queue is full or already contains this tile");
    return;
  }

  let reservedManpower: number | undefined;
  let reservedOverflow = 0;
  let reservedSlotRequirements: ServerDevQueueEntry["reservedSlotRequirements"];
  let awaitingManpower = false;
  if (isReservableBuildEntry(payload.kind, payload.structureType)) {
    const extraSlotDemand = reservedSlotDemandForQueue(summary.devQueue);
    const reservation = context.estimateBuildReservation(command.playerId, payload.structureType, payload.x, payload.y, extraSlotDemand, payload.tier);
    // Its own code: an online client keeps the entry and sends the build when a slot frees, so nothing has failed yet.
    if (!reservation.ok) { context.rejectCommand(command, reservation.code === "INSUFFICIENT_SLOT" ? DEV_QUEUE_NO_SLOT_YET : reservation.code, reservation.message); return; }
    reservedOverflow = context.applyManpowerReservation(command.playerId, reservation.manpowerCost);
    reservedManpower = reservation.manpowerCost;
    reservedSlotRequirements = reservation.slotRequirements;
  } else if (payload.kind === "SETTLE") {
    const reservation = context.estimateSettleReservation(command.playerId);
    if (reservation.ok) {
      reservedOverflow = context.applyManpowerReservation(command.playerId, reservation.manpowerCost);
      reservedManpower = reservation.manpowerCost;
    } else if (reservation.code === "INSUFFICIENT_MANPOWER") {
      // Queued anyway: it waits for a refill batch (runtime-dev-queue-settle-manpower-wait.ts).
      awaitingManpower = true;
    } else { context.rejectCommand(command, reservation.code, reservation.message); return; }
  }

  // From here the manpower is already debited but not yet owed by anything in
  // the queue -- so every exit out of this section, including an unexpected
  // throw, has to hand it back. Losing a player's manpower to a transient
  // error is never acceptable; double-refunding is prevented by clearing the
  // local `reservedManpower` the moment the entry takes ownership of it.
  let unownedReservation = reservedManpower;
  try {
    const { queue, accepted } = devQueueEnqueue(
      summary.devQueue,
      { ...payload, ...(reservedManpower ? { reservedManpower } : {}), ...(reservedOverflow ? { reservedOverflow } : {}), ...(reservedSlotRequirements ? { reservedSlotRequirements } : {}), ...(awaitingManpower ? { awaitingManpower: true as const } : {}) },
      context.now()
    );
    if (!accepted) {
      context.rejectCommand(command, "DEV_QUEUE_FULL", "dev queue is full or already contains this tile");
      return;
    }
    summary.devQueue = queue;
    unownedReservation = undefined; // the queued entry now carries the refund obligation
    context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
    context.emitPlayerStateUpdate(command);
  } finally {
    if (unownedReservation) context.refundManpowerReservation(command.playerId, unownedReservation, reservedOverflow);
  }
  // Drained outside the try: by here the reservation is owned by the queue
  // entry, and tryDrainDevQueue does its own refund-before-dispatch.
  tryDrainDevQueue(context, command.playerId);
};

export const handleDevQueueCancelCommand = (context: RuntimeDevQueueCommandContext, command: CommandEnvelope): void => {
  const payload = parseDevQueueTileKeyPayload(command.payloadJson);
  if (!payload) { context.rejectCommand(command, "BAD_COMMAND", "invalid command payload"); return; }
  const summary = context.summaryForPlayer(command.playerId);
  refundEntryReservation(context, command.playerId, devQueueEntryForTileKey(summary.devQueue, payload.tileKey));
  summary.devQueue = devQueueCancel(summary.devQueue, payload.tileKey);
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
  context.emitPlayerStateUpdate(command);
};

export const handleDevQueueMoveToFrontCommand = (context: RuntimeDevQueueCommandContext, command: CommandEnvelope): void => {
  const payload = parseDevQueueTileKeyPayload(command.payloadJson);
  if (!payload) { context.rejectCommand(command, "BAD_COMMAND", "invalid command payload"); return; }
  const summary = context.summaryForPlayer(command.playerId);
  summary.devQueue = devQueueMoveToFront(summary.devQueue, payload.tileKey);
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
  context.emitPlayerStateUpdate(command);
};

/**
 * Attempts exactly one dispatch, mirroring the client's own
 * processDevelopmentQueue (also single-attempt per call) -- called only from
 * the specific points a development slot can actually free up, never from a
 * timer (see the plan doc's performance section).
 *
 * Dispatch bypasses submitCommand entirely (same precedent as
 * Runtime.runAutoSettleForPlayer, which calls startSettlementProcess
 * directly): routing a system-originated, never-persisted CommandEnvelope
 * through submitCommand would compete with the real player's own clientSeq
 * numberspace for dedup/replay, which only AI/barbarian player ids (with no
 * independent human writer) can safely do. Calling the handler impls
 * directly skips that hazard entirely while still reusing their full
 * validation/application logic.
 *
 * Any reservedManpower this entry holds is refunded first, immediately
 * before dispatch -- the dispatched BUILD_STRUCTURE command then re-derives
 * and re-charges the exact, current cost itself (fort/siege tier, tech,
 * AFC manpower discount, tile eligibility, ...), so the queue-time
 * estimate never needs to be exactly right, only a fair soft hold.
 */
export const tryDrainDevQueue = (context: RuntimeDevQueueCommandContext, playerId: string): void => {
  const summary = context.summaryForPlayer(playerId);
  if (summary.devQueue.length === 0) return;
  if (!context.hasAvailableDevelopmentSlot(playerId)) return;
  // While an active client owns the queue, only server-origin entries are
  // ours to dispatch -- everything else is mirrored in that client's own
  // developmentQueue and would double-fire (see ServerDevQueueEntry.origin).
  // Scanning rather than always taking the head matters here: a server-origin
  // entry must not be stuck behind client-origin ones we're standing down on,
  // which would strand it for as long as the player stays connected.
  //
  // Entries on a tile under attack stay queued: dispatching one would be rejected
  // ("tile is under attack") and the rejected entry is gone for good.
  //
  // A garrison holding no manpower drains only once the pool can cover it;
  // dispatching it short would be rejected and lose the entry, so it waits
  // for a refill batch instead (runtime-dev-queue-settle-manpower-wait.ts).
  const isDrainable = (candidate: ServerDevQueueEntry): boolean =>
    !context.isTileUnderAttack?.(candidate.tileKey) &&
    (candidate.kind !== "SETTLE" || !!candidate.reservedManpower || context.estimateSettleReservation(playerId).ok);
  const drainIndex = context.isPlayerOnline(playerId)
    ? summary.devQueue.findIndex((candidate) => candidate.origin === "server" && isDrainable(candidate))
    : summary.devQueue.findIndex(isDrainable);
  if (drainIndex < 0) return;
  const entry = summary.devQueue[drainIndex]!;
  summary.devQueue = [...summary.devQueue.slice(0, drainIndex), ...summary.devQueue.slice(drainIndex + 1)];
  // A garrison's hold goes back unclamped: handleSettleCommand charges it
  // straight away with no manpower settle in between (see
  // releaseManpowerReservationForCharge). BUILD_STRUCTURE re-settles first,
  // so builds keep the clamped refund.
  if (entry.kind === "SETTLE" && entry.reservedManpower) context.releaseManpowerReservationForCharge(playerId, entry.reservedManpower, entry.reservedOverflow);
  else refundEntryReservation(context, playerId, entry);
  const nowMs = context.now();
  const isRemoval = entry.kind === "BUILD" && entry.structureType === "REMOVE_STRUCTURE";
  // "BUILD_STRUCTURE" is the internal normalized build type (see
  // Runtime.normalizeLegacyBuildCommand) -- not part of CommandEnvelope's
  // public wire-type union, so it needs the same `as unknown as
  // CommandEnvelope` escape hatch normalizeLegacyBuildCommand itself uses.
  const cmd = {
    commandId: context.nextDrainCommandId(playerId, entry.tileKey),
    sessionId: "system-runtime:dev-queue",
    playerId,
    clientSeq: 0,
    issuedAt: nowMs,
    type: entry.kind === "SETTLE" ? "SETTLE" : isRemoval ? "REMOVE_STRUCTURE" : "BUILD_STRUCTURE",
    payloadJson: JSON.stringify(
      entry.kind === "BUILD" && entry.structureType && !isRemoval
        ? { x: entry.x, y: entry.y, structureType: entry.structureType, ...(entry.tier ? { tier: entry.tier } : {}), ...devQueueFieldOf(entry) }
        : { x: entry.x, y: entry.y }
    )
  } as unknown as CommandEnvelope;
  if (entry.kind === "SETTLE") {
    context.dispatchSettle(cmd);
  } else if (isRemoval) {
    context.dispatchRemoveStructure(cmd);
  } else {
    context.dispatchBuild(cmd);
  }
};

/**
 * Passive-income tick hook: reserve whatever waiting garrisons the pool can
 * now cover, tell the client, then try a drain. Callers settle the player's
 * manpower first.
 */
export const tickAwaitingSettleEntries = (context: RuntimeDevQueueCommandContext, playerId: string): void => {
  if (reserveAwaitingSettleManpower(context, playerId) > 0) {
    context.emitPlayerStateUpdate({ commandId: `dev-queue-manpower:${playerId}:${context.now()}`, playerId });
  }
  tryDrainDevQueue(context, playerId);
};

/**
 * A queued garrison the client sends itself (online players dispatch their
 * own client-origin entries) is still holding its reservation here: the
 * client's DEV_QUEUE_CANCEL rides the non-interactive lane and can land after
 * the SETTLE. Hand that manpower back (unclamped -- the SETTLE charges it
 * straight after) and drop the entry, so the garrison pays exactly once from
 * its own hold instead of being refused short on it. A still-waiting entry is dropped too,
 * so the passive-income tick can't reserve for a garrison already sent.
 * Continuation SETTLEs (neither flag) are left for clearCompletedSettleEntry.
 */
export const releaseQueuedSettleReservation = (
  context: Pick<RuntimeDevQueueCommandContext, "summaryForPlayer" | "releaseManpowerReservationForCharge">,
  playerId: string,
  tileKey: string
): void => {
  const summary = context.summaryForPlayer(playerId);
  const entry = devQueueEntryForTileKey(summary.devQueue, tileKey);
  if (entry?.kind !== "SETTLE" || (!entry.reservedManpower && !entry.awaitingManpower)) return;
  if (entry.reservedManpower) context.releaseManpowerReservationForCharge(playerId, entry.reservedManpower, entry.reservedOverflow);
  summary.devQueue = devQueueCancel(summary.devQueue, tileKey);
};
