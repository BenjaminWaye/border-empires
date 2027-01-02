import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import type { DomainTileState, FrontierCommandType } from "@border-empires/game-domain";
import type { FrontierCommandResult } from "../runtime-frontier-command.js";
import { MUSTER_STALE_MS, musterFillRatePerMin, musterFlagCap, musterStageLimit } from "@border-empires/shared";
import { noteAwayFlagDraw } from "../welcome-back/welcome-back-ledger.js";
import type { RuntimePlayer, SimulationTileWireDelta } from "../runtime-types.js";
import type { MusterAdvanceCooldowns } from "./muster-auto-fire-shared.js";
import { maybeAdvanceFire } from "./muster-advance-fire.js";
import { isHoldBorderFlag } from "./muster-order-targets.js";
import { maybeMarchFire } from "./runtime-muster-march.js";
import { musterSpeedMultiplier, outpostTileKeysForPlayer, type Position } from "./muster-depot-speed.js";
import { musterPoolFloorFor } from "../ai-build-manpower-floor.js";
import { creditManpower } from "../runtime-manpower-ceiling.js";
import { returnFlagToHouse } from "../regiments/flag-regiments-home.js";
import { shouldDisbandAiFlag } from "./muster-ai-disband.js";
import { runtimeLogInfo } from "../runtime-log/runtime-log.js";
import type { AttackOddsFor } from "../ai-attack-odds/ai-attack-odds-runtime.js";
import type { CombatLockTileReader } from "../combat-lock-index/combat-lock-index.js";
import { isSimulationMusterGround } from "../muster-allied-ground/muster-allied-ground.js";
import { incrementMusterFillPaused, isMusterFillPaused } from "./muster-fill-pause.js";

export type { MusterAdvanceCooldowns } from "./muster-auto-fire-shared.js";
export type { Position } from "./muster-depot-speed.js";

export type MusterTickInput = {
  nowMs: number;
  players: ReadonlyMap<string, RuntimePlayer>;
  tiles: ReadonlyMap<string, DomainTileState>;
  musterTilesByOwner: ReadonlyMap<string, Set<string>>;
  activeSiegeBatteriesByOwner: ReadonlyMap<string, Set<string>>;
  activeRelayBeaconsByOwner: ReadonlyMap<string, Set<string>>;
  // Resolved per flag owner on demand (see neuralWorksPositionsForPlayer), not
  // precomputed for every owner on every tick.
  neuralWorksPositionsForPlayer: (playerId: string) => ReadonlyArray<Position>;
  applyManpowerRegen: (player: RuntimePlayer, nowMs: number) => void;
  playerManpowerCap: (player: RuntimePlayer) => number;
  replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string) => void;
  emitEvent: (event: SimulationEvent) => void;
  // Pushes a PLAYER_UPDATE (incl. eventLog) -- used when an ADVANCE flag finishes
  // clearing its area so the AREA_CLEARED entry reaches the player right away.
  emitPlayerStateUpdate: (input: { commandId: string; playerId: string }) => void;
  tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
  // ADVANCE auto-fire wiring.
  requiredMusterForTarget: (target: DomainTileState, attackerId?: string) => number;
  nextTerritoryAutomationCommandId: (label: string, playerId: string, tileKey: string, nowMs: number) => string;
  handleFrontierCommand: (command: CommandEnvelope, actionType: FrontierCommandType) => FrontierCommandResult;
  // Active combat locks (keyed by origin/target tile) so ADVANCE can skip tiles
  // already committed to a fight and enforce one attack in flight per flag via
  // LockRecord.musterSourceKey.
  locksByTile: CombatLockTileReader;
  // The odds an AI House's flag weighs before it attacks (ai-attack-odds-runtime.ts). Human flags
  // never ask: their owner chose the front. Absent (test fixtures): AI flags attack regardless.
  attackOddsForPlayer?: ((playerId: string) => AttackOddsFor) | undefined;
  // Per-flag cooldown state (mutated in place, lives on the Runtime instance).
  advanceCooldowns: MusterAdvanceCooldowns;
  // Dock crossings (dock tile -> landing ground of every dock it links to:
  // the linked docks plus their beach-landing tiles, packages/shared
  // dock-landing) so ADVANCE's BFS can reach across water the same way
  // manual ATTACK/EXPAND commands do.
  dockCrossingTargetsByDockTileKey: ReadonlyMap<string, readonly string[]>;
  // Active aether bridge crossings for a given player (bridge endpoint tile
  // key -> linked endpoint tile keys), so ADVANCE/MARCH's BFS can cross a
  // connected aether bridge the same way manual ATTACK/EXPAND commands do,
  // instead of only ever walking plain adjacency through owned territory.
  aetherBridgeNeighborKeysForPlayer: (playerId: string) => ReadonlyMap<string, readonly string[]>;
  // §5.4: a dormant Siege/Relay Beacon doesn't grant the muster
  // depot-speed/Neural-Works-boost bonus.
  isStructureDormant: (playerId: string, tileKey: string, field: "siegeBattery" | "economicStructure") => boolean;
  // MARCH's neutral-tile expansion fallback (runtime-muster-march.ts) only
  // considers a candidate tile inside the player's own reach — EXPAND is not
  // reach-gated server-side, but letting auto-fire claim ground outside reach
  // would grow territory faster than a player manually could, so the
  // automation path holds itself to a tighter bar than the command it issues.
  isInReach: (playerId: string, x: number, y: number) => boolean;
  /** The manpower an EXPAND onto this tile costs the player. Absent (test fixtures): assumed payable. */
  expandPriceAt?: ((playerId: string, x: number, y: number) => number) | undefined;
  // What the player can currently see (see muster-visibility.ts). ADVANCE only
  // closes the distance toward hostiles in vision -- a flag doesn't scout.
  isTileVisibleToPlayer: (playerId: string, x: number, y: number) => boolean;
  // Fog memory, for Take towns' towns remembered in the fog (muster-known-towns.ts). Absent: none.
  // Explored: the tile has been in the player's vision this season (ExploredTilesStore).
  isTileExploredByPlayer?: ((playerId: string, x: number, y: number) => boolean) | undefined;
  // The owner of the town the player remembers on the tile, as they last saw it (RememberedTilesStore).
  rememberedTownOwner?: ((playerId: string, x: number, y: number) => string | undefined) | undefined;
  // Standing regiments are on (REGIMENTS_ENABLED): human flags fill only from regiments, never the pool (muster-fill-pause.ts).
  regimentsOnly?: boolean | undefined;
  /** Out of Coin for its regiments: the House's flags attack nothing (shared regiment-coin-upkeep.ts). */
  regimentsUnpaid?: ((playerId: string) => boolean) | undefined;
};

export type MusterTickContext = Omit<MusterTickInput, "nowMs" | "musterTilesByOwner">;

/**
 * Builds the two tick entry points Runtime calls (`tickMuster` every server
 * tick, `tickWatchedMusterTiles` on demand for actively-viewed flags) so the
 * orchestration — and the watched-tile filtering — lives next to the muster
 * logic itself instead of inline on the Runtime class.
 *
 * `buildContext` and the tile-map getters are passed in as closures (rather
 * than a plain snapshot) because several fields (e.g. the per-player rail
 * depot lookup) must read current Runtime state on every call.
 */
export const createMusterTickRunner = (
  buildContext: (musterTilesByOwner: ReadonlyMap<string, Set<string>>) => MusterTickContext,
  getMusterTilesByOwner: () => ReadonlyMap<string, Set<string>>,
  getWatchedMusterTileByPlayer: () => ReadonlyMap<string, string>
): {
  tickMuster: (nowMs: number) => void;
  tickWatchedMusterTiles: (nowMs: number) => void;
  tickMusterForPlayer: (playerId: string, nowMs: number) => void;
} => ({
  tickMuster: (nowMs: number): void => {
    const musterTilesByOwner = getMusterTilesByOwner();
    tickMuster({ nowMs, musterTilesByOwner, ...buildContext(musterTilesByOwner) });
  },
  // Re-ticks one player's own muster flags on demand, right after a command
  // mutates one of them (e.g. SET_MUSTER) — so the command's own tile delta
  // already carries a correct amount/ratePerMin instead of the player
  // waiting up to 30s for the next tickMuster sweep to stamp one. Passes the
  // player's *entire* flag set (not just the one just touched), same as
  // tickWatchedMusterTiles, so activeMusterCount's throughput split is
  // recomputed correctly across all of that player's flags, not just one.
  tickMusterForPlayer: (playerId: string, nowMs: number): void => {
    const allMusterTilesByOwner = getMusterTilesByOwner();
    const playerTiles = allMusterTilesByOwner.get(playerId);
    if (!playerTiles || playerTiles.size === 0) return;
    const filteredMusterTiles = new Map<string, Set<string>>([[playerId, playerTiles]]);
    tickMuster({ nowMs, musterTilesByOwner: filteredMusterTiles, ...buildContext(filteredMusterTiles) });
  },
  tickWatchedMusterTiles: (nowMs: number): void => {
    const watched = getWatchedMusterTileByPlayer();
    // Build a filtered view of musterTilesByOwner containing only watched players.
    // Passing all of each player's muster tiles preserves the throughput-split
    // calculation (activeMusterCount) across their flags.
    const allMusterTilesByOwner = getMusterTilesByOwner();
    const filteredMusterTiles = new Map<string, Set<string>>();
    for (const [playerId, tileKey] of watched) {
      const playerTiles = allMusterTilesByOwner.get(playerId);
      if (!playerTiles?.has(tileKey)) continue;
      filteredMusterTiles.set(playerId, playerTiles);
    }
    if (filteredMusterTiles.size > 0) {
      tickMuster({ nowMs, musterTilesByOwner: filteredMusterTiles, ...buildContext(filteredMusterTiles) });
    }
    // Every other human ADVANCE/MARCH flag gets a fire-only pass on this
    // same 1s cadence -- see tickMusterAutoFire.
    const autoFireTiles = humanAutoFireMusterTiles(allMusterTilesByOwner, filteredMusterTiles, buildContext);
    if (autoFireTiles) tickMusterAutoFire({ nowMs, musterTilesByOwner: autoFireTiles.musterTilesByOwner, ...autoFireTiles.context });
  }
});

/**
 * Picks out the human players (other than `exclude`, already fully ticked)
 * who have at least one ADVANCE/MARCH flag, and builds their tick context --
 * or undefined when there are none, so an idle server never pays for
 * buildContext. AI flags stay on the 30s territory-automation cadence: their
 * planner already budgets around it, and speeding them up 30x would be a
 * balance change nobody asked for.
 */
const humanAutoFireMusterTiles = (
  allMusterTilesByOwner: ReadonlyMap<string, Set<string>>,
  exclude: ReadonlyMap<string, Set<string>>,
  buildContext: (musterTilesByOwner: ReadonlyMap<string, Set<string>>) => MusterTickContext
): { musterTilesByOwner: Map<string, Set<string>>; context: MusterTickContext } | undefined => {
  let candidates: Map<string, Set<string>> | undefined;
  let context: MusterTickContext | undefined;
  for (const [playerId, musterKeys] of allMusterTilesByOwner) {
    if (exclude.has(playerId) || musterKeys.size === 0) continue;
    context ??= buildContext(allMusterTilesByOwner);
    if (context.players.get(playerId)?.isAi !== false) continue;
    let hasAutoFireFlag = false;
    for (const tileKey of musterKeys) {
      const mode = context.tiles.get(tileKey)?.muster?.mode;
      if (mode === "ADVANCE" || mode === "MARCH" || isHoldBorderFlag(context.tiles.get(tileKey)?.muster)) { hasAutoFireFlag = true; break; }
    }
    if (!hasAutoFireFlag) continue;
    candidates ??= new Map<string, Set<string>>();
    candidates.set(playerId, musterKeys);
  }
  return candidates && context ? { musterTilesByOwner: candidates, context } : undefined;
};

/**
 * Fire-only pass for ADVANCE/MARCH flags: runs the same auto-fire search
 * tickMuster does, but skips manpower accrual (and the tile delta every
 * accrual step emits), so it is cheap to run every second.
 *
 * Without this an unwatched flag could only launch one action per 30s
 * territory-automation sweep -- a MARCH that had to expand ten tiles toward
 * a target took five minutes, and the player had to keep the flag's tile
 * menu open (which is what "watching" it means) to make it act promptly.
 * Accrual stays on the slower sweep; the per-flag cooldowns in
 * advanceCooldowns still gate how often the search itself actually runs.
 */
export const tickMusterAutoFire = (input: MusterTickInput): void => {
  for (const [playerId, musterKeys] of input.musterTilesByOwner) {
    for (const tileKey of musterKeys) {
      const tile = input.tiles.get(tileKey);
      if (!tile?.muster || tile.muster.ownerId !== playerId) continue;
      if (tile.muster.setAt != null && input.nowMs - tile.muster.setAt > MUSTER_STALE_MS) continue;
      // Hold the border (focus BORDER) runs the same search, limited to retaking nearby frontier.
      if (tile.muster.mode === "ADVANCE" || isHoldBorderFlag(tile.muster)) maybeAdvanceFire(input, tile, playerId);
      else if (tile.muster.mode === "MARCH") maybeMarchFire(input, tile, playerId);
    }
  }
};

/**
 * Accumulation tick for the mustering system. The player's manpower regen rate
 * is split evenly across all active flags (depot bonus applied per tile).
 * Each flag starts capped at musterFlagCap's default share of the player's
 * manpower cap (the larger of 10% and MUSTER_FLAG_BASE_CAP_FLOOR) so a single flag
 * can never lock up the whole pool by default — raising it takes a
 * deliberate "Expand Capacity" press (UPGRADE_MUSTER_CAP command, +another
 * 10% share per press, tracked as capLevel on the tile; free for now, see
 * runtime-muster-cap-upgrade-command.ts), or committing more to the flag's
 * march or attack than it can stage, which expands it just far enough
 * (musterCapLevelToFit).
 *
 * Stale musters (set more than MUSTER_STALE_MS ago) are auto-cleared with a
 * full manpower refund so the pool doesn't stay permanently locked. So are AI
 * flags with nothing left to attack in reach (shouldDisbandAiFlag).
 *
 */
export const tickMuster = (input: MusterTickInput): void => {
  for (const [playerId, musterKeys] of input.musterTilesByOwner) {
    if (musterKeys.size === 0) continue;
    const player = input.players.get(playerId);
    if (!player) continue;

    input.applyManpowerRegen(player, input.nowMs);

    const outpostKeys = outpostTileKeysForPlayer(input, playerId);
    const depotPositions = input.neuralWorksPositionsForPlayer(playerId);

    // Count non-stale flags; throughput is split evenly across the ones still
    // filling (a stopped / awaiting-orders flag is paused, muster-fill-pause.ts,
    // and takes no share).
    let activeMusterCount = 0;
    let fillingMusterCount = 0;
    let staleMusterCount = 0;
    for (const tileKey of musterKeys) {
      const tile = input.tiles.get(tileKey);
      if (!tile?.muster || tile.muster.ownerId !== playerId) continue;
      if (tile.muster.setAt != null && input.nowMs - tile.muster.setAt > MUSTER_STALE_MS) {
        staleMusterCount++;
        continue;
      }
      activeMusterCount++;
      if (!isMusterFillPaused(tile.muster, player, input.regimentsOnly === true)) fillingMusterCount++;
    }
    // A House whose flags are all stale still needs them cleared below (they used to linger for good).
    if (activeMusterCount === 0 && staleMusterCount === 0) continue;

    const musterPoolFloor = musterPoolFloorFor(player);
    const fillRatePerMin = musterFillRatePerMin(input.playerManpowerCap(player), player.manpower);
    const batchCommandId = `muster-tick:${playerId}:${input.nowMs}`;
    const batchDeltas: ReturnType<MusterTickInput["tileDeltaFromState"]>[] = [];
    // Other players see flags too (SET_MUSTER broadcasts them), so a cleared
    // flag has to be broadcast as well or it lingers on everyone else's map.
    const clearedBroadcastDeltas: SimulationTileWireDelta[] = [];

    for (const tileKey of musterKeys) {
      const tile = input.tiles.get(tileKey);
      if (!tile?.muster || tile.muster.ownerId !== playerId) continue;

      // Auto-clear stale musters, and AI flags with nothing left to attack
      // (war over by truce/alliance/enemy gone, and no barbarians in reach) or
      // only fights they would lose (weapons gap --
      // see muster-ai-disband.ts): its regiments walk home, the rest of its manpower goes back to the pool.
      const stale = tile.muster.setAt != null && input.nowMs - tile.muster.setAt > MUSTER_STALE_MS;
      const warOver = !stale && player.isAi === true && shouldDisbandAiFlag(input, tile, playerId);
      // A flag on an ally's land stays only while that land is still an ally's
      // and still connected to the flag owner's own (muster-allied-ground.ts).
      const offAlliedGround = !stale && !warOver && tile.ownerId !== playerId && !isSimulationMusterGround(input.tiles, player, tile);
      if (stale || warOver || offAlliedGround) {
        returnFlagToHouse(player, tile.muster, tile.x, tile.y, input.nowMs, (p, amount) => creditManpower(p, amount, input.playerManpowerCap(p)));
        const clearedTile: DomainTileState = { ...tile, muster: undefined };
        input.replaceTileState(tileKey, clearedTile);
        batchDeltas.push({ ...input.tileDeltaFromState(clearedTile), musterJson: "", ...(offAlliedGround ? { forceVisibleForPlayerId: playerId } : {}) });
        clearedBroadcastDeltas.push({ x: clearedTile.x, y: clearedTile.y, ownerId: clearedTile.ownerId, ownershipState: clearedTile.ownershipState, musterJson: "" });
        if (offAlliedGround) runtimeLogInfo({ playerId, tileKey, refunded: tile.muster.amount }, "[muster] cleared flag no longer on connected allied ground");
        if (warOver) runtimeLogInfo({ playerId, tileKey, refunded: tile.muster.amount }, "[muster] disbanded AI flag with nothing worth attacking in reach");
        continue;
      }

      const elapsedMin = Math.max(0, (input.nowMs - tile.muster.updatedAt) / 60_000);
      const depotMult = musterSpeedMultiplier(tile, outpostKeys, depotPositions);
      const wonderMusterRateMult = player.wonderMusterRateMultiplier ?? 1;
      // A flag's cap defaults to a fraction of the player's manpower cap
      // (musterFlagCap) and only grows further through paid "Expand
      // Capacity" presses (capLevel), never on its own — musterFlagCap
      // itself clamps to the manpower cap so an upgraded flag can't demand
      // more than the pool could ever hold.
      const flagCap = musterFlagCap(input.playerManpowerCap(player), tile.muster.capLevel);
      // A spending limit on the flag's orders (MusterState.spendCap) stops the refill below its cap.
      const headroom = Math.max(0, (tile.muster.mode === "MARCH" ? flagCap : musterStageLimit(flagCap, tile.muster.spendCap)) - tile.muster.amount);
      // A stopped / awaiting-orders flag doesn't refill until it gets new orders (muster-fill-pause.ts).
      const fillPaused = isMusterFillPaused(tile.muster, player, input.regimentsOnly === true);
      if (fillPaused) incrementMusterFillPaused();
      const rawRatePerMin = fillPaused ? 0 : (fillRatePerMin / Math.max(1, fillingMusterCount)) * depotMult * wonderMusterRateMult;
      // AI flags may only draw pool manpower above the build floor (see
      // ai-build-manpower-floor.ts); ratePerMin above stays the nominal rate so
      // the client's interpolation is unaffected.
      const drawable = Math.max(0, player.manpower - musterPoolFloor);
      const inflow = Math.min(rawRatePerMin * elapsedMin, headroom, drawable);
      // Quantized to ~3 decimals so the client's local-clock interpolation
      // has a stable, near-jitter-free rate to extrapolate against, and so
      // an unstable float doesn't defeat an equality guard and cause
      // unbounded re-emission (the exact failure mode behind outage 8d4f9e6).
      const ratePerMin = Math.round(rawRatePerMin * 1000) / 1000;

      let currentTile = tile;
      let tileDeltaQueued = false;
      if (inflow > 0.0001) {
        player.manpower -= inflow;
        noteAwayFlagDraw(player, inflow, input.nowMs);
        currentTile = {
          ...tile,
          muster: {
            ...tile.muster,
            amount: tile.muster.amount + inflow,
            updatedAt: input.nowMs,
            ratePerMin
          }
        };
        input.replaceTileState(tileKey, currentTile);
        batchDeltas.push(input.tileDeltaFromState(currentTile));
        tileDeltaQueued = true;
      } else if (tile.muster.ratePerMin !== ratePerMin) {
        // The rate itself changed (a brand-new flag has no ratePerMin yet,
        // or a sibling flag joined/left and shifted this one's throughput
        // share) even though there's no inflow to apply right now — the
        // client still needs this delta to know the new rate, so (unlike
        // the silent elapsedMin-only branch below) this one emits. This is
        // what lets tickMusterForPlayer (called right after SET_MUSTER)
        // give a brand-new flag a correct ratePerMin on its very first
        // sample instead of waiting for the next periodic sweep.
        currentTile = {
          ...tile,
          muster: { ...tile.muster, updatedAt: input.nowMs, ratePerMin }
        };
        input.replaceTileState(tileKey, currentTile);
        batchDeltas.push(input.tileDeltaFromState(currentTile));
        tileDeltaQueued = true;
      } else if (elapsedMin > 0) {
        // Rate is unchanged and there's no inflow (pool empty) -- just
        // re-stamp updatedAt so elapsed time doesn't silently accumulate,
        // without emitting a delta (deliberate: avoids repeat network
        // chatter for an idle flag with nothing new to report).
        currentTile = {
          ...tile,
          muster: { ...tile.muster, updatedAt: input.nowMs, ratePerMin }
        };
        input.replaceTileState(tileKey, currentTile);
      }

      // ADVANCE/MARCH auto-fire runs regardless of inflow so a full flag still strikes.
      if (currentTile.muster?.mode === "ADVANCE" || isHoldBorderFlag(currentTile.muster)) {
        maybeAdvanceFire(input, currentTile, playerId);
      } else if (currentTile.muster?.mode === "MARCH") {
        maybeMarchFire(input, currentTile, playerId);
      }
      // Auto-fire can replace the tile (status sync, "clearing" mark, back to HOLD)
      // and emits its own deltas straight away. The batch below goes out last, so
      // if it still carried this tile's pre-fire state it would overwrite them on
      // the client -- queue the tile's current state after it, so the newest wins.
      if (tileDeltaQueued) {
        const afterFire = input.tiles.get(tileKey);
        if (afterFire && afterFire !== currentTile) batchDeltas.push(input.tileDeltaFromState(afterFire));
      }
    }

    if (batchDeltas.length > 0) {
      input.emitEvent({
        eventType: "TILE_DELTA_BATCH",
        commandId: batchCommandId,
        playerId,
        playerManpower: player.manpower,
        tileDeltas: batchDeltas
      });
    }
    if (clearedBroadcastDeltas.length > 0) {
      input.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: `${batchCommandId}:bc`, playerId: "__broadcast__", tileDeltas: clearedBroadcastDeltas });
    }
  }
};
// musterSpeedMultiplier / outpostTileKeysForPlayer: see muster-depot-speed.ts.
