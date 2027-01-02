// AETHER_LANCE: purges a hostile settled/frontier tile within observatory range.
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import { hasAbilityAccess } from "./afc-module-build-access/afc-module-build-access.js";
import type { DomainTileState } from "@border-empires/game-domain";
import { isNewcomerProtected, razedWreckFieldsOnCapture } from "@border-empires/shared";
import { abandonedStructureFields } from "./capture-structures/capture-structures.js";
import { parseTilePayload } from "./runtime-command-parsers.js";
import { isAlliedOrTruced } from "./runtime-player-factory.js";
import { attackAlertDisplayName } from "./runtime-frontier-command.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import type { RuntimeAbilityCommandContext } from "./runtime-ability-command-handlers.js";

export function handleAetherLanceCommand(context: RuntimeAbilityCommandContext, command: CommandEnvelope): void {
  const reject = (code: string, message: string): void =>
    context.emitEvent({ eventType: "COMMAND_REJECTED", commandId: command.commandId, playerId: command.playerId, code, message });
  const actor = context.players.get(command.playerId);
  const payload = parseTilePayload(command.payloadJson);
  if (!actor || !payload) {
    reject("BAD_COMMAND", "invalid command payload");
    return;
  }
  const targetKey = simulationTileKey(payload.x, payload.y);
  const target = context.tiles.get(targetKey);
  if (!hasAbilityAccess(context, actor, "aether_lance")) {
    reject("AETHER_LANCE_INVALID", "requires Aether Resonance Core");
    return;
  }
  const targetIsPurgeableOwnership = target?.ownershipState === "SETTLED" || target?.ownershipState === "FRONTIER";
  if (
    !target ||
    target.terrain !== "LAND" ||
    !target.ownerId ||
    target.ownerId === actor.id ||
    isAlliedOrTruced(actor, target.ownerId) ||
    !targetIsPurgeableOwnership
  ) {
    reject("AETHER_LANCE_INVALID", "target hostile garrisoned or frontier land");
    return;
  }
  // A purge took a newcomer's base on the first night: the tile turned neutral without an attack (six-player playtest
  // 2027-01-06, pt-grandparent).
  if (isNewcomerProtected(target, context.now())) {
    reject("SHIELDED", "a new House's first town and AFC can't be taken yet");
    return;
  }
  if (context.isTileShieldedByEnemyAegisDome(actor.id, target.x, target.y)) {
    reject("AETHER_LANCE_INVALID", "blocked by an Aegis Dome");
    return;
  }
  if (context.isTileShieldedByEnemyObservatory(actor.id, target.x, target.y)) {
    reject("AETHER_LANCE_INVALID", "blocked by an Aether Tower");
    return;
  }
  const lanceNow = context.now();
  const lanceObservatoryKey = context.pickReadyOwnedObservatoryForTarget(actor.id, target.x, target.y, lanceNow);
  if (!lanceObservatoryKey) {
    reject("AETHER_LANCE_INVALID", "no ready aether tower in range");
    return;
  }
  context.spendObservatoryShot(
    lanceObservatoryKey,
    lanceNow,
    command.commandId,
    command.playerId
  );
  const hadMuster = Boolean(target.muster);
  const updatedTile: DomainTileState = {
    ...target,
    ownerId: undefined,
    ownershipState: undefined,
    frontierDecayAt: undefined,
    frontierDecayKind: undefined,
    // The purge strikes the structures too, razing them as a capture does:
    // a Relay Beacon or siege engine is destroyed (a finished one leaves its
    // burning 24h wreck, as on capture -- plain abandoning leaves none), and
    // anything still under construction is lost (a fort upgrade falls back
    // to its standing tier). Without this a half-built beacon sat
    // on the neutral tile forever -- completion bails once the tile has no
    // owner -- and blocked the site.
    ...abandonedStructureFields(target),
    ...razedWreckFieldsOnCapture(target, lanceNow),
    // Purging ownership destroys any muster flag staged on the tile — the
    // accumulated manpower is lost, not refunded.
    muster: undefined
  };
  context.replaceTileState(targetKey, updatedTile, command.commandId, actor.id);
  context.emitEvent({
    eventType: "TILE_DELTA_BATCH",
    commandId: command.commandId,
    playerId: command.playerId,
    tileDeltas: [context.tileDeltaFromState(updatedTile)]
  });
  if (hadMuster) {
    context.emitEvent({
      eventType: "TILE_DELTA_BATCH",
      commandId: `${command.commandId}:bc`,
      playerId: "__broadcast__",
      tileDeltas: [{ x: updatedTile.x, y: updatedTile.y, ownerId: updatedTile.ownerId, ownershipState: updatedTile.ownershipState, musterJson: "" }]
    });
  }
  if (target.muster) context.onFlagPurged?.({ commandId: command.commandId, x: target.x, y: target.y, muster: target.muster, takenBy: actor.id, purged: true });
  // Purging the tile can strand the defender's other frontier tiles that
  // routed through it back to a settled tile or dock -- same re-check as
  // UNCAPTURE_TILE and combat capture.
  context.applyEncirclement([targetKey], target.ownerId, command.commandId, { bfsCap: 2000, takenById: actor.id });
  // target.ownerId was checked non-empty and hostile (not the caster, not
  // allied/truced) above, so this always addresses a real defender.
  context.emitEvent({
    eventType: "PLAYER_MESSAGE",
    commandId: command.commandId,
    playerId: target.ownerId,
    messageType: "AETHER_PURGE_ALERT",
    payloadJson: JSON.stringify({
      type: "AETHER_PURGE_ALERT",
      attackerId: actor.id,
      attackerName: attackAlertDisplayName(actor.id, actor.name),
      x: target.x,
      y: target.y
    })
  });
  context.emitPlayerMessage(command, {
    type: "PLAYER_UPDATE",
    points: actor.points,
    strategicResources: actor.strategicResources
  });
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
}
