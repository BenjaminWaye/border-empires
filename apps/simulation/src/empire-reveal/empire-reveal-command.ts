import { playerHasAbilityTech, type DomainPlayer } from "@border-empires/game-domain";
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import { parseRevealPayload } from "../runtime-command-parsers.js";
import { isAlliedOrTruced } from "../runtime-player-factory.js";
import type { VisibilityCoverageTracker, VisibilityTransitionCallbacks } from "../visibility-coverage-cache.js";

/** Shortest gap between two reveals by one player: each sends every tile the House owns (up to about 1 MB). Cancelling is never held back. */
export const EMPIRE_REVEAL_MIN_GAP_MS = 2_000;
/** When each player last started a reveal. Keyed by the live player object, so it never outgrows the player list. */
const lastRevealAt = new WeakMap<DomainPlayer, number>();

export type EmpireRevealCommandContext = {
  now: () => number;
  players: ReadonlyMap<string, DomainPlayer>;
  visibilityCoverage: Pick<VisibilityCoverageTracker, "setEmpireReveal">;
  visionTransitionCallbacks: VisibilityTransitionCallbacks;
  emitEvent: (event: SimulationEvent) => void;
  emitPlayerMessage: (command: Pick<CommandEnvelope, "commandId" | "playerId">, payload: Record<string, unknown>) => void;
};

/**
 * REVEAL_EMPIRE: a free toggle that puts all of one hostile House's land in the
 * caster's sight until they cancel it. Choosing another House switches to it:
 * a held one can lose its last tile, and then there is nothing left to tap to
 * cancel it. Cancelling is always allowed, even once the House is an ally or
 * under truce.
 */
export const handleRevealEmpireCommand = (context: EmpireRevealCommandContext, command: CommandEnvelope): void => {
  const reject = (code: string, message: string): void =>
    context.emitEvent({ eventType: "COMMAND_REJECTED", commandId: command.commandId, playerId: command.playerId, code, message });
  const actor = context.players.get(command.playerId);
  const payload = parseRevealPayload(command.payloadJson);
  if (!actor || !payload) return reject("BAD_COMMAND", "invalid command payload");
  const targetId = payload.targetPlayerId;
  const held = actor.revealedEmpireId;
  const cancelling = held === targetId;
  if (!cancelling) {
    if (!playerHasAbilityTech(actor.techIds, "reveal_empire")) return reject("REVEAL_EMPIRE_INVALID", "unlock reveal capability via Manifests or Domains first");
    if (targetId === actor.id) return reject("REVEAL_EMPIRE_INVALID", "cannot reveal yourself");
    // Insurgents are not a House, and watching all their land would keep every camp in the world awake.
    if (targetId.startsWith("barbarian-") || !context.players.has(targetId) || isAlliedOrTruced(actor, targetId)) {
      return reject("REVEAL_EMPIRE_INVALID", "target empire not found or not hostile");
    }
    const now = context.now();
    if (now - (lastRevealAt.get(actor) ?? -Infinity) < EMPIRE_REVEAL_MIN_GAP_MS) return reject("REVEAL_EMPIRE_INVALID", "wait a moment before revealing another");
    lastRevealAt.set(actor, now);
  }
  if (held) context.visibilityCoverage.setEmpireReveal(actor.id, held, false, context.visionTransitionCallbacks);
  if (cancelling) delete actor.revealedEmpireId;
  else {
    actor.revealedEmpireId = targetId;
    context.visibilityCoverage.setEmpireReveal(actor.id, targetId, true, context.visionTransitionCallbacks);
  }
  context.emitPlayerMessage(command, {
    type: "REVEAL_EMPIRE_UPDATE",
    activeTargets: actor.revealedEmpireId ? [actor.revealedEmpireId] : [],
    revealCapacity: playerHasAbilityTech(actor.techIds, "reveal_empire") ? 1 : 0
  });
  // The fanout sends tiles entering or leaving sight on a TILE_DELTA_BATCH: an empty one flushes them now.
  context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: command.commandId, playerId: actor.id, tileDeltas: [] });
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
};
