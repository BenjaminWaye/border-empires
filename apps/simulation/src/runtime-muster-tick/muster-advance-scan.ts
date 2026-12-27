import { isBlockedByHostTreaty } from "../allied-flag-supply/allied-flag-supply.js";
import { isFrontierAdjacent } from "../frontier-adjacency/frontier-adjacency.js";
import type { DomainTileState } from "@border-empires/game-domain";
import { chebyshevDistanceSimple, coordsInChebyshevRadius } from "../territory-automation/territory-automation.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { isAlliedOrTruced } from "../runtime-player-factory.js";
import type { MusterTickInput } from "./runtime-muster-tick.js";
import { ADVANCE_MAX_RANGE_TILES, isNearerAdvanceCandidate, musterWalkFilter, type AdvanceCandidate } from "./muster-auto-fire-shared.js";
import type { OrderTargeting } from "./muster-order-targets.js";

/** With orders, the order's rank decides first; then fewest hops, then distance (isNearerAdvanceCandidate). */
const isBetterCandidate = (a: AdvanceCandidate, b: AdvanceCandidate | undefined, order: OrderTargeting | undefined): boolean => {
  if (!b) return true;
  if (order) {
    const ra = order.rank(a.enemy);
    const rb = order.rank(b.enemy);
    if (ra !== rb) return ra < rb;
  }
  return isNearerAdvanceCandidate(a, b);
};

/**
 * ADVANCE's candidate scan, split out of runtime-muster-tick.ts: a BFS through
 * the player's connected owned tiles from the flag, returning the nearest
 * attackable enemy tile (whether or not the flag can afford it yet) and the
 * nearest one it can afford right now. See pickAdvanceTarget for how the two
 * are used.
 */

export const scanAdvanceCandidates = (
  input: MusterTickInput,
  musterTile: DomainTileState,
  playerId: string,
  availableMuster: number,
  order?: OrderTargeting,
  /** True for a target not worth attacking at these odds: passed over. */
  isPoorOdds?: (attack: { from: DomainTileState; enemy: DomainTileState; manpower: number; flagKey: string }) => boolean
): { nearest: AdvanceCandidate | undefined; nearestAffordable: AdvanceCandidate | undefined; engagedResolvesAt: number | undefined; passedOver: AdvanceCandidate | undefined } => {
  const originKey = simulationTileKey(musterTile.x, musterTile.y);
  const getTile = (x: number, y: number): DomainTileState | undefined =>
    input.tiles.get(simulationTileKey(x, y));

  // BFS through connected owned tiles, collecting every attackable enemy tile
  // found along the way instead of stopping at the first one. Tracks each
  // owned tile's hop depth from the flag (a dock link is one hop regardless
  // of the real distance it crosses) so both the range cap and the
  // nearest-candidate tie-break are dock-fair; Chebyshev distance only breaks
  // ties between candidates found at the same hop depth.
  // Uses a head pointer instead of shift() to keep dequeue O(1).
  const bridgeLinksByKey = input.aetherBridgeNeighborKeysForPlayer(playerId);
  const actor = input.players.get(playerId);
  const walkable = musterWalkFilter(musterTile, playerId, actor);
  const visited = new Set<string>([originKey]);
  const depthByKey = new Map<string, number>([[originKey, 0]]);
  const queue: DomainTileState[] = [musterTile];
  let head = 0;
  // Nearest reachable/unlocked enemy tile regardless of whether this flag
  // can currently afford it. The flag commits to this tile: if it can't pay
  // yet it saves up rather than spending its manpower on a cheaper, farther
  // tile (see pickAdvanceTarget).
  let nearest: AdvanceCandidate | undefined;
  // Nearest tile the flag can pay for right now -- only used as the fallback
  // when `nearest` costs more than this flag can hold (its musterFlagCap).
  let nearestAffordable: AdvanceCandidate | undefined;
  // An otherwise-attackable enemy tile at our border was skipped only because
  // it (or the tile we'd launch from) is mid-fight. The front is right here,
  // so the caller must wait on that fight rather than treat "no candidate" as
  // "no enemy nearby" and wander off expanding toward it. Holds the soonest
  // such fight's resolvesAt.
  let engagedResolvesAt: number | undefined;
  // The nearest tile passed over for its odds (isPoorOdds).
  let passedOver: AdvanceCandidate | undefined;

  while (head < queue.length) {
    const current = queue[head++]!;
    const currentKey = simulationTileKey(current.x, current.y);
    const currentDepth = depthByKey.get(currentKey)!;

    const dockLinkedKeys = input.dockCrossingTargetsByDockTileKey.get(currentKey) ?? [];
    const bridgeLinkedKeys = bridgeLinksByKey.get(currentKey) ?? [];
    const neighborCoords = [
      ...coordsInChebyshevRadius(current.x, current.y, 1),
      ...dockLinkedKeys.map((key) => {
        const [nx, ny] = key.split(",").map(Number);
        return { x: nx!, y: ny! };
      }),
      ...bridgeLinkedKeys.map((key) => {
        const [nx, ny] = key.split(",").map(Number);
        return { x: nx!, y: ny! };
      })
    ];

    for (const { x, y } of neighborCoords) {
      const neighbor = getTile(x, y);
      if (!neighbor || neighbor.terrain !== "LAND") continue;
      const nKey = simulationTileKey(x, y);

      if (walkable(neighbor)) {
        // Bound the traversal, not just the result. ADVANCE_MAX_RANGE_TILES
        // was previously only a filter on candidates (below, and at the
        // `best.hops >` check after the loop), so the walk itself still
        // covered the player's entire connected territory every tick, for
        // every raised flag -- O(owned tiles) of map lookups and per-tile
        // array allocation whose results were then thrown away past the cap.
        // On a big empire under live load that is the sim's hottest loop.
        //
        // Stopping here is result-identical: an owned tile at depth d only
        // contributes enemy candidates at d + 1, and every candidate past
        // ADVANCE_MAX_RANGE_TILES is discarded anyway. So a tile at depth
        // >= the cap can only produce already-rejected candidates, and never
        // expanding it cannot change which target is chosen.
        if (!visited.has(nKey) && currentDepth + 1 < Math.min(ADVANCE_MAX_RANGE_TILES, order?.maxHops ?? ADVANCE_MAX_RANGE_TILES)) {
          visited.add(nKey);
          depthByKey.set(nKey, currentDepth + 1);
          queue.push(neighbor);
        }
      } else if (
        // Allied ground is walked; of it only the flag's own tile launches, to tiles it touches.
        (current.ownerId === playerId || (current === musterTile && isFrontierAdjacent(current.x, current.y, x, y) && !isBlockedByHostTreaty(current.ownerId ?? "", neighbor.ownerId, input.players))) &&
        neighbor.ownerId &&
        (neighbor.ownershipState === "FRONTIER" || neighbor.ownershipState === "SETTLED" || neighbor.ownershipState === "BARBARIAN") &&
        // An ally's or truced player's tile is not a target: the attack would
        // only be rejected, and as the nearest candidate it would be re-picked
        // every tick in front of real enemies.
        !(actor && isAlliedOrTruced(actor, neighbor.ownerId)) &&
        // Standing orders narrow what the flag goes after (muster-order-targets.ts).
        (!order || order.accepts(neighbor))
      ) {
        // Only a tile already under attack is off-limits, as a launch tile or a
        // target. Being the origin of some other fight (ours or the enemy's) is
        // not a lock -- see CombatLockIndex and validateFrontierCommand.
        const blockingLock = input.locksByTile.targetLockAt(currentKey) ?? input.locksByTile.targetLockAt(nKey);
        if (blockingLock) {
          if (engagedResolvesAt === undefined || blockingLock.resolvesAt < engagedResolvesAt) engagedResolvesAt = blockingLock.resolvesAt;
          continue;
        }
        const candidate: AdvanceCandidate = {
          from: current,
          enemy: neighbor,
          hops: currentDepth + 1,
          dist: chebyshevDistanceSimple(musterTile.x, musterTile.y, neighbor.x, neighbor.y),
          required: input.requiredMusterForTarget(neighbor, playerId)
        };
        const nearer = isBetterCandidate(candidate, nearest, order);
        const nearerAffordable = availableMuster >= candidate.required && isBetterCandidate(candidate, nearestAffordable, order);
        if (!nearer && !nearerAffordable) continue;
        // Weighed last, so only a tile that would otherwise be chosen costs an odds check.
        if (isPoorOdds?.({ from: current, enemy: neighbor, manpower: candidate.required, flagKey: originKey })) {
          if (isBetterCandidate(candidate, passedOver, order)) passedOver = candidate;
          continue;
        }
        if (nearer) nearest = candidate;
        if (nearerAffordable) nearestAffordable = candidate;
      }
    }
  }

  return { nearest, nearestAffordable, engagedResolvesAt, passedOver };
};
