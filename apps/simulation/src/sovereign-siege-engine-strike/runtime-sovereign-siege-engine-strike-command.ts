import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import {
  SOVEREIGN_SIEGE_ENGINE_STRIKE_COOLDOWN_MS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_POPULATION_LOSS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_RADIUS
} from "@border-empires/game-domain";
import { WORLD_HEIGHT, WORLD_WIDTH, isNewcomerProtected } from "@border-empires/shared";
import { parseSovereignSiegeEngineStrikePayload } from "../runtime-command-parsers.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { emitScorchMarks } from "../scorch-marks/scorch-marks-broadcast.js";
import { rejectCommand, type RuntimeMapCommandContext } from "../runtime-map-command-handlers.js";
import { runtimeLogError } from "../runtime-log/runtime-log.js";
import type { SimulationTileWireDelta } from "../runtime-types.js";
import { grantWorldbreakerEngineReveal, grantWorldbreakerReveal, revokeWorldbreakerReveal } from "./worldbreaker-reveal.js";
import type { PendingTemporaryReveal } from "../temporary-reveal-tick/temporary-reveal-tick.js";
import { worldbreakerBlastTile, worldbreakerCraterTiles, type WorldbreakerTownHit } from "./worldbreaker-blast.js";

export const SOVEREIGN_SIEGE_ENGINE_STRIKE_ABILITY_KEY = "sovereign_siege_engine_strike";

type StrikePayload = { fromX: number; fromY: number; toX: number; toY: number };
type BlastResult = { readonly towns: WorldbreakerTownHit[]; readonly structuresDestroyed: number; readonly victimIds: ReadonlySet<string> };

// Worldbreaker Shot (owner ask 2026-12-17): free, once every 24h. The shell
// tears a crater over the 3x3 around the target (worldbreaker-blast.ts):
// buildings there are destroyed, towns lose 5M population and are destroyed
// if that empties them. Spared: the caster's own land, that of allies and
// truce partners, and any crater tile under an enemy Aegis Dome. The target
// may be fogged (never unexplored, which the client can't pick): the shooter
// gets a temporary look around it, and every other House one at the engine
// that fired (worldbreaker-reveal.ts). A town that survives never grows again. Every player
// is told (and their map shakes) through one
// SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT broadcast per shot, sent as the
// engine starts to charge; the blast lands IMPACT_DELAY later, in step with
// the charge-and-fire effect clients play (worldbreaker-shot-timeline.ts).
//
// The 24h cooldown is stamped on the engine itself (`bombardCooldownUntil`,
// the field Sky Dock uses), so it is saved with the tile and survives a
// restart and reaches the client. During the charge only a short in-memory
// cooldown blocks a second shot: a restart inside that window loses the shot
// without spending the 24h.
export function handleSovereignSiegeEngineStrikeCommand(context: RuntimeMapCommandContext, command: CommandEnvelope): void {
  const actor = context.players.get(command.playerId);
  const payload = parseSovereignSiegeEngineStrikePayload(command.payloadJson);
  if (!actor || !payload) {
    rejectCommand(context, command, "BAD_COMMAND", "invalid command payload");
    return;
  }
  if (!Number.isInteger(payload.toX) || !Number.isInteger(payload.toY) || payload.toX < 0 || payload.toY < 0 || payload.toX >= WORLD_WIDTH || payload.toY >= WORLD_HEIGHT) {
    rejectCommand(context, command, "SOVEREIGN_SIEGE_ENGINE_STRIKE_INVALID", "target is off the map");
    return;
  }
  const anchorKey = simulationTileKey(payload.fromX, payload.fromY);
  const anchor = activeEngine(context, actor.id, anchorKey);
  if (!anchor) {
    rejectCommand(context, command, "SOVEREIGN_SIEGE_ENGINE_STRIKE_INVALID", "select an active Sovereign Siege Engine");
    return;
  }
  if (!context.isStructurePowered(actor.id, anchorKey, "SOVEREIGN_SIEGE_ENGINE")) {
    rejectCommand(context, command, "SOVEREIGN_SIEGE_ENGINE_STRIKE_INVALID", "Sovereign Siege Engine requires a nearby Ambaric Transformer");
    return;
  }
  if (context.isStructureDormant(actor.id, anchorKey, "economicStructure")) {
    rejectCommand(context, command, "SOVEREIGN_SIEGE_ENGINE_STRIKE_INVALID", "Sovereign Siege Engine has no free resource slot");
    return;
  }
  const now = context.now();
  const cooldownUntil = Math.max(context.getAbilityCooldownUntil(actor.id, SOVEREIGN_SIEGE_ENGINE_STRIKE_ABILITY_KEY), anchor.economicStructure?.bombardCooldownUntil ?? 0);
  if (cooldownUntil > now) {
    rejectCommand(context, command, "SOVEREIGN_SIEGE_ENGINE_STRIKE_INVALID", "ability on cooldown");
    return;
  }
  // The client may aim at last-known fogged land: re-check it is still a rival's, so a stale
  // target is refused before any cooldown is spent and the look below is never a free scout.
  const target = context.tiles.get(simulationTileKey(payload.toX, payload.toY));
  if (!target || target.terrain !== "LAND" || !target.ownerId || isFriendlyOwner(actor, target.ownerId)) {
    rejectCommand(context, command, "SOVEREIGN_SIEGE_ENGINE_STRIKE_INVALID", "target is not enemy land");
    return;
  }
  if (isNewcomerProtected(target, now)) {
    rejectCommand(context, command, "SHIELDED", "a new House's first town and AFC can't be taken yet");
    return;
  }
  if (context.isTileShieldedByEnemyAegisDome(actor.id, payload.toX, payload.toY)) {
    rejectCommand(context, command, "SOVEREIGN_SIEGE_ENGINE_STRIKE_INVALID", "blocked by an Aegis Dome");
    return;
  }
  // Accepted. Until the shell lands, a short cooldown stops a second shot.
  context.setAbilityCooldownUntil(actor.id, SOVEREIGN_SIEGE_ENGINE_STRIKE_ABILITY_KEY, now + SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS);
  const preview = runBlast(context, command, payload, actor, false);
  announce(context, command, payload, actor, preview, now);
  // The target may be in fog: let the shooter watch it land and see the crater.
  const revealInput = context.worldbreakerRevealContext?.();
  const reveal = revealInput ? grantWorldbreakerReveal(revealInput, actor.id, payload.toX, payload.toY, now, command.commandId) : undefined;
  // Firing gives the engine's position away to everyone else.
  if (revealInput) grantWorldbreakerEngineReveal(revealInput, context.players.keys(), actor.id, payload.fromX, payload.fromY, now, command.commandId);
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
  const land = (): void => {
    try {
      landShot(context, command, payload, actor, anchorKey, reveal);
    } catch (err) {
      // Runs off a timer, outside command dispatch: never let it take the simulation down.
      runtimeLogError({ err, commandId: command.commandId, playerId: actor.id }, "worldbreaker shot impact failed");
    }
  };
  if (context.scheduleAfter) context.scheduleAfter(SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS, land);
  else land();
}

/** The caster's own land and that of allies and truce partners: never a target, always spared by the blast. */
const isFriendlyOwner = (actor: DomainPlayer, ownerId: string): boolean =>
  ownerId === actor.id || actor.allies.has(ownerId) || Boolean(actor.truces?.has(ownerId));

const activeEngine = (context: RuntimeMapCommandContext, actorId: string, anchorKey: string): DomainTileState | undefined => {
  const anchor = context.tiles.get(anchorKey);
  const engine = anchor?.economicStructure;
  return anchor && anchor.ownerId === actorId && engine?.ownerId === actorId && engine.type === "SOVEREIGN_SIEGE_ENGINE" && engine.status === "active"
    ? anchor
    : undefined;
};

/** The shell lands: blast the crater and start the 24h cooldown, unless the engine was lost while it charged. */
function landShot(context: RuntimeMapCommandContext, command: CommandEnvelope, payload: StrikePayload, actor: DomainPlayer, anchorKey: string, reveal?: PendingTemporaryReveal): void {
  const anchor = activeEngine(context, actor.id, anchorKey);
  if (!anchor?.economicStructure) {
    // Fizzled: no blast, so no look at the target either.
    const revealInput = context.worldbreakerRevealContext?.();
    if (reveal && revealInput) revokeWorldbreakerReveal(revealInput, reveal, command.commandId);
    return;
  }
  const impactAt = context.now();
  const result = runBlast(context, command, payload, actor, true);
  const cooldownUntil = impactAt + SOVEREIGN_SIEGE_ENGINE_STRIKE_COOLDOWN_MS;
  const stamped: DomainTileState = { ...anchor, economicStructure: { ...anchor.economicStructure, bombardCooldownUntil: cooldownUntil } };
  context.replaceTileState(anchorKey, stamped, command.commandId);
  context.worldbreakerRevealContext?.().noteFiredEngine?.(anchorKey);
  context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: command.commandId, playerId: actor.id, tileDeltas: [context.tileDeltaFromState(stamped)] });
  context.setAbilityCooldownUntil(actor.id, SOVEREIGN_SIEGE_ENGINE_STRIKE_ABILITY_KEY, cooldownUntil);
  for (const victimId of result.victimIds) {
    // A House whose only income town was in the crater still keeps a way to earn (the same guarantee as everywhere else).
    context.ensureGrossIncomeSettlementForPlayer?.(victimId, command.commandId);
    if (!context.players.get(victimId)?.isAi) context.emitEconomyUpdate?.(command, victimId);
  }
}

function announce(context: RuntimeMapCommandContext, command: CommandEnvelope, payload: StrikePayload, actor: DomainPlayer, preview: BlastResult, now: number): void {
  // The headline town is the one hit hardest (a destroyed town first).
  const headline = [...preview.towns].sort((a, b) => Number(b.destroyed) - Number(a.destroyed) || b.populationLost - a.populationLost)[0];
  const centerOwnerId = headline?.ownerId ?? context.tiles.get(simulationTileKey(payload.toX, payload.toY))?.ownerId;
  const targetOwner = centerOwnerId ? context.players.get(centerOwnerId) : undefined;
  // Every connected player hears the shot (and feels the ground shake) as it
  // starts charging, whatever their fog: the "__broadcast__" sentinel skips
  // per-player routing. What it will do is worked out now, for the news.
  context.emitPlayerMessage(
    { commandId: `${command.commandId}:bc`, playerId: "__broadcast__" },
    {
      type: "SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT",
      strikeId: `${command.commandId}:bc`,
      occurredAt: now,
      impactAt: now + SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS,
      casterId: actor.id,
      casterName: actor.name ?? actor.id,
      sourceX: payload.fromX,
      sourceY: payload.fromY,
      targetX: payload.toX,
      targetY: payload.toY,
      townName: headline?.name ?? "",
      populationTier: headline?.tierAfter ?? "TOWN",
      populationLost: preview.towns.reduce((sum, town) => sum + town.populationLost, 0),
      townDestroyed: Boolean(headline?.destroyed),
      townsHit: preview.towns.length,
      townsDestroyed: preview.towns.filter((town) => town.destroyed).length,
      structuresDestroyed: preview.structuresDestroyed,
      // Ids let the daily story show the profile display names the rest of the digest uses.
      ...(centerOwnerId ? { targetOwnerId: centerOwnerId } : {}),
      targetOwnerName: targetOwner?.name ?? centerOwnerId ?? ""
    }
  );
}

/**
 * Works out (and with `apply`, carries out) the blast over the 3x3 crater as
 * the world stands now. Applying writes the struck tiles, sends their deltas
 * and leaves the crater and burnt ground every player sees for 24 h.
 */
function runBlast(context: RuntimeMapCommandContext, command: CommandEnvelope, payload: StrikePayload, actor: DomainPlayer, apply: boolean): BlastResult {
  const spared = (tile: DomainTileState): boolean => {
    if (tile.ownerId && (isFriendlyOwner(actor, tile.ownerId) || isNewcomerProtected(tile, context.now()))) return true;
    return context.isTileShieldedByEnemyAegisDome(actor.id, tile.x, tile.y);
  };
  const changedTiles: SimulationTileWireDelta[] = [];
  const towns: WorldbreakerTownHit[] = [];
  const victimIds = new Set<string>();
  const scorched: Array<{ x: number; y: number }> = [];
  let structuresDestroyed = 0;
  for (const at of worldbreakerCraterTiles(payload.toX, payload.toY, SOVEREIGN_SIEGE_ENGINE_STRIKE_RADIUS, { width: WORLD_WIDTH, height: WORLD_HEIGHT })) {
    const key = simulationTileKey(at.x, at.y);
    const tile = context.tiles.get(key);
    if (!tile || tile.terrain !== "LAND" || spared(tile)) continue;
    if (at.x !== payload.toX || at.y !== payload.toY) scorched.push(at);
    const outcome = worldbreakerBlastTile(tile, SOVEREIGN_SIEGE_ENGINE_STRIKE_POPULATION_LOSS);
    if (!outcome.changed) continue;
    structuresDestroyed += outcome.structuresDestroyed;
    if (outcome.town) towns.push(outcome.town);
    if (tile.ownerId) victimIds.add(tile.ownerId);
    if (!apply) continue;
    context.replaceTileState(key, outcome.tile, command.commandId, command.playerId);
    changedTiles.push(context.tileDeltaFromState(outcome.tile));
  }
  if (!apply) return { towns, structuresDestroyed, victimIds };
  if (changedTiles.length > 0) {
    context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: command.commandId, playerId: command.playerId, tileDeltas: changedTiles });
  }
  const now = context.now();
  emitScorchMarks(context.emitPlayerMessage, `${command.commandId}:crater`, now, "crater", [{ x: payload.toX, y: payload.toY }]);
  emitScorchMarks(context.emitPlayerMessage, command.commandId, now, "siege_engine", scorched);
  return { towns, structuresDestroyed, victimIds };
}
