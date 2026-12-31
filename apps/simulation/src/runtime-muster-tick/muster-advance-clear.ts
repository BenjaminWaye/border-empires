import { appendPlayerEventLogEntry, type DomainTileState } from "@border-empires/game-domain";
import { WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY, isNewcomerProtected } from "@border-empires/shared";
import { isAlliedOrTruced } from "../runtime-player-factory.js";
import { isBlockedByHostTreaty } from "../allied-flag-supply/allied-flag-supply.js";
import { BARBARIAN_PLAYER_ID } from "../ai/system-job-barbarian-planner.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import type { MusterTickInput } from "./runtime-muster-tick.js";
import { ADVANCE_MAX_RANGE_TILES, musterWalkFilter } from "./muster-auto-fire-shared.js";

/**
 * "Clear this area and report back" behaviour for a human ADVANCE flag --
 * the macro-level order: plant a flag near a group of enemies, set it to
 * ADVANCE, walk away. Plain ADVANCE only ever sees enemies already touching
 * the player's own border, so barbarians standing out in the wilderness (or a
 * rival's border a few tiles off) were invisible to it and the player had to
 * expand out to each one by hand.
 *
 * AI flags are excluded: their planner budgets around today's behaviour, and
 * letting them expand toward enemies would be a balance change.
 */
export const isHumanFlagOwner = (input: MusterTickInput, playerId: string): boolean =>
  input.players.get(playerId)?.isAi === false;

// Ownership states ADVANCE/MARCH treat as attackable -- see their BFS filters.
const isAttackableState = (state: DomainTileState["ownershipState"]): boolean =>
  state === "FRONTIER" || state === "SETTLED" || state === "BARBARIAN";

export type HostileFind = { tile: DomainTileState; steps: number };

/** True when `a` is a better pick than `b` at the same step count: a barbarian (the softer target), then lowest y, then x. */
const winsTie = (a: DomainTileState, b: DomainTileState): boolean => {
  const aBarb = a.ownerId === BARBARIAN_PLAYER_ID;
  const bBarb = b.ownerId === BARBARIAN_PLAYER_ID;
  if (aBarb !== bBarb) return aBarb;
  return a.y !== b.y ? a.y < b.y : a.x < b.x;
};

/**
 * Nearest hostile tile within ADVANCE_MAX_RANGE_TILES *steps* of the flag, where
 * a step moves through the flag owner's own land or neutral land -- never water
 * or mountains, and never another player's land (that is a target, not a road).
 * Hostile means a barbarian or a player who is not an ally and has no truce,
 * on a tile the flag owner can currently see -- a hostile in the fog is
 * ignored, so the flag never expands out exploring for one.
 *
 * This is how far a flag can really send troops, so it is also what decides
 * whether the order is finished: an enemy across a lake or behind a mountain
 * range is not in range even if it is close in a straight line, and an enemy
 * that merely doesn't touch our border yet is, if neutral ground leads to it.
 * It is the counterpart to the attack search in muster-advance-fire.ts, which
 * only walks our own land (an attack must launch from an owned tile); this
 * one also walks neutral land because that is where the flag expands next.
 *
 * Ties at the same step count prefer a barbarian, then the lowest y, then x, so
 * the choice is stable tick to tick. A plain breadth-first walk with one key
 * per tile and no per-neighbor arrays: idle flags run it on every search.
 */
export const nearestHostileWithinSteps = (
  input: MusterTickInput,
  flag: DomainTileState,
  playerId: string,
  accepts: (tile: DomainTileState) => boolean = () => true
): DomainTileState | undefined => hostilesWithinSteps(input, flag, playerId, { accepts })[0]?.tile;

export type HostileWalkOptions = {
  /** Which hostile tiles count as finds. Default: all. */
  accepts?: ((tile: DomainTileState) => boolean) | undefined;
  /** Fogged tiles that still count as finds (Take towns: towns the player remembers there). */
  knownInFog?: ((tile: DomainTileState) => boolean) | undefined;
  /** Hostile land the walk crosses as if it were a road, never a find: a town's own land, to see if the town is reachable. */
  crosses?: ((tile: DomainTileState) => boolean) | undefined;
  /** Every find, nearest first, instead of only the nearest. */
  all?: boolean | undefined;
};

/** nearestHostileWithinSteps's walk, with the options Take towns' towns remembered in the fog need (muster-known-towns.ts). */
export const hostilesWithinSteps = (
  input: MusterTickInput,
  flag: DomainTileState,
  playerId: string,
  options: HostileWalkOptions = {}
): HostileFind[] => {
  const accepts = options.accepts ?? (() => true);
  const finds: HostileFind[] = [];
  const actor = input.players.get(playerId);
  if (!actor) return finds;
  const walkable = musterWalkFilter(flag, playerId, actor);
  // Dock and aether-bridge crossings are one step, same as in the attack search
  // (muster-advance-fire.ts), so an enemy across one is not "out of range".
  const bridgeLinks = input.aetherBridgeNeighborKeysForPlayer(playerId);
  const visited = new Set<number>([flag.y * WORLD_WIDTH + flag.x]);
  const queue: DomainTileState[] = [flag];
  const queueDepth: number[] = [0];
  let best: HostileFind | undefined;

  const consider = (x: number, y: number, depth: number, from: DomainTileState): void => {
    const numericKey = y * WORLD_WIDTH + x;
    if (visited.has(numericKey)) return;
    visited.add(numericKey);
    const tile = input.tiles.get(simulationTileKey(x, y));
    if (!tile || tile.terrain !== "LAND") return;
    // A crossed tile is a road unless it is itself a find (a town on its owner's land).
    if (!tile.ownerId || walkable(tile) || (options.crosses?.(tile) && !accepts(tile))) {
      // Our land or neutral land (and allied land for a flag raised on it): a road. Hostile tiles found from a node at
      // depth d are d + 1 steps away, so nodes at the cap stay leaves.
      if (depth + 1 < ADVANCE_MAX_RANGE_TILES) {
        queue.push(tile);
        queueDepth.push(depth + 1);
      }
      return;
    }
    if (!isAttackableState(tile.ownershipState) || isAlliedOrTruced(actor, tile.ownerId) || isNewcomerProtected(tile, input.nowMs)) return;
    // Seen across a host's land: not a target from there if the host is sworn or at truce with it
    // (HOST_TREATY). Left unvisited, so it still counts if reached from the player's own land.
    if (from.ownerId && from.ownerId !== playerId && isBlockedByHostTreaty(from.ownerId, tile.ownerId, input.players)) {
      visited.delete(numericKey);
      return;
    }
    // Only advance on what the player can see: a flag holds a front, it
    // doesn't scout, so a hostile out in the fog never pulls it off to expand --
    // save what its orders know is there (Take towns: a town remembered in the fog).
    if (!input.isTileVisibleToPlayer(playerId, x, y) && !options.knownInFog?.(tile)) return;
    // A flag with standing orders only closes in on what its orders go after.
    if (!accepts(tile)) return;
    if (options.all) {
      finds.push({ tile, steps: depth + 1 });
      return;
    }
    if (!best || depth + 1 < best.steps || (depth + 1 === best.steps && winsTie(tile, best.tile))) {
      best = { tile, steps: depth + 1 };
    }
  };

  for (let head = 0; head < queue.length; head += 1) {
    const depth = queueDepth[head]!;
    // Anything found from here on is at least depth + 1 steps away.
    if (best && depth + 1 > best.steps) break;
    const node = queue[head]!;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        consider(wrapX(node.x + dx, WORLD_WIDTH), wrapY(node.y + dy, WORLD_HEIGHT), depth, node);
      }
    }
    // Only docks and bridge endpoints have links; the key is built just for them.
    if (node.dockId !== undefined || bridgeLinks.size > 0) {
      const nodeKey = simulationTileKey(node.x, node.y);
      for (const linkedKeys of [input.dockCrossingTargetsByDockTileKey.get(nodeKey), bridgeLinks.get(nodeKey)]) {
        for (const linkedKey of linkedKeys ?? []) {
          const [lx, ly] = linkedKey.split(",").map(Number);
          if (lx !== undefined && ly !== undefined) consider(lx, ly, depth, node);
        }
      }
    }
  }
  if (best) finds.push(best);
  return finds;
};

/**
 * Records that this human ADVANCE flag has engaged with something (see
 * MusterState.clearing) -- call it once a command was actually accepted, so a
 * rejected attack or expansion doesn't count. A no-op for AI flags, whose
 * ADVANCE behaviour is unchanged. Reads the *current* tile rather than trusting
 * the caller's copy, which syncMusterStatus may already have replaced this tick,
 * and emits one delta (the first time only) so the client can show it.
 */
export const markAdvanceClearing = (input: MusterTickInput, originKey: string, playerId: string): void => {
  if (!isHumanFlagOwner(input, playerId)) return;
  const tile = input.tiles.get(originKey);
  if (!tile?.muster || tile.muster.clearing) return;
  const markedTile: DomainTileState = { ...tile, muster: { ...tile.muster, clearing: true } };
  input.replaceTileState(originKey, markedTile);
  input.emitEvent({
    eventType: "TILE_DELTA_BATCH",
    commandId: `muster-clearing:${playerId}:${originKey}:${input.nowMs}`,
    playerId,
    tileDeltas: [input.tileDeltaFromState(markedTile)]
  });
};

/**
 * Ends a finished clearing order: the flag drops back to HOLD and the player
 * gets an "Area cleared" Activity Feed entry (pushed immediately, and kept in
 * the durable event log for players who were offline).
 */
export const completeAdvanceClearing = (input: MusterTickInput, originKey: string, playerId: string, doneText?: string): void => {
  const tile = input.tiles.get(originKey);
  if (!tile?.muster) return;
  // A flag still carrying a pre-camp hunt order (MusterState.hunt) drops it and its clicked tile.
  const { targetX: _targetX, targetY: _targetY, ...musterWithoutTarget } = tile.muster;
  const holdTile: DomainTileState = {
    ...tile,
    muster: {
      ...(tile.muster.hunt ? musterWithoutTarget : tile.muster),
      mode: "HOLD",
      clearing: undefined,
      // Take towns / Inflict losses are ADVANCE orders: done, the flag holds with no focus.
      focus: undefined,
      focusOwnerId: undefined,
      hunt: undefined,
      inFlight: undefined,
      inFlightCount: undefined,
      nextActionAt: undefined,
      fightX: undefined,
      fightY: undefined,
      noTargetInRange: undefined,
      insufficientManpower: undefined,
      awaitingOrders: { at: input.nowMs }
    }
  };
  const commandId = `muster-area-cleared:${playerId}:${originKey}:${input.nowMs}`;
  input.replaceTileState(originKey, holdTile);
  input.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId, tileDeltas: [input.tileDeltaFromState(holdTile)] });
  input.advanceCooldowns.delete(originKey);
  const player = input.players.get(playerId);
  if (!player) return;
  appendPlayerEventLogEntry(player, {
    type: "AREA_CLEARED",
    text: doneText ?? `Area cleared near (${tile.x}, ${tile.y}). The flag awaits orders.`,
    occurredAt: input.nowMs,
    x: tile.x,
    y: tile.y
  });
  input.emitPlayerStateUpdate({ commandId, playerId });
};
