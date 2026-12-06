import { AFC_CALL_DOWN_PROBLEM_TEXT, WORLD_HEIGHT, WORLD_WIDTH, afcCallDownChargesLeft, afcCallDownSiteProblem, isCaptureHoldActive, wrapX, wrapY } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";
import type { CommandEnvelope } from "@border-empires/sim-protocol";

import { afcCampaignGuardCounters } from "../afc-specializations/afc-diagnostics.js";
import { afcPlayerStatePayload } from "../afc-specializations/afc-player-state.js";
import { prepareAfcLandingFootprint } from "../afc-landing-footprint/afc-landing-footprint.js";
import { liveTile } from "../afc-landing-footprint/afc-landing-live-tile.js";
import { withoutLandingWaystation } from "../afc-landing-footprint/afc-landing-waystation-clear.js";
import { parseTilePayload } from "../runtime-command-parsers.js";
import { ensurePlayerHasAfc, type RuntimeRespawnContext } from "../runtime-respawn-helpers.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { additiveEffectForPlayer } from "../tech-domain-bridge/tech-domain-bridge.js";

export type AfcCallDownContext = RuntimeRespawnContext & {
  /** Whether the tile has ever entered the player's vision this contest (ExploredTilesStore). */
  isExplored: (playerId: string, x: number, y: number) => boolean;
};

/**
 * Orbital Drop Clearance (AFC Dominion III): lands one free AFC on land the House has explored,
 * visible or fogged. It lands like a commissioned AFC (BUILD_AFC), not like a spawn: the footprint
 * is flattened, but barbarian land and unfired waystations in its reach are left alone (a chosen
 * site must not take a camp without a fight or delete a waystation), and it carries no landedAt
 * (no guaranteed footprint against rival reach). The site is judged on the real world state, so a
 * fogged guess that has gone stale is refused with the reason. A House that still has a
 * replacement on order keeps its normal refund: the AFC delivery ticker cancels that order once
 * this AFC stands.
 */
export function handleCallDownAfcCommand(context: AfcCallDownContext, command: CommandEnvelope): void {
  const reject = (code: string, message: string): void => {
    afcCampaignGuardCounters.callDownsRejected += 1;
    context.emitEvent({ eventType: "COMMAND_REJECTED", commandId: command.commandId, playerId: command.playerId, code, message });
  };
  const actor = context.players.get(command.playerId);
  const payload = parseTilePayload(command.payloadJson);
  if (!actor || !payload || !Number.isInteger(payload.x) || !Number.isInteger(payload.y)) return reject("BAD_COMMAND", "invalid AFC call-down");
  const granted = additiveEffectForPlayer(actor, "afcCallDownCharges");
  if (granted <= 0) return reject("AFC_UPGRADE_INVALID", "requires Orbital Drop Clearance");
  if (afcCallDownChargesLeft(granted, actor.afcCampaign?.callDownsUsed) <= 0) return reject("AFC_UPGRADE_INVALID", "Your free AFC has already been called down");
  if (context.summaryForPlayer(actor.id).territoryTileKeys.size === 0) return reject("AFC_UPGRADE_INVALID", "Redeploy your House first");
  const { x, y } = payload;
  const tileKey = simulationTileKey(x, y);
  const problem = afcCallDownSiteProblem((tx, ty) => context.tiles.get(simulationTileKey(tx, ty)), (tx, ty) => context.isExplored(actor.id, tx, ty), actor.id, x, y);
  if (problem) return reject("BUILD_INVALID", AFC_CALL_DOWN_PROBLEM_TEXT[problem]);
  const tile = context.tiles.get(tileKey)!;
  if (footprintKeys(x, y).some((key) => context.locksByTile.has(key) || context.pendingSettlementsByTile.has(key) || isCaptureHoldActive(context.tiles.get(key), context.now()))) {
    return reject("BUILD_INVALID", "This land is being fought over or settled");
  }
  const commandId = `system-runtime:afc-call-down:${command.commandId}`;
  const flattened = prepareAfcLandingFootprint(context, x, y, commandId);
  const { frontierDecayAt: _decayAt, frontierDecayKind: _decayKind, captureHoldUntil: _hold, ...site } = withoutLandingWaystation(context.tiles.get(tileKey) ?? tile);
  const now = context.now();
  const afcTile: DomainTileState = { ...site, ownerId: actor.id, ownershipState: "SETTLED", afc: { ownerId: actor.id, status: "active", activatedAt: now } };
  context.replaceTileState(tileKey, afcTile, commandId);
  (actor.afcCampaign ??= {}).callDownsUsed = (actor.afcCampaign.callDownsUsed ?? 0) + 1;
  afcCampaignGuardCounters.callDownsLanded += 1;
  context.emitEvent({
    eventType: "TILE_DELTA_BATCH", commandId, playerId: actor.id,
    tileDeltas: [afcTile, ...flattened].map((entry) => context.tileDeltaFromState(liveTile(context, entry)))
  });
  context.emitEvent({ eventType: "DOMAIN_UPDATE", commandId: command.commandId, playerId: actor.id, payloadJson: JSON.stringify(afcPlayerStatePayload(actor)) });
  context.emitPlayerStateUpdate({ commandId, playerId: actor.id });
  // A new AFC opens 8 module sockets: call down any module copies that were waiting for one.
  ensurePlayerHasAfc(context, actor.id);
  context.runtimeLogInfo({ type: "afc_call_down", playerId: actor.id, commandId: command.commandId, tileKey }, "called down a free AFC");
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: actor.id });
}

const footprintKeys = (x: number, y: number): string[] => {
  const keys: string[] = [];
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) keys.push(simulationTileKey(wrapX(x + dx, WORLD_WIDTH), wrapY(y + dy, WORLD_HEIGHT)));
  return keys;
};
