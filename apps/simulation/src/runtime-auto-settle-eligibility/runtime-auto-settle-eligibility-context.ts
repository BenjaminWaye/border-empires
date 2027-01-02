// Composition-root wiring for runtime-auto-settle-eligibility.ts, extracted
// out of runtime.ts (SimulationRuntime) to keep that already-oversized file
// from growing further -- see scripts/check-file-line-limits.mjs and
// AGENTS.md's file-growth rule. Mirrors the same "deps bag -> composed
// context" pattern as runtime-progression-command-context.ts.
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { DEFAULT_AUTO_SETTLE_PREFS, isAutoSettleAllowedForTile, type AutoSettlePrefs } from "@border-empires/shared";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { isAutoSettlementResourceTechRevealed } from "../territory-automation/territory-automation.js";
import { tileResourceMatchesRevealCategory } from "../tech-domain-bridge/tech-domain-bridge.js";
import { settleRejectionForActor } from "../runtime-settlement-rules.js";
import { isAiControlledActor } from "../runtime-player-factory.js";
import {
  drainEligibleFrontierQueue,
  evaluateAndAttemptSettle,
  hasGrownTownSupportRing,
  orderedEligibleFrontierTiles,
  reconcileEligibleFrontierQueueForOwner,
  removeEligibleFrontierTile,
  seedEligibleFrontierQueueForOwner,
  syncTownSupportRingForTileChange,
  type EligibleFrontierByOwner,
  type ReconcileCursorByOwner,
  type EvaluateTileEligibilityDeps,
  type GrownTownSupportRingByOwner,
  type SettleAttemptContext
} from "./runtime-auto-settle-eligibility.js";
import type { CombatLockTileReader } from "../combat-lock-index/combat-lock-index.js";
import { isInOwnFortPerimeter, isPlainFortPerimeterTile, newlyCoveredFortPerimeterKeys } from "./fort-perimeter-auto-settle.js";

export interface AutoSettleEligibilityRuntimeDeps {
  readonly tiles: ReadonlyMap<string, DomainTileState>;
  readonly players: ReadonlyMap<string, DomainPlayer>;
  readonly locksByTile: CombatLockTileReader;
  readonly pendingSettlementsByTile: ReadonlyMap<string, unknown>;
  readonly frontierTilesByOwner: ReadonlyMap<string, ReadonlySet<string>>;
  readonly eligibleFrontierByOwner: EligibleFrontierByOwner;
  readonly grownTownSupportRingByOwner: GrownTownSupportRingByOwner;
  readonly isVisible: (playerId: string, tileKey: string) => boolean;
  readonly isPlayerTileInReach: (playerId: string, x: number, y: number) => boolean;
  readonly hasAvailableDevelopmentSlot: (playerId: string) => boolean;
  readonly startSettlementProcess: (input: {
    commandId: string;
    playerId: string;
    targetKey: string;
    target: DomainTileState;
    startedAt: number;
  }) => void;
  readonly nextTerritoryAutomationCommandId: (label: string, playerId: string, tileKey: string, nowMs: number) => string;
  readonly now: () => number;
  /**
   * True while a march goes before this player's automatic garrisons (regiments/regiment-march-priority.ts). Asked wherever
   * one starts: only the tick did, and a freed slot or claimed tile started ten, 500 manpower, during one march
   * (round 20, pt-warlord).
   */
  readonly holdsForMarch?: (playerId: string) => boolean;
}

export interface AutoSettleEligibilityRuntime {
  depsForPlayer(playerId: string): EvaluateTileEligibilityDeps;
  settleAttemptContext(): SettleAttemptContext;
  /** Hook for every tile mutation -- frontier-membership and town-support-ring maintenance. */
  maintainForTileChange(tileKey: string, previous: DomainTileState | undefined, next: DomainTileState): void;
  /** Tech-unlock hook: sweeps this player's frontier resource tiles of the newly-revealed category only. */
  sweepFrontierResourceTechUnlock(playerId: string, revealedCategory: string): void;
  /** Slot-freed drain -- call after a settlement/build completes. */
  drainForOwner(ownerId: string): number;
  /**
   * Prefs-changed hook (SET_AUTO_SETTLE_PREFS): drops queued tiles in a category just switched off,
   * and, when a category was switched on (`rescanFrontier`), rescans the player's whole frontier to
   * fill the queue up to its cap. Then drains. Tiles captured while a category was off were never
   * queued, so without the rescan they'd wait on the bounded per-tick reconcile.
   */
  refillForOwner(ownerId: string, rescanFrontier: boolean): number;
  /** Bounded reconciliation safety net -- call once per player per territory-automation tick. */
  reconcileForOwner(ownerId: string): number;
  /** Reach-activation hook: evaluate specific FRONTIER keys after the runtime installs the new reach border. */
  evaluateFrontierKeysForOwner(ownerId: string, tileKeys: readonly string[]): void;
  /**
   * Territory-automation tick: reconciles, then starts a settle for each queued tile the player has opted
   * into (see auto-settle-prefs.ts). Same cost/gates as a manual SETTLE. Returns how many it started.
   */
  runTickForOwner(ownerId: string, nowMs: number): number;
  /** Ordered {x, y} snapshot for autoSettlementQueueForPlayer, pre-filtered through isBlocked. */
  orderedQueueForPlayer(playerId: string): Array<{ x: number; y: number }>;
}

// SimulationRuntime rebuilds this context on every call, so the reconcile resume
// index can't live in the closure. It hangs off the runtime-owned queue map instead
// (one cursor per player, freed with the runtime), keeping runtime.ts from growing.
const reconcileCursorsByQueue = new WeakMap<EligibleFrontierByOwner, ReconcileCursorByOwner>();
const reconcileCursorFor = (queue: EligibleFrontierByOwner): ReconcileCursorByOwner => {
  let cursors = reconcileCursorsByQueue.get(queue);
  if (!cursors) {
    cursors = new Map();
    reconcileCursorsByQueue.set(queue, cursors);
  }
  return cursors;
};

export const buildAutoSettleEligibilityRuntime = (deps: AutoSettleEligibilityRuntimeDeps): AutoSettleEligibilityRuntime => {
  const isBlocked = (tileKey: string): boolean => deps.locksByTile.has(tileKey) || deps.pendingSettlementsByTile.has(tileKey);
  const reconcileCursorByOwner = reconcileCursorFor(deps.eligibleFrontierByOwner);
  // A player handed in via initialPlayers may carry no prefs; treat that like any other player
  // with no stored value (everything on), as normalizeAutoSettlePrefs does on hydration.
  const prefsOf = (player: DomainPlayer): AutoSettlePrefs => player.autoSettle ?? DEFAULT_AUTO_SETTLE_PREFS;
  // The player's per-category switch, except that a plain tile inside one of
  // their fort perimeters always auto-garrisons (fort-perimeter-auto-settle.ts).
  const isAllowedFor = (player: DomainPlayer, tile: DomainTileState): boolean =>
    isAutoSettleAllowedForTile(prefsOf(player), tile) || isPlainFortPerimeterTile(deps.tiles, player.id, tile, deps.now());

  // Drops queued tiles that can never settle from where they stand (lost, garrisoned, encircled,
  // category switched off) so they stop holding one of the capped queue slots. Runs before any
  // slot/affordability check: the queue only fills up while slots are busy, which is exactly when
  // a later loop would never reach them. Reconcile re-adds a tile if it becomes eligible again.
  // Out-of-reach and blocked tiles keep their slot: both usually clear on their own.
  const purgeStaleQueueEntries = (ownerId: string): void => {
    const queued = deps.eligibleFrontierByOwner.get(ownerId);
    const player = deps.players.get(ownerId);
    if (!queued || !player) return;
    for (const tileKey of [...queued]) {
      const target = deps.tiles.get(tileKey);
      const stale =
        !target ||
        target.ownerId !== ownerId ||
        target.ownershipState !== "FRONTIER" ||
        target.frontierDecayKind === "ENCIRCLEMENT" ||
        target.terrain !== "LAND" ||
        !isAllowedFor(player, target);
      if (stale) queued.delete(tileKey);
    }
  };

  const depsForPlayer = (playerId: string): EvaluateTileEligibilityDeps => {
    const player = deps.players.get(playerId);
    return {
      getTile: (tileKey) => deps.tiles.get(tileKey),
      isBlocked,
      isInReach: (tile) => deps.isPlayerTileInReach(playerId, tile.x, tile.y),
      hasTownSupport: (tile) =>
        hasGrownTownSupportRing(deps.grownTownSupportRingByOwner, playerId, simulationTileKey(tile.x, tile.y)) ||
        isInOwnFortPerimeter(deps.tiles, playerId, tile, deps.now()),
      isRevealedToPlayer: (tile) =>
        deps.isVisible(playerId, simulationTileKey(tile.x, tile.y)) && isAutoSettlementResourceTechRevealed(tile, player),
      isAutoSettleAllowed: (tile) => player !== undefined && isAllowedFor(player, tile),
      garrisonsRelics: player !== undefined && isAiControlledActor(player.id, player.isAi)
    };
  };

  const settleAttemptContext = (): SettleAttemptContext => ({
    getTile: (tileKey) => deps.tiles.get(tileKey),
    isBlocked,
    isInReach: (playerId, tile) => deps.isPlayerTileInReach(playerId, tile.x, tile.y),
    settleRejectionForActor: (playerId) => {
      const actor = deps.players.get(playerId);
      return Boolean(actor && settleRejectionForActor(actor)) || Boolean(deps.holdsForMarch?.(playerId));
    },
    hasAvailableDevelopmentSlot: (playerId) => deps.hasAvailableDevelopmentSlot(playerId),
    isAutoSettleAllowed: (playerId, tile) => {
      const player = deps.players.get(playerId);
      return player !== undefined && isAllowedFor(player, tile);
    },
    startSettlementProcess: (input) => deps.startSettlementProcess(input),
    nextCommandId: (playerId, tileKey) => deps.nextTerritoryAutomationCommandId("auto-settle", playerId, tileKey, deps.now()),
    now: () => deps.now()
  });

  const maintainForTileChange = (tileKey: string, previous: DomainTileState | undefined, next: DomainTileState): void => {
    const prevIsFrontier = previous?.ownershipState === "FRONTIER" && Boolean(previous.ownerId);
    const nextIsFrontier = next.ownershipState === "FRONTIER" && Boolean(next.ownerId);
    if (prevIsFrontier && (previous!.ownerId !== next.ownerId || !nextIsFrontier)) {
      removeEligibleFrontierTile(deps.eligibleFrontierByOwner, previous!.ownerId!, tileKey);
    }
    const ringDeltas = syncTownSupportRingForTileChange({
      tileKey,
      previous,
      next,
      tiles: deps.tiles,
      grownTownSupportRingByOwner: deps.grownTownSupportRingByOwner
    });
    if (nextIsFrontier) {
      evaluateAndAttemptSettle(deps.eligibleFrontierByOwner, next.ownerId!, tileKey, depsForPlayer(next.ownerId!), settleAttemptContext());
    }
    // A town tier upgrade or capture can widen/transfer a ring, making OTHER
    // already-FRONTIER tiles newly eligible (rule 6) -- re-evaluate just
    // those tiles for the affected owner, not a frontier-wide sweep.
    for (const delta of ringDeltas) {
      const ownerFrontier = deps.frontierTilesByOwner.get(delta.ownerId);
      if (!ownerFrontier) continue;
      const evalDeps = depsForPlayer(delta.ownerId);
      const settleCtx = settleAttemptContext();
      for (const ringTileKey of delta.newlyCoveredTileKeys) {
        if (ownerFrontier.has(ringTileKey)) evaluateAndAttemptSettle(deps.eligibleFrontierByOwner, delta.ownerId, ringTileKey, evalDeps, settleCtx);
      }
    }
    // A fort finishing (or an upgrade widening its radius) likewise makes the
    // owner's frontier inside the new perimeter eligible.
    const perimeter = newlyCoveredFortPerimeterKeys(previous, next);
    const perimeterFrontier = perimeter ? deps.frontierTilesByOwner.get(perimeter.ownerId) : undefined;
    if (perimeter && perimeterFrontier) {
      const evalDeps = depsForPlayer(perimeter.ownerId);
      const settleCtx = settleAttemptContext();
      for (const perimeterTileKey of perimeter.tileKeys) {
        if (perimeterFrontier.has(perimeterTileKey)) evaluateAndAttemptSettle(deps.eligibleFrontierByOwner, perimeter.ownerId, perimeterTileKey, evalDeps, settleCtx);
      }
    }
  };

  const sweepFrontierResourceTechUnlock = (playerId: string, revealedCategory: string): void => {
    const frontierKeys = deps.frontierTilesByOwner.get(playerId);
    if (!frontierKeys) return;
    const evalDeps = depsForPlayer(playerId);
    const settleCtx = settleAttemptContext();
    for (const tileKey of frontierKeys) {
      const tile = deps.tiles.get(tileKey);
      if (!tile?.resource || !tileResourceMatchesRevealCategory(tile.resource, revealedCategory)) continue;
      evaluateAndAttemptSettle(deps.eligibleFrontierByOwner, playerId, tileKey, evalDeps, settleCtx);
    }
  };

  return {
    depsForPlayer,
    settleAttemptContext,
    maintainForTileChange,
    sweepFrontierResourceTechUnlock,
    drainForOwner: (ownerId) => drainEligibleFrontierQueue(deps.eligibleFrontierByOwner, ownerId, settleAttemptContext()),
    refillForOwner: (ownerId, rescanFrontier) => {
      purgeStaleQueueEntries(ownerId);
      const frontierKeys = rescanFrontier ? deps.frontierTilesByOwner.get(ownerId) : undefined;
      if (frontierKeys) seedEligibleFrontierQueueForOwner(deps.eligibleFrontierByOwner, ownerId, frontierKeys, depsForPlayer(ownerId));
      return drainEligibleFrontierQueue(deps.eligibleFrontierByOwner, ownerId, settleAttemptContext());
    },
    evaluateFrontierKeysForOwner: (ownerId, tileKeys) => {
      const evalDeps = depsForPlayer(ownerId);
      const settleCtx = settleAttemptContext();
      for (const tileKey of tileKeys) evaluateAndAttemptSettle(deps.eligibleFrontierByOwner, ownerId, tileKey, evalDeps, settleCtx);
    },
    reconcileForOwner: (ownerId) => {
      const frontierKeys = deps.frontierTilesByOwner.get(ownerId);
      if (!frontierKeys) return 0;
      return reconcileEligibleFrontierQueueForOwner(deps.eligibleFrontierByOwner, ownerId, frontierKeys, depsForPlayer(ownerId), undefined, reconcileCursorByOwner);
    },
    runTickForOwner: (ownerId, nowMs) => {
      const actor = deps.players.get(ownerId);
      if (!actor || deps.holdsForMarch?.(ownerId)) return 0;
      purgeStaleQueueEntries(ownerId);
      // Bounded reconciliation safety net -- see reconcileEligibleFrontierQueueForOwner's doc comment.
      const frontierKeys = deps.frontierTilesByOwner.get(ownerId);
      if (frontierKeys) reconcileEligibleFrontierQueueForOwner(deps.eligibleFrontierByOwner, ownerId, frontierKeys, depsForPlayer(ownerId), undefined, reconcileCursorByOwner);
      let settledCount = 0;
      for (const { x, y } of orderedEligibleFrontierTiles(deps.eligibleFrontierByOwner, ownerId)) {
        if (settleRejectionForActor(actor)) break;
        if (!deps.hasAvailableDevelopmentSlot(ownerId)) break;
        const targetKey = simulationTileKey(x, y);
        const target = deps.tiles.get(targetKey);
        if (!target || target.ownerId !== ownerId || target.ownershipState !== "FRONTIER") continue;
        if (target.frontierDecayKind === "ENCIRCLEMENT" || target.terrain !== "LAND") continue;
        if (isBlocked(targetKey)) continue;
        if (!isAllowedFor(actor, target)) continue;
        // Same OUT_OF_REACH gate (and town/dock/relic exemption) as handleSettleCommand -- this path bypasses that handler.
        if (!(target.town || target.dockId || target.naturalWonder) && !deps.isPlayerTileInReach(ownerId, target.x, target.y)) continue;
        const commandId = deps.nextTerritoryAutomationCommandId("auto-settle", ownerId, targetKey, nowMs);
        deps.startSettlementProcess({ commandId, playerId: ownerId, targetKey, target, startedAt: nowMs });
        settledCount++;
      }
      return settledCount;
    },
    // The client sends a garrison of its own for every tile listed here.
    orderedQueueForPlayer: (playerId) => deps.holdsForMarch?.(playerId) ? [] :
      orderedEligibleFrontierTiles(deps.eligibleFrontierByOwner, playerId).filter(({ x, y }) => !isBlocked(simulationTileKey(x, y)))
  };
};
