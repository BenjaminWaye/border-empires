import type { CommandEnvelope } from "@border-empires/sim-protocol";
import {
  SOVEREIGN_SIEGE_ENGINE_STRIKE_COOLDOWN_MS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_POPULATION_LOSS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_RADIUS
} from "@border-empires/game-domain";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { parseSovereignSiegeEngineStrikePayload } from "../runtime-command-parsers.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { emitScorchMarks } from "../scorch-marks/scorch-marks-broadcast.js";
import { rejectCommand, type RuntimeMapCommandContext } from "../runtime-map-command-handlers.js";
import type { SimulationTileWireDelta } from "../runtime-types.js";
import { worldbreakerBlastTile, worldbreakerCraterTiles, type WorldbreakerTownHit } from "./worldbreaker-blast.js";

export const SOVEREIGN_SIEGE_ENGINE_STRIKE_ABILITY_KEY = "sovereign_siege_engine_strike";

// Worldbreaker Shot (owner ask 2026-12-17): free, once every 24h. The shell
// tears a crater over the 3x3 around the target (worldbreaker-blast.ts):
// buildings there are destroyed, towns lose 5M population and are destroyed
// if that empties them. The caster's own land and that of allies and truce
// partners is spared. Every player is told (and their map shakes) through one
// SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT broadcast per shot, sent as the
// engine starts to charge; the blast itself lands IMPACT_DELAY later, in step
// with the charge-and-fire effect clients play (worldbreaker-shot-timeline.ts).
// A restart inside that window loses the shot but leaves only the short
// charge cooldown, so it can simply be fired again.
export function handleSovereignSiegeEngineStrikeCommand(context: RuntimeMapCommandContext, command: CommandEnvelope): void {
  const actor = context.players.get(command.playerId);
  const payload = parseSovereignSiegeEngineStrikePayload(command.payloadJson);
  if (!actor || !payload) {
    rejectCommand(context, command, "BAD_COMMAND", "invalid command payload");
    return;
  }
  const anchorKey = simulationTileKey(payload.fromX, payload.fromY);
  const anchor = context.tiles.get(anchorKey);
  if (
    !anchor ||
    anchor.ownerId !== actor.id ||
    anchor.economicStructure?.ownerId !== actor.id ||
    anchor.economicStructure.type !== "SOVEREIGN_SIEGE_ENGINE" ||
    anchor.economicStructure.status !== "active"
  ) {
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
  if (context.getAbilityCooldownUntil(actor.id, SOVEREIGN_SIEGE_ENGINE_STRIKE_ABILITY_KEY) > now) {
    rejectCommand(context, command, "SOVEREIGN_SIEGE_ENGINE_STRIKE_INVALID", "ability on cooldown");
    return;
  }
  if (context.isTileShieldedByEnemyAegisDome(actor.id, payload.toX, payload.toY)) {
    rejectCommand(context, command, "SOVEREIGN_SIEGE_ENGINE_STRIKE_INVALID", "blocked by an Aegis Dome");
    return;
  }
  // Accepted. The engine charges and the shell flies for IMPACT_DELAY before
  // anything is hit; until then a short cooldown stops a second shot.
  context.setAbilityCooldownUntil(actor.id, SOVEREIGN_SIEGE_ENGINE_STRIKE_ABILITY_KEY, now + SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS);
  const spared = (ownerId: string | undefined): boolean =>
    Boolean(ownerId) && (ownerId === actor.id || actor.allies.has(ownerId!) || Boolean(actor.truces?.has(ownerId!)));
  const blast = (apply: boolean): BlastResult => runBlast(context, command, payload, spared, apply);
  // Every connected player hears the shot (and feels the ground shake) as it
  // starts charging, whatever their fog: the "__broadcast__" sentinel skips
  // per-player routing. What it will do is worked out now, for the news.
  const preview = blast(false);
  const headline = [...preview.towns].sort((a, b) => Number(b.destroyed) - Number(a.destroyed) || b.populationLost - a.populationLost)[0];
  const centerOwnerId = headline?.ownerId ?? context.tiles.get(simulationTileKey(payload.toX, payload.toY))?.ownerId;
  const targetOwner = centerOwnerId ? context.players.get(centerOwnerId) : undefined;
  context.emitPlayerMessage(
    { commandId: `${command.commandId}:bc`, playerId: "__broadcast__" },
    {
      type: "SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT",
      strikeId: `${command.commandId}:bc`,
      occurredAt: now,
      impactAt: now + SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS,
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
      targetOwnerName: targetOwner?.name ?? centerOwnerId ?? ""
    }
  );
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
  const land = (): void => {
    const impactAt = context.now();
    blast(true);
    context.setAbilityCooldownUntil(actor.id, SOVEREIGN_SIEGE_ENGINE_STRIKE_ABILITY_KEY, impactAt + SOVEREIGN_SIEGE_ENGINE_STRIKE_COOLDOWN_MS);
  };
  if (context.scheduleAfter) context.scheduleAfter(SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS, land);
  else land();
}

type BlastResult = { readonly towns: WorldbreakerTownHit[]; readonly structuresDestroyed: number };

/**
 * Works out (and with `apply`, carries out) the blast over the 3x3 crater as
 * the world stands now. Applying writes the struck tiles, sends their deltas
 * and leaves the crater and burnt ground every player sees for 24 h.
 */
function runBlast(
  context: RuntimeMapCommandContext,
  command: CommandEnvelope,
  payload: { fromX: number; fromY: number; toX: number; toY: number },
  spared: (ownerId: string | undefined) => boolean,
  apply: boolean
): BlastResult {
  const changedTiles: SimulationTileWireDelta[] = [];
  const towns: WorldbreakerTownHit[] = [];
  const scorched: Array<{ x: number; y: number }> = [];
  let structuresDestroyed = 0;
  for (const at of worldbreakerCraterTiles(payload.toX, payload.toY, SOVEREIGN_SIEGE_ENGINE_STRIKE_RADIUS, { width: WORLD_WIDTH, height: WORLD_HEIGHT })) {
    const key = simulationTileKey(at.x, at.y);
    const tile = context.tiles.get(key);
    if (!tile || tile.terrain !== "LAND" || spared(tile.ownerId)) continue;
    if (at.x !== payload.toX || at.y !== payload.toY) scorched.push(at);
    const outcome = worldbreakerBlastTile(tile, SOVEREIGN_SIEGE_ENGINE_STRIKE_POPULATION_LOSS);
    if (!outcome.changed) continue;
    structuresDestroyed += outcome.structuresDestroyed;
    if (outcome.town) towns.push(outcome.town);
    if (!apply) continue;
    context.replaceTileState(key, outcome.tile, command.commandId, command.playerId);
    changedTiles.push(context.tileDeltaFromState(outcome.tile));
  }
  if (!apply) return { towns, structuresDestroyed };
  if (changedTiles.length > 0) {
    context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: command.commandId, playerId: command.playerId, tileDeltas: changedTiles });
  }
  const now = context.now();
  emitScorchMarks(context.emitPlayerMessage, `${command.commandId}:crater`, now, "crater", [{ x: payload.toX, y: payload.toY }]);
  emitScorchMarks(context.emitPlayerMessage, command.commandId, now, "siege_engine", scorched);
  return { towns, structuresDestroyed };
}
