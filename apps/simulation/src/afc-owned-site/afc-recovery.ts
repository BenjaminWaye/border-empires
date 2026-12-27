import { AFC_LANDING_BLOCKER_TEXT, AFC_REPLACEMENT_DELIVERY_MS, WORLD_HEIGHT, WORLD_WIDTH, afcReplacementCost, isCaptureHoldActive, planAfcLanding, wrapX, wrapY, type AfcLandingPlan } from "@border-empires/shared";
import type { DomainPlayer } from "@border-empires/game-domain";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { RuntimeStructureCommandContext } from "../runtime-structure-command-handlers.js";
import { landBuiltAfc } from "../runtime-build-afc-command-handler.js";
import { isAlliedOrTruced } from "../runtime-player-factory.js";

export type AfcRecoverySiteContext = Pick<RuntimeStructureCommandContext, "tiles" | "now" | "locksByTile" | "players" | "isTileShieldedByAegisLock">;

/**
 * Where a player-placed AFC (Build AFC or a replacement) can land at (x, y): the centre must be your
 * own LAND, SETTLED or FRONTIER, outside a capture hold, and no footprint tile may be in a fight.
 * Buildings in the way are blown up and hostile land in the footprint is taken (owner decision
 * 2026-12-19, planAfcLanding), except where a rival's Aegis Lock shields it. `problem` names why not.
 */
export function afcLandingSite(context: AfcRecoverySiteContext, playerId: string, x: number, y: number): { plan: AfcLandingPlan } | { problem: string } {
  const tile = context.tiles.get(`${x},${y}`);
  if (!tile || tile.ownerId !== playerId || tile.terrain !== "LAND" || (tile.ownershipState !== "SETTLED" && tile.ownershipState !== "FRONTIER")) {
    return { problem: "An AFC needs land you own" };
  }
  if (isCaptureHoldActive(tile, context.now())) return { problem: "That land is still in a capture hold" };
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (context.locksByTile.has(`${wrapX(x + dx, WORLD_WIDTH)},${wrapY(y + dy, WORLD_HEIGHT)}`)) return { problem: "A fight is under way in the 3×3 landing zone" };
  }
  const actor = context.players.get(playerId);
  const plan = planAfcLanding(
    (tx, ty) => context.tiles.get(`${tx},${ty}`), x, y, playerId,
    (ownerId) => Boolean(actor && isAlliedOrTruced(actor, ownerId)),
    (tx, ty) => context.isTileShieldedByAegisLock?.(playerId, tx, ty) ?? false
  );
  return plan.blocker ? { problem: AFC_LANDING_BLOCKER_TEXT[plan.blocker] } : { plan };
}

/** The landing plan when (x, y) can take a player-placed AFC; see afcLandingSite. */
export function afcLandingPlanFor(context: AfcRecoverySiteContext, playerId: string, x: number, y: number): AfcLandingPlan | undefined {
  const site = afcLandingSite(context, playerId, x, y);
  return "plan" in site ? site.plan : undefined;
}

export function validReplacementSite(context: AfcRecoverySiteContext, playerId: string, x: number, y: number): boolean {
  return afcLandingPlanFor(context, playerId, x, y) !== undefined;
}

export function emitRecoveryState(context: Pick<RuntimeStructureCommandContext, "emitEvent" | "emitPlayerStateUpdate">, player: DomainPlayer, commandId: string, refreshPlayerState = true): void {
  context.emitEvent({ eventType: "DOMAIN_UPDATE", playerId: player.id, commandId,
    payloadJson: JSON.stringify({ afcRecoveryOnly: true, afcRecovery: player.afcRecovery, gold: player.points }) });
  if (refreshPlayerState) context.emitPlayerStateUpdate({ playerId: player.id, commandId });
}

export function orderAfcReplacement(context: RuntimeStructureCommandContext, actor: DomainPlayer, command: CommandEnvelope, x: number, y: number): string | undefined {
  if (actor.afcRecovery?.pending) return "An AFC delivery is already in progress";
  const site = afcLandingSite(context, actor.id, x, y);
  if ("problem" in site) return `Can't land an AFC here: ${site.problem}`;
  const globalLosses = context.afcGlobalLosses?.() ?? actor.afcRecovery?.globalLosses ?? 0;
  const cost = afcReplacementCost();
  if (actor.points < cost) return `Replacement AFC needs ${cost} coin. Continue fighting or withdraw and redeploy.`;
  context.applyManpowerRegen(actor);
  actor.points -= cost;
  const lostAt = actor.afcRecovery?.lostAt;
  actor.afcRecovery = { globalLosses, requiredSince: actor.afcRecovery?.requiredSince ?? context.now(), ...(lostAt ? { lostAt } : {}),
    pending: { x, y, cost, arrivesAt: context.now() + AFC_REPLACEMENT_DELIVERY_MS, commandId: command.commandId } };
  emitRecoveryState(context, actor, `system-runtime:afc-order:${command.commandId}`);
  context.emitEvent({ eventType: "COMMAND_RESOLVED", playerId: actor.id, commandId: command.commandId });
  return undefined;
}

export function cancelAfcReplacement(context: Pick<RuntimeStructureCommandContext, "emitEvent" | "emitPlayerStateUpdate" | "now">, player: DomainPlayer, message: string, securedAfc = false): void {
  const state = player.afcRecovery;
  const pending = state?.pending;
  if (!state || !pending) return;
  player.points += pending.cost;
  delete state.pending;
  if (securedAfc) {
    delete state.requiredSince;
    delete state.lostAt;
  } else state.requiredSince = Math.max(context.now(), (state.requiredSince ?? 0) + 1);
  state.cancellation = message;
  emitRecoveryState(context, player, `system-runtime:afc-delivery:${pending.commandId}`);
}

/** Runs over players, never the world. At most one durable delivery per player. */
export function tickAfcDeliveries(context: RuntimeStructureCommandContext, nowMs: number): void {
  for (const player of context.players.values()) {
    const state = player.afcRecovery;
    const pending = state?.pending;
    if (!state) continue;
    const hasAfc = (context.summaryForPlayer?.(player.id).controlledAfcCount ?? 0) > 0;
    if (!pending) {
      if (hasAfc && state.requiredSince !== undefined) {
        delete state.requiredSince;
        delete state.lostAt;
        delete state.cancellation;
        emitRecoveryState(context, player, `system-runtime:afc-secured:${player.id}:${nowMs}`);
      }
      continue;
    }
    const invalid = hasAfc ? "Another AFC secured. Replacement delivery refunded." : !validReplacementSite(context, player.id, pending.x, pending.y) ? "Landing site lost or obstructed. Choose another site or withdraw and redeploy." : undefined;
    if (invalid) {
      cancelAfcReplacement(context, player, invalid, hasAfc);
      continue;
    }
    if (nowMs < pending.arrivesAt) continue;
    const tile = context.tiles.get(`${pending.x},${pending.y}`);
    if (!tile) continue;
    delete state.pending;
    delete state.requiredSince;
    delete state.lostAt;
    delete state.cancellation;
    landBuiltAfc(context, player, tile, `system-runtime:afc-delivery:${pending.commandId}`, true);
    emitRecoveryState(context, player, `system-runtime:afc-delivery:${pending.commandId}`);
  }
}
