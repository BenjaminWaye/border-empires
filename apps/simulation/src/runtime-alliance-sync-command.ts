import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import type { DomainPlayer } from "@border-empires/game-domain";
import { parseAllianceSyncPayload } from "./runtime-command-parsers.js";
import type { VisibilityCoverageTracker, VisibilityTransitionCallbacks } from "./visibility-coverage-cache.js";
import { syncReachVisionAlliance } from "./reach-border-vision.js";
import { applyAllianceLiege } from "./fealty-lieges/fealty-lieges.js";

export type RuntimeAllianceSyncCommandContext = {
  settleEconomyBeforeChange?: (player: DomainPlayer) => void;
  invalidateEconomyAfterChange?: (playerId: string) => void;
  emitPlayerStateUpdate?: (command: { commandId: string; playerId: string }) => void;
  /** Sweeps each player's muster flags at once, so flags left on the ex-ally's land go home (and stop supplying frontier) now, not at the next muster sweep. */
  sweepMusterFlags?: (playerId: string) => void;
  players: Map<string, DomainPlayer>;
  visibilityCoverage: VisibilityCoverageTracker;
  visionTransitionCallbacks: VisibilityTransitionCallbacks;
  reachBorder: ReadonlyMap<string, string>;
  emitEvent: (event: SimulationEvent) => void;
  emitPlayerMessage: (command: Pick<CommandEnvelope, "commandId" | "playerId">, payload: Record<string, unknown>) => void;
};

export function handleSyncAllianceCommand(context: RuntimeAllianceSyncCommandContext, command: CommandEnvelope): void {
  const actor = context.players.get(command.playerId);
  const payload = parseAllianceSyncPayload(command.payloadJson);
  const target = payload ? context.players.get(payload.targetPlayerId) : undefined;
  if (!actor || !payload || !target || target.id === actor.id) {
    context.emitEvent({
      eventType: "COMMAND_REJECTED",
      commandId: command.commandId,
      playerId: command.playerId,
      code: "BAD_COMMAND",
      message: "invalid alliance sync payload"
    });
    return;
  }

  const wasAllied = actor.allies.has(target.id); // SYNC_ALLIANCE skips clientSeq dedup; syncAllianceChange isn't idempotent like allies.add/delete.
  if (wasAllied !== payload.allied) { context.settleEconomyBeforeChange?.(actor); context.settleEconomyBeforeChange?.(target); }
  if (payload.allied) {
    actor.allies.add(target.id);
    target.allies.add(actor.id);
  } else {
    actor.allies.delete(target.id);
    target.allies.delete(actor.id);
  }
  // Who is liege (a resync of an existing bond may carry only this).
  applyAllianceLiege(actor, target, payload.allied, payload.liegePlayerId);
  if (wasAllied !== payload.allied) {
    for (const player of [actor, target]) context.invalidateEconomyAfterChange?.(player.id);
    for (const player of [actor, target]) context.emitPlayerStateUpdate?.({ commandId: command.commandId, playerId: player.id });
    context.visibilityCoverage.syncAllianceChange(actor.id, target.id, payload.allied, context.visionTransitionCallbacks);
    syncReachVisionAlliance(context.reachBorder, actor.id, target.id, payload.allied, context.visibilityCoverage, context.visionTransitionCallbacks);
    // syncAllianceChange only records vision transitions; it doesn't mutate
    // any tile itself. Those transitions are only ever drained by
    // simulation-service.ts's TILE_DELTA_BATCH handler, so without an event
    // here, allying/unallying grants or revokes vision over the other
    // player's whole territory but the reveal/fog delta for those tiles
    // silently waits on the next UNRELATED tile mutation anywhere in the
    // world to happen to fire a TILE_DELTA_BATCH and drain it -- on a quiet
    // shard that can take a long time, during which an ally's (or ex-ally's)
    // already-built structures just don't appear on (or fog on) the map. An
    // empty tileDeltas batch is enough: the fanout loop drains vision
    // transitions for every subscribed player on every TILE_DELTA_BATCH,
    // regardless of what (if anything) the batch's own tileDeltas contain.
    context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: command.commandId, playerId: actor.id, tileDeltas: [] });
    if (!payload.allied) for (const player of [actor, target]) context.sweepMusterFlags?.(player.id);
  }

  context.emitPlayerMessage(
    { commandId: command.commandId, playerId: actor.id },
    // Carries the liege so event recovery replays it onto the checkpoint (event-recovery-diplomacy.ts).
    { type: "SOCIAL_STATE_SYNCED", playerId: actor.id, targetPlayerId: target.id, allied: payload.allied, ...(payload.allied && payload.liegePlayerId ? { liegePlayerId: payload.liegePlayerId } : {}) }
  );
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
}
