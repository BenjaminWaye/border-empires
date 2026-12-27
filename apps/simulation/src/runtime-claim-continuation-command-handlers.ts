// Server-durable "claim continuation" command handler + drain -- see
// player-runtime-summary.ts's ClaimContinuation doc comment for the shape.
// Follows the same context-object pattern as runtime-dev-queue-command-
// handlers.ts and delegates to the same devQueue tail (devQueueEnqueue +
// tryDrainDevQueue) so SETTLE/BUILD keep draining while the player is
// offline, whether the tile is already owned+FRONTIER right now or an
// in-flight EXPAND is what lands it (see the caller in
// runtime-lock-resolution.ts's resolveLock).
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { DomainTileState } from "@border-empires/game-domain";
import { DEV_QUEUE_SERVER_CAP, garrisonBlockedByReach, garrisonExemptionTile, isChosenStructureTier, type SettleReachExemptionTile, type SuperTileMember, structureRequiresClientPlacement, structureSkipsSettledRequirement, type ChosenStructureTier } from "@border-empires/shared";
import { devQueueCancel, devQueueEnqueue, devQueueEntryForTileKey } from "./runtime-dev-queue.js";
import { tryDrainDevQueue, type RuntimeDevQueueCommandContext } from "./runtime-dev-queue-command-handlers.js";
import type { ClaimContinuation, PlayerRuntimeSummary, ServerDevQueueEntry } from "./player-runtime-summary.js";

export type RuntimeClaimContinuationCommandContext = RuntimeDevQueueCommandContext & {
  /** True if the tile is right now owned + FRONTIER by this player (no EXPAND in flight). */
  isOwnedFrontierTile: (playerId: string, x: number, y: number) => boolean;
  /** True if a SETTLE on this tile would be refused OUT_OF_REACH (shared garrisonBlockedByReach). */
  isGarrisonBlockedByReach: (playerId: string, x: number, y: number) => boolean;
};

/** Builds the full context from a devQueue context + the tiles map -- keeps runtime.ts's own wiring to one line (that file is already oversized). */
export const claimContinuationContextFromDevQueueContext = (
  devQueueContext: RuntimeDevQueueCommandContext,
  tiles: Map<string, SettleReachExemptionTile & SuperTileMember & { ownerId?: string | undefined; ownershipState?: string | undefined }>,
  isPlayerTileInReach: (playerId: string, x: number, y: number) => boolean
): RuntimeClaimContinuationCommandContext => ({
  ...devQueueContext,
  isOwnedFrontierTile: (playerId, x, y) => {
    const tile = tiles.get(`${x},${y}`);
    return tile !== undefined && tile.ownerId === playerId && tile.ownershipState === "FRONTIER";
  },
  isGarrisonBlockedByReach: (playerId, x, y) => {
    const tile = tiles.get(`${x},${y}`);
    // Judged by the AFC/relic centre for a footprint tile, as handleSettleCommand garrisons the site from there.
    return tile !== undefined && garrisonBlockedByReach(garrisonExemptionTile(tiles, tile), isPlayerTileInReach(playerId, x, y));
  }
});

export type ClaimContinuationSetPayload = { x: number; y: number; tileKey: string; structureType?: string; tier?: ChosenStructureTier };

export const parseClaimContinuationSetPayload = (payloadJson: string): ClaimContinuationSetPayload | null => {
  try {
    const parsed = JSON.parse(payloadJson) as Record<string, unknown>;
    if (typeof parsed.x !== "number" || typeof parsed.y !== "number") return null;
    if (typeof parsed.structureType !== "undefined" && typeof parsed.structureType !== "string") return null;
    return {
      x: parsed.x,
      y: parsed.y,
      tileKey: `${parsed.x},${parsed.y}`,
      ...(typeof parsed.structureType === "string" ? { structureType: parsed.structureType } : {}),
      ...((parsed.structureType === "FORT" || parsed.structureType === "SIEGE_BATTERY") && isChosenStructureTier(parsed.tier) ? { tier: parsed.tier } : {})
    };
  } catch {
    return null;
  }
};

// devQueue holds at most one entry per tileKey (see devQueueEnqueue's dedup),
// mirroring the client's own tiered dev-queue (SETTLE must fully drain
// before BUILD can be enqueued for the same tile). So a continuation with a
// structureType can't push both steps up front -- it enqueues SETTLE now and
// stays registered in claimContinuations until tryDrainClaimContinuationBuildTail
// (called once the settlement actually completes) enqueues the BUILD tail.
// The one exception is the siege ladder (structureSkipsSettledRequirement):
// it never needs SETTLED at all, so its continuation enqueues BUILD directly
// and never needs the build-tail step.

// Deliberately left client-origin (no `origin`): an online client fires this
// settle itself, directly, the instant it sends CLAIM_CONTINUATION_SET (see
// client-action-flow.ts's handleBuildAction calling requestSettlement), so a
// server drain here would race it into a duplicate settlement. The entry is
// purely the durability net for a player who disconnects before that direct
// SETTLE lands -- which is exactly when the server drain takes over.
const enqueueSettleStep = (summary: PlayerRuntimeSummary, x: number, y: number, tileKey: string, nowMs: number): boolean => {
  if (summary.devQueue.some((entry) => entry.tileKey === tileKey && entry.kind === "SETTLE")) return true;
  const { queue, accepted } = devQueueEnqueue(summary.devQueue, { x, y, tileKey, kind: "SETTLE" }, nowMs);
  summary.devQueue = queue;
  return accepted;
};

/**
 * Which side dispatches a queued continuation build. The client never sends
 * these itself (processAutoBuildTargets deliberately leaves them to the
 * server tail), so they're server-origin and drain whether or not the player
 * is online. The one exception is the placement-overlay structures, where
 * only the player can pick the tile -- those stay client-origin, preserving
 * the offline-only drain they have today.
 */
const buildOriginFor = (structureType: string): ServerDevQueueEntry["origin"] =>
  structureRequiresClientPlacement(structureType) ? "client" : "server";

/**
 * Drops a SETTLE entry still queued for a tile whose settlement has just
 * completed. enqueueSettleStep leaves that entry behind whenever something
 * other than the server drain did the settling -- which, for an online
 * player, is always the case. Since devQueueEnqueue de-dupes by tileKey
 * regardless of kind, an orphan left here silently blocks this tile's own
 * BUILD tail from ever being queued. Hands back any manpower it was holding
 * on the way out.
 */
export const clearCompletedSettleEntry = (
  context: Pick<RuntimeDevQueueCommandContext, "refundManpowerReservation">,
  playerId: string,
  summary: PlayerRuntimeSummary,
  tileKey: string
): void => {
  const entry = devQueueEntryForTileKey(summary.devQueue, tileKey);
  if (entry?.kind !== "SETTLE") return;
  if (entry.reservedManpower) context.refundManpowerReservation(playerId, entry.reservedManpower, entry.reservedOverflow);
  summary.devQueue = devQueueCancel(summary.devQueue, tileKey);
};

/** clearCompletedSettleEntry against the owner's own runtime summary (settlement resolution's retire step). */
export const clearCompletedSettleEntryForOwner = (
  context: Pick<RuntimeDevQueueCommandContext, "refundManpowerReservation" | "summaryForPlayer">,
  playerId: string,
  tileKey: string
): void => clearCompletedSettleEntry(context, playerId, context.summaryForPlayer(playerId), tileKey);

/**
 * CANCEL_SETTLE: the player gave up garrisoning this tile, so the build that
 * was waiting behind that garrison is abandoned with it -- otherwise the
 * continuation lingers and the build fires the next time the tile is
 * garrisoned. Drops the tile's continuation and any devQueue entry still
 * queued for it, handing back the manpower that entry was holding.
 */
export const dropTileClaimContinuation = (
  context: Pick<RuntimeDevQueueCommandContext, "summaryForPlayer" | "refundManpowerReservation">,
  playerId: string,
  tileKey: string
): void => {
  const summary = context.summaryForPlayer(playerId);
  summary.claimContinuations.delete(tileKey);
  const entry = devQueueEntryForTileKey(summary.devQueue, tileKey);
  if (!entry) return;
  if (entry.reservedManpower) context.refundManpowerReservation(playerId, entry.reservedManpower, entry.reservedOverflow);
  summary.devQueue = devQueueCancel(summary.devQueue, tileKey);
};

/**
 * SETTLE refused as OUT_OF_REACH (runtime.ts handleSettleCommand). A "garrison +
 * build" continuation queued behind it can never run, so it is dropped with
 * its devQueue entry: left registered it would fire an unasked-for build if the
 * tile is ever garrisoned later, and its entry keeps the tile blocked.
 */
export const rejectOutOfReachSettle = (
  context: Pick<RuntimeDevQueueCommandContext, "summaryForPlayer" | "refundManpowerReservation" | "rejectCommand">,
  command: Pick<CommandEnvelope, "commandId" | "playerId">,
  tileKey: string
): void => {
  dropTileClaimContinuation(context, command.playerId, tileKey);
  context.rejectCommand(command, "OUT_OF_REACH", "tile is outside your reach");
};

// The siege ladder (structureSkipsSettledRequirement) never needs a SETTLE
// step at all -- it's buildable directly on FRONTIER ground -- so a claim
// continuation for one of those structure types enqueues its BUILD directly
// instead of going through the SETTLE-then-build-tail dance every other
// continuation (RELAY_BEACON included) still needs.
const enqueueBuildStep = (summary: PlayerRuntimeSummary, x: number, y: number, tileKey: string, continuation: { structureType: string; tier?: ChosenStructureTier | undefined }, nowMs: number): boolean => {
  if (summary.devQueue.some((entry) => entry.tileKey === tileKey && entry.kind === "BUILD")) return true;
  const { structureType, tier } = continuation;
  const { queue, accepted } = devQueueEnqueue(summary.devQueue, { x, y, tileKey, kind: "BUILD", structureType, ...(tier ? { tier } : {}), origin: buildOriginFor(structureType) }, nowMs);
  summary.devQueue = queue;
  return accepted;
};

export const handleClaimContinuationSetCommand = (
  context: RuntimeClaimContinuationCommandContext,
  command: CommandEnvelope
): void => {
  const payload = parseClaimContinuationSetPayload(command.payloadJson);
  if (!payload) { context.rejectCommand(command, "BAD_COMMAND", "invalid command payload"); return; }
  const summary = context.summaryForPlayer(command.playerId);
  const continuation: ClaimContinuation = payload.structureType ? { structureType: payload.structureType, ...(payload.tier ? { tier: payload.tier } : {}) } : {};
  if (!summary.claimContinuations.has(payload.tileKey) && summary.claimContinuations.size >= DEV_QUEUE_SERVER_CAP) {
    context.rejectCommand(command, "CLAIM_CONTINUATION_FULL", "too many pending claim continuations");
    return;
  }
  if (context.isOwnedFrontierTile(command.playerId, payload.x, payload.y)) {
    // No EXPAND in flight -- the tile is already ours and FRONTIER.
    if (payload.structureType && structureSkipsSettledRequirement(payload.structureType)) {
      // The siege ladder never needs SETTLED -- drive its BUILD directly,
      // no SETTLE step (and no build-tail bookkeeping needed after).
      const buildEnqueued = enqueueBuildStep(summary, payload.x, payload.y, payload.tileKey, { ...continuation, structureType: payload.structureType }, context.now());
      if (buildEnqueued) summary.claimContinuations.delete(payload.tileKey);
      else summary.claimContinuations.set(payload.tileKey, continuation);
    } else if (context.isGarrisonBlockedByReach(command.playerId, payload.x, payload.y)) {
      // The garrison step would be refused OUT_OF_REACH (the client's own SETTLE,
      // possibly handled first on its faster lane, is what tells the player), so
      // register nothing: a continuation here would only fire an unasked-for build later.
      summary.claimContinuations.delete(payload.tileKey);
    } else {
      // Drive the SETTLE step immediately instead of waiting on a lock
      // resolution that will never come for this tile. If a build should
      // follow, keep the continuation registered --
      // tryDrainClaimContinuationBuildTail picks it up once the settlement
      // actually completes.
      const settleEnqueued = enqueueSettleStep(summary, payload.x, payload.y, payload.tileKey, context.now());
      if (payload.structureType || !settleEnqueued) summary.claimContinuations.set(payload.tileKey, continuation);
      else summary.claimContinuations.delete(payload.tileKey);
    }
    context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
    tryDrainDevQueue(context, command.playerId);
    return;
  }
  summary.claimContinuations.set(payload.tileKey, continuation);
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
};

/**
 * Called from resolveLock's winning-EXPAND branch, once the target tile's
 * ownership has actually transitioned to the claiming player. Looks up any
 * registered continuation for that tile and, if present, enqueues the SETTLE
 * step via the same devQueue path -- so it completes even if the player who
 * clicked "Build Relay Beacon" (or any settle+build combo) disconnected the
 * instant after the EXPAND was sent. Leaves the continuation registered when
 * a build should follow -- see tryDrainClaimContinuationBuildTail.
 */
export const tryDrainClaimContinuation = (
  context: RuntimeDevQueueCommandContext & Pick<RuntimeClaimContinuationCommandContext, "isGarrisonBlockedByReach">,
  playerId: string,
  tileKey: string,
  x: number,
  y: number
): void => {
  const summary = context.summaryForPlayer(playerId);
  const continuation = summary.claimContinuations.get(tileKey);
  if (!continuation) return;
  // EXPAND is not reach-gated, so a claim can land outside reach. Its garrison
  // step would be refused OUT_OF_REACH, so drop the continuation instead of
  // queueing a SETTLE that blocks the tile and fires an unasked-for build later.
  const needsGarrison = !continuation.structureType || !structureSkipsSettledRequirement(continuation.structureType);
  if (needsGarrison && context.isGarrisonBlockedByReach(playerId, x, y)) {
    summary.claimContinuations.delete(tileKey);
    return;
  }
  if (continuation.structureType && structureSkipsSettledRequirement(continuation.structureType)) {
    const buildEnqueued = enqueueBuildStep(summary, x, y, tileKey, { ...continuation, structureType: continuation.structureType }, context.now());
    if (buildEnqueued) summary.claimContinuations.delete(tileKey);
    tryDrainDevQueue(context, playerId);
    return;
  }
  const settleEnqueued = enqueueSettleStep(summary, x, y, tileKey, context.now());
  if (!continuation.structureType && settleEnqueued) summary.claimContinuations.delete(tileKey);
  tryDrainDevQueue(context, playerId);
};

/**
 * Called once a settlement actually completes (see resolvePendingSettlement
 * in runtime.ts, and RUSH_BUY's early-completion path that reuses it). If a
 * claim continuation with a structureType is still registered for this tile,
 * consumes it and enqueues the BUILD tail -- the devQueue slot it needs is
 * now free since the SETTLE step it was waiting behind is gone.
 */
export const tryDrainClaimContinuationBuildTail = (
  context: RuntimeDevQueueCommandContext,
  playerId: string,
  tileKey: string,
  x: number,
  y: number
): void => {
  const summary = context.summaryForPlayer(playerId);
  // Unconditionally, even when no build follows: the settle step this tile
  // queued is spent either way, and leaving it would both strand its
  // manpower reservation and keep the tileKey blocked against future queueing.
  clearCompletedSettleEntry(context, playerId, summary, tileKey);
  const continuation = summary.claimContinuations.get(tileKey);
  if (!continuation?.structureType) return;
  if (summary.devQueue.some((entry) => entry.tileKey === tileKey && entry.kind === "BUILD")) {
    summary.claimContinuations.delete(tileKey);
    return;
  }
  // An online client handles the placement-overlay structures itself, and the
  // tile it ends up picking may not be this one -- queueing a build here too
  // would leave an entry keyed to *this* tile that drains on logout and puts
  // up a structure the player never asked for, at coordinates they may have
  // explicitly declined. Offline there's no overlay to answer it, so the
  // best-effort build on the settled tile stays.
  if (structureRequiresClientPlacement(continuation.structureType) && context.isPlayerOnline(playerId)) {
    summary.claimContinuations.delete(tileKey);
    return;
  }
  const { queue, accepted } = devQueueEnqueue(
    summary.devQueue,
    { x, y, tileKey, kind: "BUILD", structureType: continuation.structureType, ...(continuation.tier ? { tier: continuation.tier } : {}), origin: buildOriginFor(continuation.structureType) },
    context.now()
  );
  summary.devQueue = queue;
  if (accepted) summary.claimContinuations.delete(tileKey);
  tryDrainDevQueue(context, playerId);
};

/**
 * Called by resolvePendingSettlement (and its cold-restart-recovery
 * counterpart in runtime.ts) right after tryDrainClaimContinuationBuildTail
 * above, to decide what tile state its own TILE_DELTA_BATCH should serialize.
 * tryDrainClaimContinuationBuildTail can synchronously dispatch a BUILD that
 * replaces the tile in `tiles` with one carrying an economicStructure (e.g.
 * "Settle and Build Relay Beacon") -- if the caller then serialized its own
 * pre-build `settledTileFallback` snapshot instead of re-reading `tiles`, its
 * delta would explicitly clear economicStructure (tileDeltaFromState always
 * emits every overlay key, even as undefined), racing with and wiping the
 * build tail's own delta on the client. Re-reading here keeps the emitted
 * delta in sync with whatever the build tail did.
 */
export const resolveTileAfterBuildTail = (
  tiles: ReadonlyMap<string, DomainTileState>,
  tileKey: string,
  settledTileFallback: DomainTileState
): DomainTileState => tiles.get(tileKey) ?? settledTileFallback;
