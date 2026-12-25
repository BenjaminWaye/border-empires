// REDEPLOY_HOUSE: a human House knocked out of all its land lands again only
// when its player presses Redeploy (owner, 2026-11-29). Before, it was landed
// automatically the moment its last tile fell, at login, or by a once-a-minute
// retry. Holding even one tile rejects the command, so a stale or mistaken
// client can never forfeit land through it (Withdraw and redeploy does that).
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { RuntimeRespawnContext } from "../runtime-respawn-helpers.js";
import { ensurePlayerHasSpawnTerritory, preparePlayerRespawnNotice, respawnIfEliminated } from "../runtime-respawn-helpers.js";

export const REDEPLOY_NO_SITE_MESSAGE = "No landing site is free right now. Try again in a minute";
/**
 * A full map's site search can walk tens of thousands of candidates on the sim
 * thread (see landing-site-probe.ts), so a "no site" answer is reused for this
 * long: repeated presses on a full map cost one search per window, not one each.
 */
export const REDEPLOY_NO_SITE_CACHE_MS = 30_000;

// Keyed by the runtime's tile map, which lives exactly as long as the runtime (a season rollover drops it).
const noSiteSeenAt = new WeakMap<object, number>();

const siteMayBeFree = (context: RuntimeRespawnContext, playerId: string): boolean => {
  const seenAt = noSiteSeenAt.get(context.tiles);
  if (seenAt !== undefined && context.now() - seenAt < REDEPLOY_NO_SITE_CACHE_MS) return false;
  if (ensurePlayerHasSpawnTerritory(context, playerId, undefined, undefined, { probeOnly: true })) return true;
  noSiteSeenAt.set(context.tiles, context.now());
  return false;
};

export function redeployHouse(context: RuntimeRespawnContext, command: CommandEnvelope): void {
  const actor = context.players.get(command.playerId);
  const reject = (message: string): void =>
    context.emitEvent({ eventType: "COMMAND_REJECTED", playerId: command.playerId, commandId: command.commandId, code: "REDEPLOY_INVALID", message });
  if (!actor || actor.isAi) return reject("Only a House in the contest can redeploy");
  if (context.summaryForPlayer(actor.id).territoryTileKeys.size > 0) return reject("Your House still holds land");
  if (!siteMayBeFree(context, actor.id)) return reject(REDEPLOY_NO_SITE_MESSAGE);
  // A knock-out from before its record was saved with the player has no notice after a restart; this landing still
  // reads as a redeploy. Its time is the press, not the knock-out, so it is marked: the card must not say "fell just now".
  if (!context.pendingRespawnNoticeByPlayerId.has(actor.id)) preparePlayerRespawnNotice(context, actor.id, "eliminated", command.commandId, { wasOnline: true, fellAtUnknown: true });
  respawnIfEliminated(context, actor.id, `system-runtime:redeploy-house:${command.commandId}`, { requested: true });
  if (context.summaryForPlayer(actor.id).territoryTileKeys.size === 0) {
    noSiteSeenAt.set(context.tiles, context.now());
    return reject(REDEPLOY_NO_SITE_MESSAGE);
  }
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: actor.id });
}
