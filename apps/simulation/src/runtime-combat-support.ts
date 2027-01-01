import { launchTileStakeHolder } from "./allied-flag-supply/allied-flag-supply.js";
import { afcPlanetaryDefenseBounty } from "./afc-capture-plunder/afc-capture-plunder.js";
import { additiveEffectForPlayer } from "./tech-domain-bridge/tech-domain-bridge.js";
import { recordSeasonTileLoss } from "./deadliest-tiles/season-tile-player-losses.js";
import { targetHasActiveFortFor } from "./runtime-combat-target-fort/runtime-combat-target-fort.js";
import { breakthroughTileCount, pickBreakthroughTargets } from "./afc-specializations/afc-battle-effects.js";
import type { CommandEnvelope, LockedFrontierCombatResult, SimulationEvent } from "@border-empires/sim-protocol";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import {
  BREAKTHROUGH_DURATION_MS,
  defendingFortVariant,
  isFortDefending,
  isUndefendedFrontierTile,
  rollFrontierCombat,
  buildFrontierCombatPreview,
  targetOutpostMult,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  wrapX,
  wrapY,
  type BuildableStructureType,
  type FrontierCombatPreview,
  type OutpostPosition,
  regimentsEnabled
} from "@border-empires/shared";
import { attackCombatFor, attackSideModifiers, type ShieldConsumption } from "./runtime-attack-combat/runtime-attack-combat.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import type { PlayerRuntimeSummary } from "./player-runtime-summary.js";
import { isTownInCaptureShock } from "./runtime-structure-rules/runtime-structure-rules.js";
import type { LockRecord, LockedCombatResolution, RuntimePlayer, SimulationTileWireDelta } from "./runtime-types.js";
import type { CombatManpowerLoss } from "./combat-manpower-log/combat-manpower-log.js";
import { battleWarGearFor } from "./runtime-weapons-factory-mults.js";
import { CombatLockIndex, type CombatLockTileReader } from "./combat-lock-index/combat-lock-index.js";
import { isPlanetaryDefenseOwner, planetaryDefenseCaptureFields } from "./planetary-defense-camps/camp-rules.js";
import { previewSettledCapturePlunder } from "./runtime-settled-capture-plunder.js";
import { regimentBattleForAttack, type RegimentBattleResult } from "./regiments/regiment-battle-attack.js";

export type RuntimeCombatSupportContext = {
  ownedTownKeys?: (playerId: string) => Iterable<string>;
  hasPendingClaim?: (key: string) => boolean;
  isTileShieldedByAegisLock?: (attackerId: string, x: number, y: number) => boolean;
  now: () => number;
  players: ReadonlyMap<string, RuntimePlayer>;
  tiles: ReadonlyMap<string, DomainTileState>;
  // Shield flags (docs/muster-fronts-proposal.md §4): resolveAttackCombat looks
  // up the defender's HOLD-mode flags here to find one shielding the target tile.
  musterTilesByOwner: ReadonlyMap<string, ReadonlySet<string>>;
  // Manpower already reserved (but not yet spent) against a muster tile by
  // another in-flight lock -- e.g. an outgoing attack this same flag is
  // already funding, or another attack's shield match against it. A shield
  // lookup must subtract this the same way resolveMusterSource already does
  // for an attacker's own origin (runtime-muster-source.ts), or it can credit
  // manpower that's already spoken for elsewhere.
  musterReservedByKey: ReadonlyMap<string, number>;
  locksByTile: CombatLockIndex;
  locksByCommandId: Map<string, LockRecord>;
  summaryForPlayer: (playerId: string) => PlayerRuntimeSummary;
  /** Live Planetary Defense camps, so the reported change matches the capture at the camp cap (camp-rules.ts). */
  planetaryDefenseCampCount: () => number;
  replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string) => void;
  tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
  tileDeltaRevealOnly: (tile: DomainTileState, playerId: string) => SimulationTileWireDelta;
  emitEvent: (event: SimulationEvent) => void;
  emitPlayerStateUpdate: (command: Pick<CommandEnvelope, "commandId" | "playerId">) => void;
  // §5.4: true when the given structure field is currently unpowered
  // (its resource demand isn't covered by supply) — a dormant Fort/Siege
  // Outpost/Palisade doesn't grant its combat bonus.
  isStructureDormant: (playerId: string, tileKey: string, field: "fort" | "observatory" | "siegeBattery" | "economicStructure") => boolean;
  manpowerLossByTileKey: Map<string, number>;
  // Titanium/Umbrite Weapons Factory combat bonus is empire-wide (like the
  // legacy Weapons Workshop below), not scoped to a connected-town network —
  // ownedStructureCountForPlayer already counts every copy the player owns
  // anywhere. Town-network membership (ConnectedTownNetworkEntry) still
  // exists for other purposes (Neural Works/Ancillary Depot uniqueness, the tile
  // overview's "connected network" display) but no longer gates combat.
  ownedStructureCountForPlayer: (playerId: string, structureType: BuildableStructureType) => number;
  // GET /api/activity's combat-manpower-log (manpowerLost24h/biggestBattle24h
  // -- see combat-manpower-log/). Separate from manpowerLossByTileKey above,
  // which is a season-cumulative per-tile total consumed only at season end
  // (season-crowning.ts); this is a 24h-windowed, timestamped, attacker-
  // attributed feed. Optional so existing test fixtures that build a bare
  // RuntimeCombatSupportContext don't all need updating.
  recordCombatManpowerLoss?: (loss: CombatManpowerLoss) => void;
};

export type LockedCombatInput = Pick<
  LockRecord,
  "musterSourceKey" | "actionType" | "commandId" | "playerId" | "manpowerCost" | "originKey" | "originX" | "originY" | "targetX" | "targetY" | "targetKey"
>;

export const plannerGatingLockPlayerIds = (locksByTile: CombatLockTileReader): Set<string> => {
  const lockPlayerIds = new Set<string>();
  for (const lock of locksByTile.values()) {
    if (lock.source === "automation") continue;
    lockPlayerIds.add(lock.playerId);
  }
  return lockPlayerIds;
};

export const activeFrontierLocksForPlayer = (locksByTile: CombatLockTileReader, playerId: string): LockRecord[] => {
  const locks = new Map<string, LockRecord>();
  for (const lock of locksByTile.values()) {
    if (lock.playerId !== playerId) continue;
    if (lock.actionType !== "EXPAND" && lock.actionType !== "ATTACK") continue;
    locks.set(lock.commandId, lock);
  }
  return [...locks.values()].sort((left, right) => left.commandId.localeCompare(right.commandId));
};

export const handleCancelCaptureCommand = (ctx: RuntimeCombatSupportContext, command: CommandEnvelope): void => {
  const actor = ctx.players.get(command.playerId);
  if (!actor) {
    ctx.emitEvent({
      eventType: "COMMAND_REJECTED",
      commandId: command.commandId,
      playerId: command.playerId,
      code: "BAD_COMMAND",
      message: "invalid command payload"
    });
    return;
  }

  const activeLocks = activeFrontierLocksForPlayer(ctx.locksByTile, command.playerId);
  if (activeLocks.length === 0) {
    ctx.emitEvent({
      eventType: "COMMAND_REJECTED",
      commandId: command.commandId,
      playerId: command.playerId,
      code: "NO_ACTIVE_CAPTURE",
      message: "no active capture to cancel"
    });
    return;
  }

  for (const lock of activeLocks) {
    ctx.locksByTile.removeLock(lock);
    ctx.locksByCommandId.delete(lock.commandId);
    if (lock.actionType === "EXPAND") actor.manpower += lock.manpowerCost; // refunds the up-front EXPAND charge from runtime-frontier-command.ts
  }

  ctx.emitEvent({
    eventType: "COMBAT_CANCELLED",
    commandId: command.commandId,
    playerId: command.playerId,
    count: activeLocks.length,
    cancelledCommandIds: activeLocks.map((lock) => lock.commandId)
  });
  ctx.emitPlayerStateUpdate(command);
};

export const originTileHeldByActiveFort = (
  tiles: ReadonlyMap<string, DomainTileState>,
  now: () => number,
  playerId: string,
  originKey: string,
  isStructureDormant: RuntimeCombatSupportContext["isStructureDormant"] = () => false
): boolean => {
  const origin = tiles.get(originKey);
  // The tile's holder's fort: the attacker's, or that of the ally hosting their flag.
  const holderId = origin?.ownerId;
  if (!origin || origin.terrain !== "LAND" || !holderId || (holderId !== playerId && origin.muster?.ownerId !== playerId)) return false;
  return (
    origin.fort?.ownerId === holderId &&
    isFortDefending(origin.fort) &&
    (origin.fort.disabledUntil ?? 0) <= now() &&
    !isStructureDormant(holderId, originKey, "fort")
  );
};

export const attackerOutpostMult = (ctx: RuntimeCombatSupportContext, playerId: string, targetX: number, targetY: number): number => {
  const summary = ctx.summaryForPlayer(playerId);
  const outposts: OutpostPosition[] = [];
  for (const tileKey of summary.territoryTileKeys) {
    const tile = ctx.tiles.get(tileKey);
    if (!tile) continue;
    // Siege Batteries can be built on FRONTIER tiles (they skip the SETTLED
    // requirement in structure placement) and their attack bonus applies
    // there too — unlike other structures' auras, an outpost's offense
    // multiplier isn't gated on the tile being settled.
    if (
      tile.siegeBattery?.ownerId === playerId &&
      tile.siegeBattery.status === "active" &&
      !ctx.isStructureDormant(playerId, tileKey, "siegeBattery")
    ) {
      outposts.push({ x: tile.x, y: tile.y, variant: tile.siegeBattery.variant ?? "SIEGE_BATTERY" });
    }
  }
  return targetOutpostMult(outposts, targetX, targetY);
};

// EXPAND always targets unowned land (validated before the lock is created)
// and always succeeds, so there's nothing to roll for. Likewise, an ATTACK on
// a FRONTIER tile targets undefended ground (unless it is still inside its
// post-capture hold window, shared capture-hold.ts) -- defenderBattle in
// frontier-combat.ts already zeroes its defense multiplier, so there's no
// force to fight either. Both cases share this same trivial preview instead
// of the full attacker/defender combat math (outpost scan, tech multipliers,
// fort/dock defense) that a real ATTACK needs. Using this fixed preview for
// FRONTIER (rather than relying on rollFrontierCombat's winChance
// approaching 1) also covers the degenerate edge case where the attacker's
// own effective power is 0, which would otherwise force combatWinChance to
// return 0 and let an undefended tile "repel" an attack.
const GUARANTEED_CAPTURE_TRIVIAL_SIDE_BREAKDOWN = { base: 0, infrastructure: [], infrastructureMult: 1, effectiveBase: 0, battle: [], battleMult: 1, effective: 0 };
const GUARANTEED_CAPTURE_COMBAT_PREVIEW: FrontierCombatPreview & { attackerWon: true } = {
  atkEff: 0,
  defEff: 0,
  atkMult: 1,
  defMult: 0,
  winChance: 1,
  attackerWon: true,
  attacker: GUARANTEED_CAPTURE_TRIVIAL_SIDE_BREAKDOWN,
  defender: GUARANTEED_CAPTURE_TRIVIAL_SIDE_BREAKDOWN
};


type AttackCombat = FrontierCombatPreview & { attackerWon: boolean; shield?: ShieldConsumption; battle?: RegimentBattleResult; openLandCost?: number };

const resolveAttackCombat = (
  ctx: RuntimeCombatSupportContext,
  lock: LockedCombatInput,
  previousTarget: DomainTileState | undefined,
  defender: RuntimePlayer | undefined
): AttackCombat => {
  const combat = attackCombatFor(ctx, lock, previousTarget, {
    outpostMult: attackerOutpostMult(ctx, lock.playerId, lock.targetX, lock.targetY),
    sides: attackSideModifiers(ctx, lock.playerId, previousTarget?.ownerId)
  });
  // With regiments on, an attack on a House's garrisoned land is a battle between regiments instead
  // (regiment-battle-attack.ts); the modifier stack becomes the battle's edge, and no shield flag is matched.
  const battle = combat.commitEligible
    ? regimentBattleForAttack({ tiles: ctx.tiles, attackerId: lock.playerId, defender, target: previousTarget, x: lock.targetX, y: lock.targetY, commit: lock.manpowerCost, preview: () => buildFrontierCombatPreview(combat.target, combat.modifiers), targetHasActiveFort: combat.targetHasActiveFort })
    : undefined;
  if (battle) return { ...battle.preview, attackerWon: battle.attackerWon, winChance: battle.winChance, battle: battle.result };
  const rolled: AttackCombat = rollFrontierCombat(combat.target, "ATTACK", undefined, combat.modifiers, combat.oddsScale);
  // A human's regiment at an Insurgent camp, which fights no battle: it loses the tile's own cost, not the whole
  // regiment (owner 2026-12-26: "Open land costs a whole regiment doesn't sound good"); the rest stays on the flag.
  const attacker = ctx.players.get(lock.playerId);
  if (regimentsEnabled() && attacker?.isAi === false && previousTarget?.ownershipState === "SETTLED" && lock.manpowerCost > combat.base) rolled.openLandCost = combat.base;
  return combat.shield ? { ...rolled, shield: combat.shield } : rolled;
};

export const buildLockedCombatResolution = (ctx: RuntimeCombatSupportContext, lock: LockedCombatInput): LockedCombatResolution | undefined => {
  const previousTarget = ctx.tiles.get(lock.targetKey);
  const defenderOwnerId = previousTarget?.ownerId;
  const defender = defenderOwnerId ? ctx.players.get(defenderOwnerId) : undefined;
  const combat: AttackCombat =
    lock.actionType === "EXPAND" || isUndefendedFrontierTile(previousTarget, ctx.now())
      ? GUARANTEED_CAPTURE_COMBAT_PREVIEW
      : resolveAttackCombat(ctx, lock, previousTarget, defender);
  const targetWasSettled = previousTarget?.ownershipState === "SETTLED";
  const flagKey = lock.musterSourceKey ?? lock.originKey;
  const flag = ctx.tiles.get(flagKey)?.muster;
  const breakthroughTargets = combat.attackerWon ? pickBreakthroughTargets({ players: ctx.players, tiles: ctx.tiles, now: ctx.now(), isLocked: key => Boolean(ctx.locksByTile.has(key) || ctx.hasPendingClaim?.(key)), isProtected: (id, x, y) => ctx.isTileShieldedByAegisLock?.(id, x, y) ?? false }, ctx.players.get(lock.playerId), previousTarget, breakthroughTileCount(ctx.players.get(lock.playerId), flag, ctx.now())) : [];
  const targetRecentlyPillaged = isTownInCaptureShock(previousTarget?.town, ctx.now());
  const defenderTileCountBeforeCapture = defenderOwnerId ? Math.max(1, ctx.summaryForPlayer(defenderOwnerId).settledTileCount) : 0;
  const plunder =
    combat.attackerWon && defender && targetWasSettled && previousTarget && !targetRecentlyPillaged
      ? previewSettledCapturePlunder({ defender, defenderTileCountBeforeCapture, target: previousTarget })
      : undefined;
  // docs/replenishment-update-plan.md D6: "fixed loss = commitment". Win or lose, the attacker loses exactly what
  // they committed (resolveAttackCombat's commitMultiplier already used that same commitment to shape the odds):
  // the amount the flag is charged (runtime-lock-resolution.ts consumeOriginMuster). An undefended FRONTIER tile
  // used to report 10 here while the flag paid 15 (owner 2026-12-27). Only a battle between regiments differs.
  const manpowerLoss = lock.actionType !== "ATTACK"
    ? 0
    : combat.battle ? combat.battle.attackerLoss
    : combat.openLandCost !== undefined ? Math.min(lock.manpowerCost, combat.openLandCost)
    : lock.manpowerCost;
  if (manpowerLoss > 0) {
    const attacker = ctx.players.get(lock.playerId);
    const defenseVariant = targetHasActiveFortFor(ctx, previousTarget, defenderOwnerId, lock.targetKey) ? defendingFortVariant(previousTarget?.fort) : undefined;
    recordSeasonTileLoss(ctx.manpowerLossByTileKey, lock.targetKey, lock.playerId, manpowerLoss);
    ctx.recordCombatManpowerLoss?.({
      attackerId: lock.playerId,
      defenderId: defenderOwnerId,
      attackerWon: combat.attackerWon,
      manpowerLoss,
      x: lock.targetX,
      y: lock.targetY,
      at: ctx.now(),
      // With the upgrades' bounty for a camp, as the fight's own result says: "+35 coin" on the banner was "+10" on the
      // "I'm done" screen (six-player playtest 2027-01-01, pt-predator).
      pillagedGold: (plunder?.gold ?? 0) + (attacker ? afcPlanetaryDefenseBounty({ attackerWon: combat.attackerWon, actionType: lock.actionType, previousTarget, bountyPerCamp: additiveEffectForPlayer(attacker, "barbarianCaptureCoinBonus") }) : 0),
      defenderGoldLoss: plunder?.defenderGoldLoss ?? 0,
      targetWasSettled,
      originX: lock.originX,
      originY: lock.originY,
      ...(defenseVariant ? { defenseVariant } : {})
    });
  }
  // EXPAND's manpower cost (§4.2) is a flat spend on success, not a combat-loss
  // formula like ATTACK's — it always succeeds against neutral land (see
  // GUARANTEED_CAPTURE_COMBAT_PREVIEW above), so the full lock.manpowerCost is paid.
  const manpowerDelta = lock.actionType === "EXPAND" ? -lock.manpowerCost : -manpowerLoss;
  const originHeldByFort = originTileHeldByActiveFort(ctx.tiles, ctx.now, lock.playerId, lock.originKey, ctx.isStructureDormant);
  const result: LockedFrontierCombatResult = {
    attackType: lock.actionType,
    attackerWon: combat.attackerWon,
    ...(combat.attackerWon ? { winnerId: lock.playerId } : defenderOwnerId ? { winnerId: defenderOwnerId } : {}),
    ...(defenderOwnerId ? { defenderOwnerId } : {}),
    origin: { x: lock.originX, y: lock.originY },
    target: { x: lock.targetX, y: lock.targetY },
    changes: combat.attackerWon
      ? [{ x: lock.targetX, y: lock.targetY, ownerId: lock.playerId, ownershipState: capturedOwnershipState(ctx, lock.playerId, lock.targetKey, previousTarget) }]
      : defenderOwnerId && !originHeldByFort && launchTileStakeHolder(ctx.tiles.get(lock.originKey), lock.playerId, ctx.players) !== undefined
        ? [{ x: lock.originX, y: lock.originY, ownerId: defenderOwnerId, ownershipState: capturedOwnershipState(ctx, defenderOwnerId, lock.originKey, ctx.tiles.get(lock.originKey)) }]
        : [],
    pointsDelta: 0,
    manpowerDelta,
    pillagedGold: plunder?.gold ?? 0,
    pillagedShare: plunder?.share ?? 0,
    pillagedStrategic: plunder?.strategic ?? {},
    atkEff: combat.atkEff,
    defEff: combat.defEff,
    winChance: combat.winChance,
    levelDelta: 0,
    // Only a human watches it: an AI House's would just sit in the event log.
    ...(combat.battle?.course && ctx.players.get(lock.playerId)?.isAi === false ? { battleCourse: combat.battle.course } : {})
  };
  const defendedFrontier = lock.actionType === "ATTACK" && previousTarget?.ownershipState === "FRONTIER" && combat !== GUARANTEED_CAPTURE_COMBAT_PREVIEW;
  const attackerGear = battleWarGearFor(ctx, lock.playerId);
  const defenderGear = battleWarGearFor(ctx, defenderOwnerId);
  return {
    result,
    ...(flag?.ownerId === lock.playerId ? { momentumSource: { key: flagKey, setAt: flag.setAt ?? 0 } } : {}),
    ...(breakthroughTargets.length ? { breakthroughTargets } : {}),
    defenderGoldLoss: plunder?.defenderGoldLoss ?? 0,
    targetRecentlyPillaged,
    ...(combat.shield ? { shield: combat.shield } : {}),
    ...(combat.battle ? { regimentBattle: combat.battle } : {}),
    ...(combat.openLandCost !== undefined ? { regimentOpenLandLoss: manpowerLoss } : {}),
    ...(defendedFrontier ? { defendedFrontier: true } : {}),
    ...(attackerGear ? { attackerGear } : {}),
    ...(defenderGear ? { defenderGear } : {})
  };
};

/** The ownership state a capture lands in: FRONTIER, or SETTLED for a town/dock that founds a Planetary Defense camp below the cap. */
const capturedOwnershipState = (
  ctx: Pick<RuntimeCombatSupportContext, "planetaryDefenseCampCount">,
  captorId: string,
  tileKey: string,
  previous: DomainTileState | undefined
): "SETTLED" | "FRONTIER" =>
  isPlanetaryDefenseOwner(captorId)
    ? planetaryDefenseCaptureFields({ targetKey: tileKey, previousTarget: previous, sourceCampId: undefined, campCount: ctx.planetaryDefenseCampCount() }).ownershipState
    : "FRONTIER";

export { BARBARIAN_CAPTURE_PLUNDER_GOLD, applySettledCapturePlunder, previewSettledCapturePlunder } from "./runtime-settled-capture-plunder.js";


export const applyLockedManpowerDelta = (player: DomainPlayer, manpowerDelta: number): number => {
  if (manpowerDelta >= -0.01) return 0;
  const loss = Math.abs(manpowerDelta);
  player.manpower = Math.max(0, player.manpower - loss);
  return loss;
};

/**
 * After a successful capture, mark the 4 cardinal enemy-owned neighbours of
 * the captured tile with a breach window. Callers must emit tile deltas for
 * any returned updated tiles.
 *
 * Only tiles owned by a different player than the attacker are breached.
 */
export const applyBreachToNeighbors = (input: {
  capturedTile: DomainTileState;
  attackerId: string;
  nowMs: number;
  tiles: Map<string, DomainTileState>;
  invalidateTileStringifyCache: (key: string) => void;
}): DomainTileState[] => {
  const { capturedTile, attackerId, nowMs, tiles, invalidateTileStringifyCache } = input;
  const breachUntil = nowMs + BREAKTHROUGH_DURATION_MS;
  const updated: DomainTileState[] = [];
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
    const key = simulationTileKey(wrapX(capturedTile.x + dx, WORLD_WIDTH), wrapY(capturedTile.y + dy, WORLD_HEIGHT));
    const neighbor = tiles.get(key);
    if (!neighbor?.ownerId || neighbor.ownerId === attackerId) continue;
    if ((neighbor.breachShockUntil ?? 0) >= breachUntil) continue;
    const updated_tile = { ...neighbor, breachShockUntil: breachUntil };
    tiles.set(key, updated_tile);
    invalidateTileStringifyCache(key);
    updated.push(updated_tile);
  }
  return updated;
};
