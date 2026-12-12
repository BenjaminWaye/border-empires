import type { RuntimeDiplomacySettlementContext } from "./runtime-diplomacy-settlement-command.js";
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import {
  AEGIS_LOCK_COOLDOWN_MS,
  AEGIS_LOCK_DURATION_MS,
  SKY_DOCK_BOMBARD_BASE_MISS_CHANCE,
  SKY_DOCK_BOMBARD_COOLDOWN_MS,
  SKY_DOCK_BOMBARD_FORT_MISS_BONUS,
  SKY_DOCK_BOMBARD_GOLD_COST,
  SKY_DOCK_BOMBARD_MAX_MISS_CHANCE,
  SKY_DOCK_BOMBARD_RANGE,
  ASTRAL_DOCK_LAUNCH_COOLDOWN_MS,
  ASTRAL_DOCK_LAUNCH_DURATION_MS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_COOLDOWN_MS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_GOLD_COST,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_POPULATION_LOSS_RATIO
} from "@border-empires/game-domain";
import { AEGIS_LOCK_ACTIVE_UNTIL_KEY, ASTRAL_DOCK_LAUNCH_ACTIVE_UNTIL_KEY } from "./runtime-ability-helpers.js";
import {
  parseAegisLockPayload,
  parseSkyDockBombardPayload,
  parseAstralDockLaunchPayload,
  parseSovereignSiegeEngineStrikePayload
} from "./runtime-command-parsers.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import { emitScorchMarks } from "./scorch-marks/scorch-marks-broadcast.js";
import type { EconomicStructureType } from "@border-empires/shared";
import type { SimulationTileWireDelta } from "./runtime-types.js";

export type RuntimeMapCommandContext = Pick<RuntimeDiplomacySettlementContext, "resourceSupply" | "settleEconomy" | "emitEconomyUpdate" | "personalImpactEntries" | "isTileLocked"> & {
  players: Map<string, DomainPlayer>;
  tiles: Map<string, DomainTileState>;
  ownedAfcTileKeys?: (playerId: string) => Iterable<string>;
  now: () => number;
  emitEvent: (event: SimulationEvent) => void;
  ownedLandWithinRange: (playerId: string, x: number, y: number, range: number) => boolean;
  pickReadyOwnedObservatoryForTarget: (playerId: string, targetX: number, targetY: number, now: number) => string | undefined;
  spendObservatoryShot: (tileKey: string, now: number, commandId: string, playerId: string) => void;
  replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string, strikeByPlayerId?: string) => void;
  // Re-checks a victim's frontier connectivity after SKY_DOCK_BOMBARD stripped some of their tiles.
  applyEncirclement: (changedKeys: string[], playerId: string, commandId: string, options?: { bfsCap?: number }) => void;
  tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
  bumpTerrainEpoch: () => void;
  isStructurePowered: (ownerId: string, tileKey: string, structureType: EconomicStructureType) => boolean;
  // §5.4: true when the structure's own resource demand isn't covered by
  // supply — a dormant monument/ability structure can't fire its command,
  // same as isStructurePowered's Ambaric Transformer check but for slot dormancy.
  isStructureDormant: (playerId: string, tileKey: string, field: "economicStructure" | "observatory") => boolean;
  isTileShieldedByEnemyAegisDome: (actorId: string, targetX: number, targetY: number) => boolean;
  isTileBombardBlockedByRadar: (actorId: string, targetX: number, targetY: number) => boolean;
  emitPlayerMessage: (command: Pick<CommandEnvelope, "commandId" | "playerId">, payload: Record<string, unknown>) => void;
  getAbilityCooldownUntil: (playerId: string, abilityKey: string) => number;
  setAbilityCooldownUntil: (playerId: string, abilityKey: string, untilMs: number) => void;
  // §20: durable per-player event log — see @border-empires/game-domain's
  // appendPlayerEventLogEntry for the append+cap implementation.
  appendPlayerEventLogEntry: (
    player: DomainPlayer,
    input: { type: "IMPERIAL_EXCHANGE_LEVY_HIT" | "IMPERIAL_EXCHANGE_LEVY_CAST"; text: string; occurredAt: number; x?: number; y?: number }
  ) => void;
  // SET_AUTO_SETTLE_PREFS follow-up: drops queued tiles in categories switched off and, when one was
  // switched on, rescans the frontier and starts those settles. Optional so fixtures stay valid.
  onAutoSettlePrefsChanged?: (playerId: string, switchedOn: boolean) => void;
};

// CREATE_MOUNTAIN / REMOVE_MOUNTAIN live in their own module (500-line cap);
// re-exported so callers keep importing every map-command handler from here.
export { handleCreateMountainCommand, handleRemoveMountainCommand } from "./runtime-terrain-shaping-command-handlers/runtime-terrain-shaping-command-handlers.js";

export function rejectCommand(
  context: RuntimeMapCommandContext,
  command: CommandEnvelope,
  code: string,
  message: string
): void {
  context.emitEvent({
    eventType: "COMMAND_REJECTED",
    commandId: command.commandId,
    playerId: command.playerId,
    code,
    message
  });
}

export function handleSkyDockBombardCommand(context: RuntimeMapCommandContext, command: CommandEnvelope): void {
  const actor = context.players.get(command.playerId);
  const payload = parseSkyDockBombardPayload(command.payloadJson);
  if (!actor || !payload) {
    rejectCommand(context, command, "BAD_COMMAND", "invalid command payload");
    return;
  }
  const skyDockKey = simulationTileKey(payload.fromX, payload.fromY);
  const skyDock = context.tiles.get(skyDockKey);
  const skyDockStructure = skyDock?.economicStructure;
  if (
    !skyDock ||
    skyDock.ownerId !== actor.id ||
    !skyDockStructure ||
    skyDockStructure.ownerId !== actor.id ||
    skyDockStructure.type !== "SKY_DOCK" ||
    skyDockStructure.status !== "active"
  ) {
    rejectCommand(context, command, "SKY_DOCK_BOMBARD_INVALID", "select an active sky dock first");
    return;
  }
  if (Math.max(Math.abs(payload.toX - payload.fromX), Math.abs(payload.toY - payload.fromY)) > SKY_DOCK_BOMBARD_RANGE) {
    rejectCommand(context, command, "SKY_DOCK_BOMBARD_INVALID", "target must be within 30 tiles of the sky dock");
    return;
  }
  if (!context.isStructurePowered(actor.id, skyDockKey, "SKY_DOCK")) {
    rejectCommand(context, command, "SKY_DOCK_BOMBARD_INVALID", "sky dock requires a nearby Ambaric Transformer");
    return;
  }
  if (context.isStructureDormant(actor.id, skyDockKey, "economicStructure")) {
    rejectCommand(context, command, "SKY_DOCK_BOMBARD_INVALID", "sky dock has no free resource slot");
    return;
  }
  const now = context.now();
  const bombardCooldownUntil = skyDockStructure.bombardCooldownUntil ?? 0;
  if (bombardCooldownUntil > now) {
    rejectCommand(context, command, "SKY_DOCK_BOMBARD_INVALID", "sky dock bombardment on cooldown");
    return;
  }
  if (context.isTileBombardBlockedByRadar(actor.id, payload.toX, payload.toY)) {
    rejectCommand(context, command, "SKY_DOCK_BOMBARD_INVALID", "blocked by a Resonance Grid");
    return;
  }
  if (actor.points < SKY_DOCK_BOMBARD_GOLD_COST) {
    rejectCommand(context, command, "SKY_DOCK_BOMBARD_INVALID", "insufficient coin for bombardment");
    return;
  }
  actor.points -= SKY_DOCK_BOMBARD_GOLD_COST;
  const changedTiles: SimulationTileWireDelta[] = [];
  const broadcastMusterClears: SimulationTileWireDelta[] = [];
  const hitTileKeysByOwner = new Map<string, string[]>();
  const tileOutcomes: Array<{ dx: number; dy: number; outcome: "hit" | "miss" }> = [];
  const scorchedTiles: Array<{ x: number; y: number }> = [];
  let targetableTiles = 0;
  let hitTiles = 0;
  let missedTiles = 0;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const tileKey = simulationTileKey(payload.toX + dx, payload.toY + dy);
      const tile = context.tiles.get(tileKey);
      if (!tile || tile.terrain !== "LAND" || !tile.ownerId || tile.ownerId === actor.id || (actor.allies.has(tile.ownerId) || actor.truces?.has(tile.ownerId))) continue;
      targetableTiles += 1;
      const missChance = Math.min(
        SKY_DOCK_BOMBARD_BASE_MISS_CHANCE + (tile.fort ? SKY_DOCK_BOMBARD_FORT_MISS_BONUS : 0),
        SKY_DOCK_BOMBARD_MAX_MISS_CHANCE
      );
      if (Math.random() < missChance) {
        missedTiles += 1;
        tileOutcomes.push({ dx, dy, outcome: "miss" });
        continue;
      }
      hitTiles += 1;
      tileOutcomes.push({ dx, dy, outcome: "hit" });
      scorchedTiles.push({ x: tile.x, y: tile.y });
      const victimHits = hitTileKeysByOwner.get(tile.ownerId);
      if (victimHits) victimHits.push(tileKey);
      else hitTileKeysByOwner.set(tile.ownerId, [tileKey]);
      const hadMuster = Boolean(tile.muster);
      const updatedTile: DomainTileState = {
        ...tile,
        ownerId: undefined,
        ownershipState: undefined,
        frontierDecayAt: undefined,
        frontierDecayKind: undefined,
        // Bombing out a tile's ownership destroys any muster flag staged on
        // it — the accumulated manpower is lost, not refunded.
        muster: undefined
      };
      context.replaceTileState(tileKey, updatedTile, command.commandId, actor.id);
      // musterJson isn't in tileDeltaFromState's output, so it must be stamped on explicitly here too, not just below, or the bomber's own delta never clears their cached muster view.
      changedTiles.push({ ...context.tileDeltaFromState(updatedTile), ...(hadMuster ? { musterJson: "" } : {}) });
      if (hadMuster) {
        broadcastMusterClears.push({ x: updatedTile.x, y: updatedTile.y, ownerId: updatedTile.ownerId, ownershipState: updatedTile.ownershipState, musterJson: "" });
      }
    }
  }
  // Stamp cooldown on the sky dock tile and broadcast it
  const updatedSkyDock: DomainTileState = {
    ...skyDock,
    economicStructure: {
      ...skyDockStructure,
      bombardCooldownUntil: now + SKY_DOCK_BOMBARD_COOLDOWN_MS
    }
  };
  context.replaceTileState(skyDockKey, updatedSkyDock, command.commandId);
  changedTiles.push(context.tileDeltaFromState(updatedSkyDock));
  context.emitEvent({
    eventType: "TILE_DELTA_BATCH",
    commandId: command.commandId,
    playerId: command.playerId,
    tileDeltas: changedTiles
  });
  if (broadcastMusterClears.length > 0) {
    context.emitEvent({
      eventType: "TILE_DELTA_BATCH",
      commandId: `${command.commandId}:bc`,
      playerId: "__broadcast__",
      tileDeltas: broadcastMusterClears
    });
  }
  // Bombed-out tiles can strand each victim's other frontier tiles; the
  // victim's own deltas above already went out, so any cut-off emits after.
  for (const [victimId, hitKeys] of hitTileKeysByOwner) {
    context.applyEncirclement(hitKeys, victimId, command.commandId, { bfsCap: 2000 });
  }
  context.emitPlayerMessage(command, {
    type: "PLAYER_UPDATE",
    points: actor.points,
    strategicResources: actor.strategicResources
  });
  context.emitPlayerMessage(command, {
    type: "SKY_DOCK_BOMBARD_RESULT",
    x: payload.toX,
    y: payload.toY,
    targetableTiles,
    hitTiles,
    missedTiles,
    tiles: tileOutcomes
  });
  // Every hit leaves burnt ground that every player sees for 24 h.
  emitScorchMarks(context.emitPlayerMessage, command.commandId, now, "bombard", scorchedTiles);
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
}

// §15: Imperial Exchange Levy — moved to runtime-imperial-exchange-levy-command.ts
// (already over the 500-line soft cap here; see scripts/check-file-line-limits.mjs).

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
  // Worldbreaker Ignition (tech "worldbreaker-fire") was cut — the strike
  // ability now fires immediately once Sovereign Siege Engine is built, gated only by
  // owning an active, powered monument (checked above/below).
  if (!context.isStructurePowered(actor.id, anchorKey, "SOVEREIGN_SIEGE_ENGINE")) {
    rejectCommand(context, command, "SOVEREIGN_SIEGE_ENGINE_STRIKE_INVALID", "Sovereign Siege Engine requires a nearby Ambaric Transformer");
    return;
  }
  if (context.isStructureDormant(actor.id, anchorKey, "economicStructure")) {
    rejectCommand(context, command, "SOVEREIGN_SIEGE_ENGINE_STRIKE_INVALID", "Sovereign Siege Engine has no free resource slot");
    return;
  }
  const now = context.now();
  if (context.getAbilityCooldownUntil(actor.id, "sovereign_siege_engine_strike") > now) {
    rejectCommand(context, command, "SOVEREIGN_SIEGE_ENGINE_STRIKE_INVALID", "ability on cooldown");
    return;
  }
  const targetKey = simulationTileKey(payload.toX, payload.toY);
  if (context.isTileShieldedByEnemyAegisDome(actor.id, payload.toX, payload.toY)) {
    rejectCommand(context, command, "SOVEREIGN_SIEGE_ENGINE_STRIKE_INVALID", "blocked by an Aegis Dome");
    return;
  }
  if (actor.points < SOVEREIGN_SIEGE_ENGINE_STRIKE_GOLD_COST) {
    rejectCommand(context, command, "SOVEREIGN_SIEGE_ENGINE_STRIKE_INVALID", "insufficient coin");
    return;
  }
  actor.points -= SOVEREIGN_SIEGE_ENGINE_STRIKE_GOLD_COST;
  const target = context.tiles.get(targetKey);
  if (target) {
    let updated: DomainTileState = target;
    if (target.economicStructure && target.economicStructure.ownerId !== actor.id) {
      updated = { ...updated, economicStructure: undefined };
    }
    if (target.town && (target.ownershipState === "SETTLED" || target.ownershipState === "FRONTIER") && target.ownerId !== actor.id) {
      const pop = typeof target.town.population === "number" ? target.town.population : 0;
      const loss = Math.floor(pop * SOVEREIGN_SIEGE_ENGINE_STRIKE_POPULATION_LOSS_RATIO);
      let nextTier = updated.town!.populationTier;
      if (loss > 0) {
        const newPop = Math.max(1, pop - loss);
        const currentTier = updated.town!.populationTier;
        if (currentTier !== "SETTLEMENT") {
          if (newPop >= 5_000_000) nextTier = "METROPOLIS";
          else if (newPop >= 1_000_000) nextTier = "GREAT_CITY";
          else if (newPop >= 100_000) nextTier = "CITY";
          else nextTier = "TOWN";
        }
        updated = { ...updated, town: { ...updated.town!, population: newPop, populationTier: nextTier } };
      }
      // Tell every connected player a Sovereign Siege Engine leveled a city, regardless
      // of their fog-of-war visibility — this bypasses normal per-player
      // TILE_DELTA_BATCH visibility filtering via the "__broadcast__" sentinel
      // (same mechanism handleSetMusterCommand uses in
      // runtime-structure-lifecycle-command-handlers.ts).
      const townOwner = target.ownerId ? context.players.get(target.ownerId) : undefined;
      context.emitPlayerMessage(
        { commandId: `${command.commandId}:bc`, playerId: "__broadcast__" },
        {
          type: "SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT",
          strikeId: `${command.commandId}:bc`,
          occurredAt: now,
          casterName: actor.name ?? actor.id,
          targetX: payload.toX,
          targetY: payload.toY,
          townName: target.town.name ?? "",
          populationTier: nextTier,
          populationLost: loss,
          targetOwnerName: townOwner?.name ?? target.ownerId ?? "unknown"
        }
      );
    }
    if (updated !== target) {
      context.replaceTileState(targetKey, updated, command.commandId);
      context.emitEvent({
        eventType: "TILE_DELTA_BATCH",
        commandId: command.commandId,
        playerId: command.playerId,
        tileDeltas: [context.tileDeltaFromState(updated)]
      });
    }
  }
  emitScorchMarks(context.emitPlayerMessage, command.commandId, now, "siege_engine", [{ x: target?.x ?? payload.toX, y: target?.y ?? payload.toY }]);
  context.setAbilityCooldownUntil(actor.id, "sovereign_siege_engine_strike", now + SOVEREIGN_SIEGE_ENGINE_STRIKE_COOLDOWN_MS);
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
}

export function handleAegisLockCommand(context: RuntimeMapCommandContext, command: CommandEnvelope): void {
  const actor = context.players.get(command.playerId);
  const payload = parseAegisLockPayload(command.payloadJson);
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
    anchor.economicStructure.type !== "AEGIS_DOME" ||
    anchor.economicStructure.status !== "active"
  ) {
    rejectCommand(context, command, "AEGIS_LOCK_INVALID", "select an active Aegis Dome");
    return;
  }
  if (!context.isStructurePowered(actor.id, anchorKey, "AEGIS_DOME")) {
    rejectCommand(context, command, "AEGIS_LOCK_INVALID", "Aegis Dome requires a nearby Ambaric Transformer");
    return;
  }
  if (context.isStructureDormant(actor.id, anchorKey, "economicStructure")) {
    rejectCommand(context, command, "AEGIS_LOCK_INVALID", "Aegis Dome has no free resource slot");
    return;
  }
  const now = context.now();
  if (context.getAbilityCooldownUntil(actor.id, "aegis_lock") > now) {
    rejectCommand(context, command, "AEGIS_LOCK_INVALID", "ability on cooldown");
    return;
  }
  context.setAbilityCooldownUntil(actor.id, AEGIS_LOCK_ACTIVE_UNTIL_KEY, now + AEGIS_LOCK_DURATION_MS);
  context.setAbilityCooldownUntil(actor.id, "aegis_lock", now + AEGIS_LOCK_COOLDOWN_MS);
  context.emitPlayerMessage(command, {
    type: "AEGIS_LOCK_ACTIVATED",
    x: payload.fromX,
    y: payload.fromY,
    activeUntil: now + AEGIS_LOCK_DURATION_MS
  });
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
}

export function handleAstralDockLaunchCommand(context: RuntimeMapCommandContext, command: CommandEnvelope): void {
  const actor = context.players.get(command.playerId);
  const payload = parseAstralDockLaunchPayload(command.payloadJson);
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
    anchor.economicStructure.type !== "ASTRAL_DOCK" ||
    anchor.economicStructure.status !== "active"
  ) {
    rejectCommand(context, command, "ASTRAL_DOCK_LAUNCH_INVALID", "select an active Astral Dock");
    return;
  }
  if (!context.isStructurePowered(actor.id, anchorKey, "ASTRAL_DOCK")) {
    rejectCommand(context, command, "ASTRAL_DOCK_LAUNCH_INVALID", "Astral Dock requires a nearby Ambaric Transformer");
    return;
  }
  if (context.isStructureDormant(actor.id, anchorKey, "economicStructure")) {
    rejectCommand(context, command, "ASTRAL_DOCK_LAUNCH_INVALID", "Astral Dock has no free resource slot");
    return;
  }
  const now = context.now();
  if (context.getAbilityCooldownUntil(actor.id, ASTRAL_DOCK_LAUNCH_ACTIVE_UNTIL_KEY) > now) {
    rejectCommand(context, command, "ASTRAL_DOCK_LAUNCH_INVALID", "current satellite is still aloft");
    return;
  }
  if (context.getAbilityCooldownUntil(actor.id, "astral_dock_launch") > now) {
    rejectCommand(context, command, "ASTRAL_DOCK_LAUNCH_INVALID", "ability on cooldown");
    return;
  }
  context.setAbilityCooldownUntil(actor.id, ASTRAL_DOCK_LAUNCH_ACTIVE_UNTIL_KEY, now + ASTRAL_DOCK_LAUNCH_DURATION_MS);
  context.setAbilityCooldownUntil(actor.id, "astral_dock_launch", now + ASTRAL_DOCK_LAUNCH_COOLDOWN_MS);
  context.emitPlayerMessage(command, {
    type: "ASTRAL_DOCK_LAUNCH_ACTIVATED",
    x: payload.fromX,
    y: payload.fromY,
    activeUntil: now + ASTRAL_DOCK_LAUNCH_DURATION_MS
  });
  context.emitEvent({ eventType: "COMMAND_RESOLVED", commandId: command.commandId, playerId: command.playerId });
}
