import { STARTING_GOLD, STARTING_CAPITAL_MANPOWER_CAP } from "@border-empires/game-domain";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { RuntimeRespawnContext } from "../runtime-respawn-helpers.js";
import { ensurePlayerHasSpawnTerritory, preparePlayerRespawnNotice, respawnIfEliminated } from "../runtime-respawn-helpers.js";
import { abandonedStructureFields } from "../capture-structures/capture-structures.js";
import { emitRecoveryState } from "./afc-recovery.js";
import { redeployHouse } from "./redeploy-house.js";
import { creditManpower } from "../runtime-manpower-ceiling.js";
import { returnFlagToHouse } from "../regiments/flag-regiments-home.js";
import type { SimulationTileWireDelta } from "../runtime-types.js";

/** An explicit withdrawal forfeits territory, treasury and fielded manpower. House knowledge survives. */
export function withdrawAndRedeploy(context: RuntimeRespawnContext, command: CommandEnvelope): void {
  // A House with no land has nothing to withdraw: its way back is Redeploy (counted, captor named, treasury kept).
  const landlessHuman = context.players.get(command.playerId)?.isAi === false && context.summaryForPlayer(command.playerId).territoryTileKeys.size === 0;
  if (command.type === "REDEPLOY_HOUSE" || landlessHuman) return redeployHouse(context, command);
  const effectId = `system-runtime:afc-withdraw:${command.commandId}`;
  const actor = context.players.get(command.playerId);
  const summary = context.summaryForPlayer(command.playerId);
  const reject = (message: string): void => context.emitEvent({ eventType: "COMMAND_REJECTED", playerId: command.playerId, commandId: command.commandId, code: "WITHDRAW_INVALID", message });
  if (!actor || summary.controlledAfcCount > 0) return reject("Withdrawal requires losing your last AFC");
  if ([...summary.territoryTileKeys].some(key => context.locksByTile.has(key) || context.pendingSettlementsByTile.has(key))) return reject("Finish combat and cancel pending garrisons before withdrawing");
  // A human House redeploys only onto a viable landing site (owner, 2026-11-27), so it keeps its land
  // rather than withdraw into nothing on a full map. (AI Houses still land in the last-resort pass.)
  if (!actor.isAi && !ensurePlayerHasSpawnTerritory(context, actor.id, undefined, undefined, { probeOnly: true })) return reject("No landing site is free right now. Keep your land and try again later");
  const deltas = [];
  for (const key of [...summary.territoryTileKeys]) {
    const tile = context.tiles.get(key);
    if (!tile || tile.ownerId !== actor.id) continue;
    // An ally's flag here (muster-allied-ground) isn't the withdrawing House's to forfeit: its troops go home.
    const allyFlag = tile.muster && tile.muster.ownerId !== actor.id ? context.players.get(tile.muster.ownerId) : undefined;
    if (allyFlag && tile.muster) {
      returnFlagToHouse(allyFlag, tile.muster, tile.x, tile.y, context.now(), (p, amount) => creditManpower(p, amount, context.playerManpowerCap?.(p) ?? Number.POSITIVE_INFINITY));
      const cleared: SimulationTileWireDelta = { x: tile.x, y: tile.y, musterJson: "", forceVisibleForPlayerId: allyFlag.id };
      context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: `${effectId}:${allyFlag.id}`, playerId: allyFlag.id, tileDeltas: [cleared] });
    }
    const released = { ...tile, ownerId: undefined, ownershipState: undefined,
      frontierDecayAt: undefined, frontierDecayKind: undefined, captureHoldUntil: undefined,
      ...abandonedStructureFields(tile), muster: undefined };
    context.replaceTileState(key, released, effectId);
    deltas.push(context.tileDeltaFromState(released));
  }
  summary.waypointQueue.length = 0;
  summary.devQueue.length = 0;
  summary.claimContinuations.clear();
  actor.points = STARTING_GOLD;
  actor.manpower = STARTING_CAPITAL_MANPOWER_CAP;
  actor.manpowerBanked = 0;
  actor.waystationManpowerOverflow = 0;
  actor.afcRecovery = { globalLosses: actor.afcRecovery?.globalLosses ?? 0 };
  context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: effectId, playerId: actor.id, tileDeltas: deltas });
  // Marks the redeploy notice as a withdrawal (respawnIfEliminated keeps a pending notice).
  if (!actor.isAi) preparePlayerRespawnNotice(context, actor.id, "eliminated", effectId, { wasOnline: true, withdrawn: true });
  respawnIfEliminated(context, actor.id, effectId, { voluntary: true });
  if (context.summaryForPlayer(actor.id).ownedAfcTileKeys.size === 0) {
    actor.afcRecovery.requiredSince = context.now();
    actor.afcRecovery.cancellation = "Redeployment is waiting for a clear landing site. Press Redeploy to try again.";
  }
  emitRecoveryState(context, actor, effectId);
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: actor.id });
}
