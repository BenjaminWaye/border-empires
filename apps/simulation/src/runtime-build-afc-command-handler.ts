import { afcLandingPlanFor, afcLandingSite, orderAfcReplacement } from "./afc-owned-site/afc-recovery.js";
import { captureFortsForAfcLanding, demolishForAfcLanding } from "./afc-landing-footprint/afc-landing-demolition.js";
import { afcBuildCost } from "@border-empires/shared";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import { prepareAfcLandingFootprint } from "./afc-landing-footprint/afc-landing-footprint.js";
import { backfillMissingHouseModules, rebalanceOverfullAfcs } from "./afc-module-commissioning.js";
import { afcModuleDeliveryContextFor } from "./runtime-redeploy-afc-module-command-handler.js";
import { parseBuildAfcPayload } from "./runtime-command-parsers.js";
import type { RuntimeStructureCommandContext } from "./runtime-structure-command-handlers.js";
import { rejectCommand } from "./runtime-structure-command-handlers-reject.js";
import { simulationTileKey } from "./seed-state/seed-state.js";

export const handleBuildAfcCommand = (context: RuntimeStructureCommandContext, command: CommandEnvelope): void => {
  const actor = context.players.get(command.playerId);
  const payload = parseBuildAfcPayload(command.payloadJson);
  if (!actor || !payload) return rejectCommand(context, command, "BAD_COMMAND", "invalid AFC build command");
  const tileKey = simulationTileKey(payload.x, payload.y);
  const tile = context.tiles.get(tileKey);
  const ownedAfcCount = context.summaryForPlayer?.(actor.id).controlledAfcCount ?? [...context.tiles.values()].filter((entry) => entry.ownerId === actor.id && entry.afc?.ownerId === actor.id).length;
  // Replacements use the same durable delivery path for humans and AI.
  if (ownedAfcCount === 0) {
    const error = orderAfcReplacement(context, actor, command, payload.x, payload.y);
    if (error) return rejectCommand(context, command, "BUILD_INVALID", error);
    return;
  }
  if (context.summaryForPlayer && context.summaryForPlayer(actor.id).ownedAfcTileKeys.size === 0) {
    return rejectCommand(context, command, "AFC_REQUIRED", "Garrison your captured AFC before commissioning additional complexes");
  }
  // Same site rule as a replacement (owner request 2026-12-15): FRONTIER is fine outside a capture
  // hold, and landBuiltAfc settles the tile as the AFC lands.
  const site = afcLandingSite(context, actor.id, payload.x, payload.y);
  if (!tile || "problem" in site) {
    return rejectCommand(context, command, "BUILD_INVALID", `Can't land an AFC here: ${"problem" in site ? site.problem : "An AFC needs land you own"}`);
  }
  const cost = afcBuildCost(ownedAfcCount);
  if (actor.points < cost) return rejectCommand(context, command, "INSUFFICIENT_GOLD", `AFC needs ${cost} coin`);
  actor.points -= cost;
  landBuiltAfc(context, actor, tile, `system-runtime:afc-build:${command.commandId}`);
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: actor.id });
};

export function landBuiltAfc(context: RuntimeStructureCommandContext, actor: DomainPlayer, tile: DomainTileState, commandId: string, replacement = false): void {
  const tileKey = simulationTileKey(tile.x, tile.y);
  // Buildings in the way (never forts) are blown up first; hostile land in the footprint then follows
  // the centre's owner through the super-tile sync when the AFC is written, and hostile forts are
  // captured with their tiles (owner decisions 2026-12-19).
  const plan = afcLandingPlanFor(context, actor.id, tile.x, tile.y);
  const demolished = plan ? demolishForAfcLanding(context, plan, commandId) : { tileKeys: [], ownerIds: new Set<string>() };
  const footprint = prepareAfcLandingFootprint(context, tile.x, tile.y, commandId);
  const { frontierDecayAt: _decayAt, frontierDecayKind: _decayKind, captureHoldUntil: _hold, ...siteTile } = context.tiles.get(tileKey) ?? tile;
  const afcTile: DomainTileState = { ...siteTile, ownershipState: "SETTLED", afc: { ownerId: actor.id, status: "active", activatedAt: context.now() } };
  context.replaceTileState(tileKey, afcTile, commandId);
  const captured = plan ? captureFortsForAfcLanding(context, tileKey, actor.id, context.now(), commandId) : { tileKeys: [], ownerIds: new Set<string>() };
  // Restoring the lost capacity must not refill it as a newly acquired source: the tile write
  // above moved the cap snapshot with the cap (settleManpowerBeforeTileWrite, afc-regain-manpower.ts).
  if (replacement) actor.landingReserveGranted = true;
  // Read back the written tiles: the super-tile sync may have rewritten footprint members since.
  const changedKeys = new Set([tileKey, ...footprint.map((entry) => simulationTileKey(entry.x, entry.y)), ...demolished.tileKeys, ...captured.tileKeys]);
  const tileDeltas = [...changedKeys].flatMap((key) => { const latest = context.tiles.get(key); return latest ? [context.tileDeltaFromState(latest)] : []; });
  context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId: actor.id, tileDeltas });
  context.emitPlayerStateUpdate({ playerId: actor.id, commandId });
  // Every House that lost a building or land here gets a fresh player state (tile count, income, slots).
  const losers = new Set([...demolished.ownerIds, ...captured.ownerIds, ...(plan?.seize ?? []).map((entry) => entry.ownerId)]);
  for (const ownerId of losers) if (ownerId !== actor.id && context.players.has(ownerId)) context.emitPlayerStateUpdate({ playerId: ownerId, commandId });
  if (plan && (plan.demolish.length > 0 || plan.seize.length > 0 || captured.tileKeys.length > 0)) context.flushReachUpdates(`reach-update:${commandId}`);
  // A new AFC opens 8 slots: call down any module copies that were waiting for one.
  const delivery = afcModuleDeliveryContextFor(context);
  rebalanceOverfullAfcs(context, delivery, actor.id, commandId);
  backfillMissingHouseModules(context, delivery, actor.id, actor.techIds, commandId);
};
