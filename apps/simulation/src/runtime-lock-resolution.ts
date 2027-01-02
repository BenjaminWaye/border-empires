import { takenByTile, type HouseTakenBy } from "./house-fallen/house-fallen-notice.js";
import { launchTileStakeHolder } from "./allied-flag-supply/allied-flag-supply.js";
import { applyWinningTileCapture } from "./runtime-winning-capture.js";
import { countWonAttack } from "./achievements/achievement-counters.js";
import { applyBreakthroughCapture } from "./afc-specializations/afc-breakthrough-capture.js";
import { awardFlagMomentum, fortWardIsReady, consumeFortWard } from "./afc-specializations/afc-battle-effects.js";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { CombatBroadcastPayload, SimulationEvent } from "@border-empires/sim-protocol";
import {
  FRONTIER_CLAIM_COST,
  battlePresentationFor,
  warScarFieldsAfterBattle
} from "@border-empires/shared";
import { afcCapturePlunderGold, afcPlanetaryDefenseBounty, withAfcCapturePlunder } from "./afc-capture-plunder/afc-capture-plunder.js";
import { additiveEffectForPlayer } from "./tech-domain-bridge/tech-domain-bridge.js";
import type { PlayerRuntimeSummary } from "./player-runtime-summary.js";
import { launchTileHeldByRegiments } from "./regiments/regiment-holds-launch-tile.js";
import { moveMarchToCapture } from "./regiments/regiment-march-move.js";
import { resolveLostOrigin } from "./runtime-lock-resolution-lost-origin.js";
import { applyCombatEncirclement } from "./runtime-lock-resolution-encirclement.js";
import { applyShieldConsumptionAndReveal } from "./runtime-lock-resolution-shield-reveal.js";
import { applyResourceTileSteal } from "./runtime-resource-steal.js";
import { withPlanetaryDefenseChangeStates } from "./planetary-defense-camps/camp-rules.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import type { LockRecord, LockedCombatResolution, SimulationTileWireDelta } from "./runtime-types.js";
import type { PersonalImpactDock, PersonalImpactMuster, PersonalImpactTown } from "./personal-impact-log/personal-impact-log.js";
import { creditManpower } from "./runtime-manpower-ceiling.js";
import { CombatLockIndex } from "./combat-lock-index/combat-lock-index.js";
import type { TerritoryFlip } from "./territory-flip-log/territory-flip-log.js";

export type RuntimeLockResolutionContext = {
  hasPendingClaim?: (key: string) => boolean;
  isFortDormant?: (ownerId: string, key: string) => boolean;
  players: Map<string, DomainPlayer>;
  tiles: Map<string, DomainTileState>;
  locksByTile: CombatLockIndex;
  locksByCommandId: Map<string, LockRecord>;
  musterReservedByKey: Map<string, number>;
  now: () => number;
  emitEvent: (event: SimulationEvent) => void;
  emitPlayerStateUpdate: (command: { commandId: string; playerId: string }) => void;
  replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string) => void;
  tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
  buildCaptureRevealTileDeltas: (playerId: string, centerX: number, centerY: number) => SimulationTileWireDelta[];
  buildLockedCombatResolution: (lock: LockRecord) => LockedCombatResolution | undefined;
  isTileShieldedByAegisLock: (actorId: string, targetX: number, targetY: number) => boolean;
  consumeOriginMuster: (originKey: string, playerId: string, amount: number, committed?: number, won?: boolean) => void;
  /** A battle between regiments resolved: the defender's regiments take their losses, both Houses get a report. */
  onRegimentBattle?: (input: { lock: LockRecord; defenderId: string; battle: NonNullable<LockedCombatResolution["regimentBattle"]>; attackerWon: boolean }) => void;
  applyLockedManpowerDelta: (player: DomainPlayer, manpowerDelta: number) => number;
  applySettledCapturePlunder: (input: { attacker: DomainPlayer; defender: DomainPlayer; gold: number; defenderGoldLoss: number }) => void;
  playerManpowerCap: (player: DomainPlayer) => number;
  extendFortPatrolGrace: (tileKey: string, graceUntil: number) => void;
  clearFortPatrolGrace: (tileKey: string) => void;
  onCaptureRevealBuilt: ((sample: { commandId: string; playerId: string; tileCount: number; durationMs: number }) => void) | undefined;
  /** Live Planetary Defense camps (a captured town/dock only founds a camp below the cap). */
  planetaryDefenseCampCount: () => number;
  applyEncirclement: (changedKeys: string[], playerId: string, commandId: string, options?: { bfsCap?: number; skipCutOff?: boolean; claimantId?: string; deferEliminationCheck?: boolean }) => void;
  applyEncirclementForExpand: (targetKey: string, playerId: string, commandId: string, options?: { bfsCap?: number }) => void;
  relocateSettlementForPlayer: (playerId: string, commandId: string, population: number) => boolean;
  summaryForPlayer: (playerId: string) => PlayerRuntimeSummary;
  respawnPlayerOnUnownedLand: (playerId: string, commandId: string) => boolean;
  respawnIfEliminated: (playerId: string, commandId: string, takenBy?: HouseTakenBy) => void;
  ensureGrossIncomeSettlementForPlayer: (playerId: string, commandId: string) => boolean;
  applyBreachToNeighbors?: ((capturedTile: DomainTileState, attackerId: string) => DomainTileState[]) | undefined;
  // Activates a dormant waystation (see server-worldgen-waystations.ts / the
  // Tile.waystation feature) the first time a player expands onto its tile:
  // grants one reward. No-op if the tile has no waystation or it
  // was already activated.
  maybeActivateWaystation: (targetKey: string, x: number, y: number, playerId: string, commandId: string) => void;
  // Drains a server-durable "claim continuation" (see player-runtime-
  // summary.ts / runtime-claim-continuation-command-handlers.ts) registered
  // for this tile, if any -- i.e. auto-SETTLE (+ auto-BUILD) it now that a
  // winning EXPAND actually landed ownership. No-op if none was registered.
  maybeDrainClaimContinuation: (targetKey: string, x: number, y: number, playerId: string) => void;
  // True when a tile this player just took sits beyond their own reach and
  // outside any actively contested reach zone (see isTileBeyondReach in
  // runtime-reach-out-of-reach.ts). Only drives the captured town/dock
  // auto-settle below -- out-of-reach FRONTIER no longer decays.
  isTileBeyondReach: (playerId: string, x: number, y: number) => boolean;
  // True when the tile is inside this player's own reach border. A contested zone
  // is not "beyond reach" but is not the player's own reach either, and only the
  // latter lets a captured building auto-settle (manual SETTLE's own rule).
  isPlayerTileInOwnReach: (playerId: string, x: number, y: number) => boolean;
  // Out-of-reach auto-settle for a captured/claimed town or dock tile (see
  // runtime.ts's canAutoSettleCapturedAnchor / autoSettleCapturedAnchor).
  // Pure eligibility check first (can the player pay + do they have a free
  // development slot), then the mutating start.
  canAutoSettleCapturedAnchor: (playerId: string) => boolean;
  // Player's "towns" auto-settle opt-in (auto-settle-prefs.ts); optional so fixtures stay valid. Gates only town/dock anchors, not captured buildings.
  isTownAutoSettleAllowed?: (playerId: string) => boolean;
  autoSettleCapturedAnchor: (playerId: string, targetKey: string, target: DomainTileState, commandId: string) => void;
  // Server-side waypoint/expand-queue auto-drain (runtime-waypoint-queue-
  // command-handlers.ts) -- called unconditionally once this EXPAND/ATTACK
  // lock is done resolving (win, loss, or stale/superseded), win or lose, so
  // a queued next target keeps advancing while the player is offline. See
  // that module's tryDrainWaypointQueue doc comment.
  tryDrainWaypointQueue: (playerId: string) => void;
  // Territory activity feed for GET /api/activity (see
  // ../territory-flip-log/territory-flip-log.ts) -- called for every tile
  // whose ownerId actually changes, win or lose, real player or neutral/
  // barbarian. No-op cost when unset (tests that don't care about the
  // activity feed can omit it).
  recordTileFlip?: (flip: TerritoryFlip) => void;
  recordPersonalImpact?: (event: PersonalImpactTown | PersonalImpactDock | PersonalImpactMuster) => void;
};

function releaseReservedMuster(reservedByKey: Map<string, number>, tileKey: string, amount: number): void {
  const prev = reservedByKey.get(tileKey) ?? 0;
  const next = Math.max(0, prev - amount);
  if (next === 0) reservedByKey.delete(tileKey);
  else reservedByKey.set(tileKey, next);
}

export function releaseMusterReservation(context: RuntimeLockResolutionContext, lock: LockRecord): void {
  if (lock.musterSourceKey) releaseReservedMuster(context.musterReservedByKey, lock.musterSourceKey, lock.manpowerCost);
  // Shield flags (docs/muster-fronts-proposal.md §4): release the shield
  // reservation taken at lock creation (runtime-frontier-command.ts) the same
  // way, win/lose/stale alike -- this is the only teardown path for a lock,
  // so it mirrors the attacker's own reservation release above exactly.
  if (lock.combatResolution?.shield) {
    releaseReservedMuster(context.musterReservedByKey, lock.combatResolution.shield.tileKey, lock.combatResolution.shield.matched);
  }
}

/** Refunds an EXPAND lock's manpower cost, charged up front at lock creation (runtime-frontier-command.ts) -- called from every path that drops the lock before it reaches its own resolution deduction. */
export function refundExpandManpower(context: RuntimeLockResolutionContext, lock: Pick<LockRecord, "playerId" | "manpowerCost">): void {
  const player = context.players.get(lock.playerId);
  if (player) creditManpower(player, lock.manpowerCost, context.playerManpowerCap(player));
}

export function resolveLock(context: RuntimeLockResolutionContext, lock: LockRecord): void {
  releaseMusterReservation(context, lock);
  // Only the target slot says whether this lock is still live. The origin
  // tile may have changed hands mid-fight (the defender attacked the tile
  // the enemy launched from, or another fight launched from the same tile);
  // neither stops the fight resolving.
  const targetMatches = context.locksByTile.ownsTargetSlot(lock);
  context.locksByTile.removeLock(lock);
  context.locksByCommandId.delete(lock.commandId);
  if (!targetMatches) {
    // Stale/superseded lock, never reaching the deduction below -- refund the
    // EXPAND manpower charged up front at lock creation (runtime-frontier-
    // command.ts) since this lock is being dropped, not resolved.
    if (lock.actionType === "EXPAND") refundExpandManpower(context, lock);
    if (lock.actionType === "EXPAND" || lock.actionType === "ATTACK") context.tryDrainWaypointQueue(lock.playerId);
    return;
  }

  const previousTarget = context.tiles.get(lock.targetKey);
  const previousOwnerId = previousTarget?.ownerId;
  const targetWasSettled = previousTarget?.ownershipState === "SETTLED";
  const combatResolution = lock.combatResolution ?? context.buildLockedCombatResolution(lock);
  if (combatResolution?.result.attackerWon && lock.actionType === "ATTACK" && previousTarget && !context.isTileShieldedByAegisLock(lock.playerId, lock.targetX, lock.targetY) && !context.isFortDormant?.(previousTarget.ownerId ?? "", lock.targetKey) && fortWardIsReady(context.players, previousTarget, context.now())) {
    const wardRechargesAt = consumeFortWard(context, previousTarget, lock.commandId);
    combatResolution.result = { ...combatResolution.result, attackerWon: false, wardRechargesAt, changes: [], ...(previousOwnerId ? { winnerId: previousOwnerId } : {}), pillagedGold: 0, pillagedStrategic: {}, pointsDelta: 0 };
    combatResolution.defenderGoldLoss = 0;
  }
  const combatResult = combatResolution?.result;
  const attacker = context.players.get(lock.playerId);
  const defender = previousOwnerId ? context.players.get(previousOwnerId) : undefined;
  const blockedByAegisLock =
    lock.actionType === "ATTACK" &&
    Boolean(previousOwnerId) &&
    previousOwnerId !== lock.playerId &&
    context.isTileShieldedByAegisLock(lock.playerId, lock.targetX, lock.targetY);
  const attackerWon = blockedByAegisLock ? false : combatResult?.attackerWon ?? false;
  countWonAttack(attacker, { attackerId: lock.playerId, attackerWon, actionType: lock.actionType, previousOwnerId, previousOwnershipState: previousTarget?.ownershipState });
  const afcPlunder = afcCapturePlunderGold({
    attackerWon, attackerId: lock.playerId, previousTarget, defenderPoints: defender?.points,
    regularDefenderGoldLoss: targetWasSettled && combatResolution ? combatResolution.defenderGoldLoss : 0
  });
  // The defender takes the origin tile on a loss -- the attacker's own, or the
  // ally's hosting the attacker's flag -- unless it is no longer at stake (the
  // defender, or someone else, captured it mid-fight; launchTileStakeHolder).
  const originHostId = launchTileStakeHolder(context.tiles.get(lock.originKey), lock.playerId, context.players);
  const isOriginChange = (change: { x: number; y: number }): boolean => change.x === lock.originX && change.y === lock.originY;
  const originAtStake = Boolean(combatResult?.changes.some(isOriginChange)) && originHostId !== undefined;
  // A battle between regiments costs the flag only its casualties; the survivors stay on it, and hold its tile.
  const flagLoss = combatResolution?.regimentBattle?.attackerLoss ?? combatResolution?.regimentOpenLandLoss ?? lock.manpowerCost;
  // Routed regiments run; only ones that stayed out of the battle hold the tile.
  const routed = !attackerWon && combatResolution?.regimentBattle?.why?.ended === "BROKE";
  const originHeld = originAtStake && launchTileHeldByRegiments(context.tiles.get(lock.originKey), { playerId: lock.playerId, musterSourceKey: lock.musterSourceKey, loss: routed ? lock.manpowerCost : flagLoss, committed: lock.manpowerCost });
  const originLost = originAtStake && !originHeld;
  const resolvedChanges = originHeld ? combatResult?.changes.filter((change) => !isOriginChange(change)) : combatResult?.changes;
  const bounty = attacker ? afcPlanetaryDefenseBounty({ attackerWon, actionType: lock.actionType, previousTarget, bountyPerCamp: additiveEffectForPlayer(attacker, "barbarianCaptureCoinBonus") }) : 0;
  const reportedResult = withAfcCapturePlunder(
    combatResult && { ...combatResult, changes: withPlanetaryDefenseChangeStates(resolvedChanges ?? [], (x, y) => context.tiles.get(simulationTileKey(x, y)), context.planetaryDefenseCampCount()) },
    afcPlunder + bounty
  );
  // Two opposing forces actually clashed (not an uncontested EXPAND onto
  // neutral land, and not an ATTACK on undefended FRONTIER ground, which
  // defenderBattle in frontier-combat.ts already zeroes the defense
  // multiplier for and is now resolved as a guaranteed capture with no
  // roll -- see GUARANTEED_CAPTURE_COMBAT_PREVIEW in runtime-combat-support.ts)
  // — the client's battle overlay FX keys off this payload to decide
  // whether/how to animate the target tile. See simulation.proto's
  // combat_json doc comment for the wire shape.
  //
  // The FRONTIER exemption is itself overridden by blockedByAegisLock:
  // Aegis Lock is an independent defensive ability (runtime-ability-helpers.ts),
  // unrelated to defenderBattle's frontier-defense-zero combat math -- it can
  // still repel an ATTACK on undefended FRONTIER ground. Without this, a
  // blocked attack on a FRONTIER tile would silently drop the combat
  // broadcast entirely, leaving the defender/bystanders with no visual
  // signal the attack was ever repelled (the attacker still learns the
  // outcome separately, via COMBAT_RESOLVED's own attackerWon field).
  const hasDefendingForce =
    lock.actionType === "ATTACK" &&
    Boolean(previousOwnerId) &&
    previousOwnerId !== lock.playerId &&
    (previousTarget?.ownershipState !== "FRONTIER" || combatResolution?.defendedFrontier === true || blockedByAegisLock);
  const combatBroadcastJson = hasDefendingForce && previousOwnerId
    ? JSON.stringify({
        attackerOwnerId: lock.playerId,
        defenderOwnerId: previousOwnerId,
        attackerWon,
        presentation: battlePresentationFor(blockedByAegisLock || combatResult?.wardRechargesAt ? undefined : combatResult?.winChance, attackerWon),
        originX: lock.originX,
        originY: lock.originY,
        at: context.now(),
        ...(combatResolution?.shield ? { shield: { x: combatResolution.shield.x, y: combatResolution.shield.y } } : {}),
        ...(combatResolution?.attackerGear ? { attackerGear: combatResolution.attackerGear } : {}),
        ...(combatResolution?.defenderGear ? { defenderGear: combatResolution.defenderGear } : {})
      } satisfies CombatBroadcastPayload)
    : undefined;

  if (attacker && (lock.actionType === "EXPAND" || lock.actionType === "ATTACK")) {
    attacker.points = Math.max(0, attacker.points - FRONTIER_CLAIM_COST);
  }
  context.emitEvent({
    eventType: "COMBAT_RESOLVED",
    commandId: lock.commandId,
    playerId: lock.playerId,
    actionType: lock.actionType,
    originX: lock.originX,
    originY: lock.originY,
    targetX: lock.targetX,
    targetY: lock.targetY,
    attackerWon,
    ...(typeof combatResult?.manpowerDelta === "number" && combatResult.manpowerDelta < -0.01 ? { manpowerDelta: combatResult.manpowerDelta } : {}),
    ...(typeof reportedResult?.pillagedGold === "number" && reportedResult.pillagedGold > 0.01 ? { pillagedGold: reportedResult.pillagedGold } : {}),
    ...(combatResult?.pillagedStrategic && Object.keys(combatResult.pillagedStrategic).length > 0 ? { pillagedStrategic: combatResult.pillagedStrategic } : {}),
    ...(reportedResult ? { combatResult: reportedResult } : {})
  });

  if (attacker && typeof combatResult?.manpowerDelta === "number") {
    if (lock.actionType === "ATTACK") {
      if (lock.playerId === "barbarian-1") {
        // Barbarian-origin attacks are rate-limited by tile cooldown, not manpower.
      } else {
        context.consumeOriginMuster(lock.musterSourceKey ?? lock.originKey, lock.playerId, flagLoss, lock.manpowerCost, attackerWon);
      }
    }
    // EXPAND's manpower cost (combatResult.manpowerDelta) was already charged
    // up front at lock creation (runtime-frontier-command.ts) -- resolution
    // no longer re-applies it here, only echoes the value in the
    // COMBAT_RESOLVED event above for client display.
  }
  if (combatResolution?.regimentBattle && previousOwnerId) context.onRegimentBattle?.({ lock, defenderId: previousOwnerId, battle: combatResolution.regimentBattle, attackerWon });
  applyShieldConsumptionAndReveal(context, lock, combatResolution, previousOwnerId);
  if (attackerWon && attacker && defender && targetWasSettled && combatResolution) {
    context.applySettledCapturePlunder({
      attacker,
      defender,
      gold: combatResolution.result.pillagedGold,
      defenderGoldLoss: combatResolution.defenderGoldLoss
    });
  }
  if (afcPlunder > 0 && attacker && defender) context.applySettledCapturePlunder({ attacker, defender, gold: afcPlunder, defenderGoldLoss: afcPlunder });
  if (bounty > 0 && attacker) attacker.points += bounty; // Court bounty: minted, not taken from the barbarians
  if (attackerWon && attacker && defender && previousTarget?.resource && !combatResolution?.targetRecentlyPillaged && previousOwnerId && previousOwnerId !== lock.playerId) {
    applyResourceTileSteal(context, attacker, defender, previousTarget.resource, previousTarget.economicStructure?.type);
  }

  let settlementRelocationPopulation: number | undefined;
  if (attackerWon) {
    settlementRelocationPopulation = applyWinningTileCapture(context, lock, previousTarget, combatBroadcastJson);
    const momentumTile = awardFlagMomentum(context, lock, combatResolution, targetWasSettled);
    if (momentumTile) context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: lock.commandId, playerId: lock.playerId, tileDeltas: [context.tileDeltaFromState(momentumTile)] });
    if (targetWasSettled) applyBreakthroughCapture(context, lock, combatResolution);
    moveMarchToCapture(context, lock, hasDefendingForce);
  } else {
    if (originLost && previousOwnerId) resolveLostOrigin(context, lock, previousOwnerId);
    // Attacker lost and nothing about the target tile itself changed, so no
    // TILE_DELTA_BATCH would otherwise fire for it — emit a combat-only
    // delta so the defender/bystanders still see the battle overlay FX.
    if (hasDefendingForce && previousTarget) {
      // A repelled attack still deepens battle scars already on the ground (shared war-scars.ts).
      const heldTile = context.tiles.get(lock.targetKey) ?? previousTarget;
      const scars = warScarFieldsAfterBattle(heldTile, { capturedGarrison: false, battle: true }, context.now());
      if (scars.warScarUntil !== heldTile.warScarUntil) context.replaceTileState(lock.targetKey, { ...heldTile, ...scars }, lock.commandId);
      // tileDeltaFromState, not a hand-built {x,y,combatJson} stub: an absent
      // ownerId/ownershipState reads as an explicit CLEAR downstream (see
      // tile-delta-stringify-cache.ts), which flashed a defended tile neutral
      // on every repelled attack.
      context.emitEvent({
        eventType: "TILE_DELTA_BATCH",
        commandId: `${lock.commandId}:combat`,
        playerId: lock.playerId,
        tileDeltas: [{
          ...context.tileDeltaFromState(context.tiles.get(lock.targetKey) ?? previousTarget),
          combatJson: combatBroadcastJson
        }]
      });
    }
  }

  applyCombatEncirclement(context, lock, attackerWon, originLost, previousOwnerId, originHostId);
  // Skip emitPlayerStateUpdate for AI-only resolutions — AI players have no
  // WS subscribers, so the PLAYER_UPDATE (defensibility rebuild + economy
  // snapshot + JSON.stringify + SQLite enqueue) is pure wasted work.
  // Human defenders still get their update even when attacked by an AI.
  if (attacker && !attacker.isAi) context.emitPlayerStateUpdate({ commandId: lock.commandId, playerId: attacker.id });
  if (originLost && defender && !defender.isAi) context.emitPlayerStateUpdate({ commandId: lock.commandId, playerId: defender.id });
  if (originLost) context.respawnIfEliminated(lock.playerId, lock.commandId, takenByTile(previousOwnerId, lock.originKey));
  if (originLost && originHostId && originHostId !== lock.playerId) {
    if (!context.players.get(originHostId)?.isAi) context.emitPlayerStateUpdate({ commandId: lock.commandId, playerId: originHostId });
    context.respawnIfEliminated(originHostId, lock.commandId, takenByTile(previousOwnerId, lock.originKey));
  }
  if (attackerWon && previousOwnerId && previousOwnerId !== lock.playerId) {
    if (settlementRelocationPopulation !== undefined) {
      const relocated = context.relocateSettlementForPlayer(previousOwnerId, lock.commandId, settlementRelocationPopulation);
      if (!relocated && context.summaryForPlayer(previousOwnerId).territoryTileKeys.size > 0) {
        context.respawnPlayerOnUnownedLand(previousOwnerId, lock.commandId);
      }
    }
    context.respawnIfEliminated(previousOwnerId, lock.commandId, takenByTile(lock.playerId, lock.targetKey));
    context.ensureGrossIncomeSettlementForPlayer(previousOwnerId, lock.commandId);
    if (!defender?.isAi) context.emitPlayerStateUpdate({ commandId: lock.commandId, playerId: previousOwnerId });
  }
  if (lock.actionType === "EXPAND" || lock.actionType === "ATTACK") context.tryDrainWaypointQueue(lock.playerId);
}
