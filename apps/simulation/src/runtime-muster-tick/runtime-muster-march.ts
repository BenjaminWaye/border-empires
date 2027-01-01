import type { DomainTileState } from "@border-empires/game-domain";
import { isBlockedByHostTreaty } from "../allied-flag-supply/allied-flag-supply.js";
import { isFrontierAdjacent } from "../frontier-adjacency/frontier-adjacency.js";
import { coordsInChebyshevRadius } from "../territory-automation/territory-automation.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import type { MusterTickInput } from "./runtime-muster-tick.js";
import { deviationFromMarchLine } from "./muster-march-pathfinding.js";
import { planMarchRoute } from "./muster-march-route-plan.js";
import { endMarch, isStraighterRoute, type MarchRouteScore } from "./muster-march-route.js";
import { ADVANCE_EMPTY_COOLDOWN_MS, ADVANCE_FAR_COOLDOWN_MS, ADVANCE_MAX_RANGE_TILES, ADVANCE_THROTTLE_DIST, locksSourcedFromMusterTile, musterWalkFilter, syncMusterStatus } from "./muster-auto-fire-shared.js";
import { MUSTER_MARCH_MAX_ROUTE_STEPS, WORLD_HEIGHT, WORLD_WIDTH, isNewcomerProtected } from "@border-empires/shared";
import { aiBattleCommit, emptyMarchWait, flagRestsFirst, regimentWaitForTile, regimentsBackFromFight, withRegimentSizing } from "./muster-regiment-sizing.js";
import { isAlliedOrTruced } from "../runtime-player-factory.js";
import { marchRegroups, reportMarchWait, reportSiegeWait } from "./muster-march-wait.js";
import { musterFlagCapFor as flagCapForOwner } from "./muster-fill-pause.js";
import { chargeMarchStep, fundMarchClaim, returnMarchClaimFunds, marchSpareManpower, countSiegeAttackVectors, isMarchSiegeTarget, marchAttackCommit, MARCH_ROUTE_CORRIDOR_SLACK, marchFightsAtOnce, siegeFrontsWanted, touchesSiegeTarget, widensSiegeFoothold } from "./muster-march-siege.js";

/**
 * MARCH auto-fire: like ADVANCE, but instead of firing at the nearest
 * attackable enemy tile, it steers toward a chosen (targetX, targetY) tile.
 * The BFS crosses the player's own owned tiles, collecting every attackable
 * enemy tile found along the way, plus every neutral (unowned) LAND tile
 * bordering owned territory as an EXPAND candidate.
 *
 * MARCH follows the straightest route from the flag to the target. It does
 * not try to be clever about capture speed (attack vs expand timings) --
 * route choice is the player's job; the flag just walks the line it was
 * given. Candidates are ranked by, in order:
 *
 *   1. Whole-route length: BFS hops from the flag to the candidate + the real
 *      tile-step distance from the candidate to the target (from
 *      buildTerrainDistanceField, a flood rooted at the target that routes
 *      around water instead of guessing a straight line). This is the length
 *      of the shortest flag -> candidate -> target route, so a candidate that
 *      needs a detour -- e.g. marching far along owned ground to find a
 *      shortcut fight -- loses to one on the direct line.
 *   2. Remaining distance to the target: among equally short routes, the
 *      candidate furthest along the route wins. Without this, the earlier
 *      hop-counting version tie-broke by BFS discovery order and picked a
 *      sideways detour over the straight continuation down an owned corridor
 *      (see muster-march-routing.test.ts's corridor regression).
 *   3. Perpendicular distance from the straight flag -> target line
 *      (deviationFromMarchLine): Chebyshev movement has many equally short
 *      routes, so this keeps the march on the ruler-drawn line.
 *   4. Frontier over settled: among routes equally short *and* equally
 *      straight, a candidate that isn't a SETTLED enemy tile (enemy
 *      frontier, barbarian, or neutral land) wins, since settled ground is a
 *      real fight that can fail. It must stay below line deviation: ranked
 *      above it, every diagonal neutral tile beside an enemy border tied the
 *      settled tile on the line and won, so a march ordered into enemy
 *      territory skirted around it across neutral land instead of going in
 *      (see muster-march-routing.test.ts's skirting regression).
 *
 * Attack and expand candidates share the same ranking; an attack wins an
 * exact tie.
 *
 * Returns true when it launched a command that was accepted.
 *
 * Every command MARCH issues (ATTACK or EXPAND) carries musterSourceX/Y set
 * to the flag's own tile, not whatever intermediate owned tile the BFS
 * launches the final hop from — runtime-frontier-command.ts uses that to
 * charge the same mechanical travel-time delay against both, attributed to
 * the flag itself, matching a company that has to march the whole way there
 * regardless of which command it ultimately executes.
 *
 * This whole scan re-runs from scratch every muster tick (see
 * runtime-muster-tick.ts) for as long as the flag stays in MARCH mode, so
 * the route is continuously re-planned against the current map as territory
 * changes hands -- there's no one-shot plan computed at march-start that
 * could go stale. maybeMarchFire itself ends the march (falls back to HOLD)
 * once the target tile is actually owned by the player; see that check
 * below.
 */
export type MarchFireOptions = {
  // Steer toward this tile instead of the flag's own march target. Used by an
  // ADVANCE flag closing on a barbarian that doesn't touch its territory yet
  // (muster-advance-fire.ts); the flag's mode/target are left untouched.
  target?: { x: number; y: number };
  // Only expand across neutral land, never attack on the way. ADVANCE uses it
  // so closing on a barbarian can't pick a fight with another player.
  expandOnly?: boolean;
};

const musterFlagCapFor = (input: MusterTickInput, playerId: string, musterTile: DomainTileState): number => {
  const player = input.players.get(playerId);
  return flagCapForOwner(player ? input.playerManpowerCap(player) : Number.MAX_SAFE_INTEGER, musterTile.muster?.capLevel, player ?? {}, input.regimentsOnly === true);
};

export const maybeMarchFire = (tickInput: MusterTickInput, musterTile: DomainTileState, playerId: string, options: MarchFireOptions = {}): boolean => {
  const input = withRegimentSizing(tickInput, musterTile, playerId); // regiments on: tiles cost whole regiments
  const musterAmount = musterTile.muster?.amount ?? 0;
  const originKey = simulationTileKey(musterTile.x, musterTile.y);
  const targetX = options.target?.x ?? musterTile.muster?.targetX;
  const targetY = options.target?.y ?? musterTile.muster?.targetY;

  if (targetX === undefined || targetY === undefined) {
    // No target set (shouldn't happen — SET_MUSTER requires one for MARCH) —
    // nothing to steer toward, so just back off.
    const nextActionAt = input.nowMs + ADVANCE_EMPTY_COOLDOWN_MS;
    input.advanceCooldowns.set(originKey, nextActionAt);
    syncMusterStatus(input, musterTile, originKey, playerId, input.nowMs, { inFlight: false, nextActionAt });
    return false;
  }

  // Target already ours — the march is complete. Fall back to HOLD so the
  // flag stops searching and the client sees the march end.
  const targetTile = input.tiles.get(simulationTileKey(targetX, targetY));
  if (!options.target && targetTile?.ownerId === playerId) {
    endMarch(input, musterTile, originKey, playerId, "complete");
    return false;
  }

  const inFlightLocks = locksSourcedFromMusterTile(input.locksByTile, originKey);
  if (inFlightLocks.length >= marchFightsAtOnce(input, playerId, Boolean(options.target))) {
    // Verbatim resolvesAt, never Math.max(…, nowMs) — see the matching
    // comment in runtime-muster-tick.ts: re-clamping an overdue lock to nowMs
    // defeats syncMusterStatus's equality guard and persists a tile-delta
    // event every tick for as long as the lock stays stuck.
    const nextLock = inFlightLocks.reduce((soonest, lock) => lock.resolvesAt < soonest.resolvesAt ? lock : soonest);
    const resolvesAt = nextLock.resolvesAt;
    // Never shorter than a hold for the player's own attack (muster-own-order-hold.ts).
    input.advanceCooldowns.set(originKey, Math.max(input.advanceCooldowns.get(originKey) ?? 0, resolvesAt));
    syncMusterStatus(input, musterTile, originKey, playerId, input.nowMs, {
      inFlight: true,
      nextActionAt: resolvesAt,
      fightX: nextLock.targetX,
      fightY: nextLock.targetY,
      inFlightCount: inFlightLocks.length
    });
    return false;
  }

  // Not a new search, so carry the previous search's reason forward instead
  // of clearing it back to the generic cooldown text for the rest of the
  // cooldown window — see the matching comment in maybeAdvanceFire.
  if (marchRegroups(input, musterTile, originKey, playerId, inFlightLocks.length, Boolean(options.target)) || flagRestsFirst(input, musterTile, playerId)) return false; // a worn regiment leaves for home first
  const cooldownUntil = input.advanceCooldowns.get(originKey) ?? 0;
  if (input.nowMs < cooldownUntil && !regimentsBackFromFight(input, musterTile, playerId, inFlightLocks.length, cooldownUntil)) {
    syncMusterStatus(input, musterTile, originKey, playerId, input.nowMs, {
      inFlight: inFlightLocks.length > 0,
      inFlightCount: inFlightLocks.length,
      nextActionAt: cooldownUntil,
      noTargetInRange: musterTile.muster?.noTargetInRange,
      insufficientManpower: musterTile.muster?.insufficientManpower,
      regimentWait: musterTile.muster?.regimentWait
    });
    return false;
  }

  const reservedMuster = inFlightLocks.reduce((total, lock) => total + (lock.actionType === "ATTACK" ? lock.manpowerCost : 0), 0);
  const availableMuster = Math.max(0, musterAmount - reservedMuster);
  if (availableMuster <= 0) {
    const nextActionAt = input.nowMs + ADVANCE_EMPTY_COOLDOWN_MS;
    input.advanceCooldowns.set(originKey, nextActionAt);
    syncMusterStatus(input, musterTile, originKey, playerId, input.nowMs, { inFlight: inFlightLocks.length > 0, inFlightCount: inFlightLocks.length, nextActionAt, insufficientManpower: true, regimentWait: emptyMarchWait(tickInput, musterTile, playerId, inFlightLocks.length > 0 ? undefined : targetTile) });
    return false;
  }

  const getTile = (x: number, y: number): DomainTileState | undefined =>
    input.tiles.get(simulationTileKey(x, y));

  // The route, planned from terrain alone and cached briefly (see
  // muster-march-route-plan.ts): real tile-step distances to the target
  // through the same dock/bridge edges the owned-territory walk below takes,
  // and the one straightest path the march follows.
  const bridgeLinksByKey = input.aetherBridgeNeighborKeysForPlayer(playerId);
  const crossingKeysFor = (key: string): readonly string[] | undefined => {
    const dockKeys = input.dockCrossingTargetsByDockTileKey.get(key);
    const bridgeKeys = bridgeLinksByKey.get(key);
    if (!dockKeys) return bridgeKeys;
    return bridgeKeys ? [...dockKeys, ...bridgeKeys] : dockKeys;
  };
  const { distanceToTarget, flagReachedByFlood, path, pathBand, walkBand } = planMarchRoute({
    tiles: input.tiles,
    playerId,
    flag: musterTile,
    target: { x: targetX, y: targetY },
    nowMs: input.nowMs,
    crossingKeysFor,
    crossingSignature: `${[...bridgeLinksByKey.keys()].sort().join(";")}|${input.dockCrossingTargetsByDockTileKey.size}`
  });

  // A march must never move away from its target: any candidate at least as
  // far from the target as the flag itself already is gets rejected below,
  // rather than letting the route ranking pick a candidate that's actually a
  // step backward.
  const distFlagToTarget = distanceToTarget(musterTile.x, musterTile.y);
  // The route corridor (see MARCH_ROUTE_CORRIDOR_SLACK): the walk and every
  // candidate stay within a few steps of the straightest route to the target.
  const corridorLimit = distFlagToTarget + MARCH_ROUTE_CORRIDOR_SLACK;

  // Actual BFS hop distance from the flag to each owned tile visited so far,
  // rather than straight-line Chebyshev distance — dock links let a tile be
  // one hop away while spatially far from the flag, so a flag->candidate
  // estimate has to follow the traversal, not the map coordinates.
  const hopsFromFlag = new Map<string, number>([[originKey, 0]]);

  // See the module doc comment for the ranking this encodes; offPath (the band
  // for a fight or a foothold beside the town, else the path itself) ranks above all of it.
  const scoreCandidate = (fromKey: string, candidate: DomainTileState): MarchRouteScore => {
    const remainingToTarget = distanceToTarget(candidate.x, candidate.y);
    return {
      offPath: !(candidate.ownerId || (siegeTarget && touchesSiegeTarget(candidate, siegeTarget)) ? pathBand : path).has(simulationTileKey(candidate.x, candidate.y)),
      routeLength: hopsFromFlag.get(fromKey)! + 1 + remainingToTarget,
      hitsSettled: !!candidate.ownerId && candidate.ownershipState === "SETTLED",
      remainingToTarget,
      lineDeviation: deviationFromMarchLine(musterTile.x, musterTile.y, targetX, targetY, candidate.x, candidate.y, WORLD_WIDTH, WORLD_HEIGHT)
    };
  };

  // BFS through connected owned tiles, collecting every attackable enemy
  // tile found along the way instead of stopping at the first one, plus
  // every neutral (unowned) LAND tile bordering owned territory as an
  // EXPAND candidate.
  const actor = input.players.get(playerId);
  const walkable = musterWalkFilter(musterTile, playerId, actor);
  // An enemy town/structure as the target: take tiles touching it until there
  // are siegeFrontsWanted fronts, then focus on the target itself.
  const siegeTarget = !options.target && isMarchSiegeTarget(targetTile, playerId, actor, input.nowMs) ? targetTile : undefined;
  const siegeVectors = siegeTarget ? countSiegeAttackVectors(siegeTarget, playerId, getTile) : 0;
  const spareMuster = marchSpareManpower(input, playerId, targetTile, musterTile.muster?.commitManpower, availableMuster);
  // A ring tile (touching the siege target) to widen the foothold, and the
  // attack on the target itself, found during the walk below.
  let bestRing: { from: DomainTileState; to: DomainTileState; attack: boolean; score: MarchRouteScore } | undefined;
  let siegeAttack: { from: DomainTileState; required: number; affordable: boolean; locked: boolean } | undefined;
  const visited = new Set<string>([originKey]);
  const queue: DomainTileState[] = [musterTile];
  let head = 0;
  let best: { from: DomainTileState; enemy: DomainTileState; score: MarchRouteScore } | undefined;
  let bestExpand: { from: DomainTileState; neutral: DomainTileState; score: MarchRouteScore } | undefined;
  // The reachable/unlocked enemy tile nearest the target regardless of affordability — see
  // the matching field in maybeAdvanceFire for why this is tracked
  // separately from `best`.
  let unaffordable: DomainTileState | undefined;
  // Any LAND tile we don't own that is closer to the target than the flag,
  // whoever holds it and whether or not it is locked right now. When there is
  // none, the march is stuck because of the terrain, not a passing fight.
  let landStepCloser = false;
  // The soonest fight that is holding up a step toward the target: a closer tile, or the launch tile next to
  // it, already being fought over (by anyone). With nothing else to do, the flag waits for that fight instead
  // of reporting "No target within range" (first-15 round 2: a march accepted at 100% stalled that way, twice).
  let blockedBy: { resolvesAt: number; x: number; y: number } | undefined;
  // A march sent against a House fights only that House (and Insurgents) on the way; another House's land in
  // the way stops it with routeBlockedBy instead of starting a war the player never chose (muster-march-wait.ts).
  const committedOwner = !options.target && targetTile?.ownerId && targetTile.ownerId !== playerId ? targetTile.ownerId : undefined;
  let routeBlockedBy: { x: number; y: number; ownerId: string; dist: number } | undefined;

  while (head < queue.length) {
    const current = queue[head++]!;
    const currentKey = simulationTileKey(current.x, current.y);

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
      if (neighbor.ownerId !== playerId && distanceToTarget(x, y) < distFlagToTarget) {
        landStepCloser = true;
        const lock = input.locksByTile.targetLockAt(currentKey) ?? input.locksByTile.targetLockAt(nKey);
        if (lock && !(neighbor.ownerId && actor && isAlliedOrTruced(actor, neighbor.ownerId)) && (!blockedBy || lock.resolvesAt < blockedBy.resolvesAt)) {
          blockedBy = { resolvesAt: lock.resolvesAt, x: lock.targetX, y: lock.targetY };
        }
      }

      if (walkable(neighbor)) {
        // Bound the walk to the same local radius ADVANCE uses. MARCH had no
        // range limit at all -- not even a filter on the chosen candidate --
        // so every raised MARCH flag re-walked the player's entire connected
        // territory every tick, collecting and ranking every enemy tile *and*
        // (since 2042f17d) every bordering neutral tile along the way. That
        // is the hot loop that saturated prod's single shared CPU under live
        // load; it only bites while players are online with flags raised,
        // which is why it looked load-dependent rather than constant.
        //
        // A muster flag is a local front-line order, so this bounds how far
        // the search walks through owned territory to the same local radius
        // ADVANCE uses, rather than the whole empire, so a march can no
        // longer hijack itself toward something on the far side of the map.
        //
        // Past that radius MARCH keeps walking, but only along the traced path
        // (walkBand, a strip MARCH_WALK_BAND_RADIUS either side) and up to
        // MUSTER_MARCH_MAX_ROUTE_STEPS hops: a march around mountains needs far
        // more than 10, and stalling there is what made a stuck march spread
        // sideways. Inside the route corridor either way, so the walk costs the
        // old disc plus a narrow strip, not the whole flag-to-target diamond.
        const nextHops = hopsFromFlag.get(currentKey)! + 1;
        const inReach = nextHops < ADVANCE_MAX_RANGE_TILES || (nextHops < MUSTER_MARCH_MAX_ROUTE_STEPS && walkBand.has(nKey));
        if (!visited.has(nKey) && inReach && nextHops + distanceToTarget(x, y) <= corridorLimit) {
          visited.add(nKey);
          hopsFromFlag.set(nKey, nextHops);
          queue.push(neighbor);
        }
      } else if (current.ownerId !== playerId && (current !== musterTile || !isFrontierAdjacent(current.x, current.y, x, y) || isBlockedByHostTreaty(current.ownerId ?? "", neighbor.ownerId, input.players))) {
        continue; // allied ground is walked; only the flag's own tile launches, to tiles it touches, never at its host's friends
      } else if (
        neighbor.ownerId &&
        !options.expandOnly &&
        (neighbor.ownershipState === "FRONTIER" || neighbor.ownershipState === "SETTLED" || neighbor.ownershipState === "BARBARIAN") &&
        // Never "fight" an ally or truced player -- see the matching filter in
        // muster-advance-fire.ts.
        !(actor && isAlliedOrTruced(actor, neighbor.ownerId)) && !isNewcomerProtected(neighbor, input.nowMs) &&
        siegeTarget &&
        nKey === simulationTileKey(siegeTarget.x, siegeTarget.y)
      ) {
        // The siege target itself: remember the first front that can hit it,
        // preferring one we can afford and that isn't tied up in a fight.
        const required = input.requiredMusterForTarget(neighbor, playerId);
        const locked = !!input.locksByTile.targetLockAt(currentKey) || !!input.locksByTile.targetLockAt(nKey);
        if (!siegeAttack || (siegeAttack.locked && !locked)) siegeAttack = { from: current, required, affordable: availableMuster >= required, locked };
      } else if (
        neighbor.ownerId &&
        !options.expandOnly &&
        (neighbor.ownershipState === "FRONTIER" || neighbor.ownershipState === "SETTLED" || neighbor.ownershipState === "BARBARIAN") &&
        !(actor && isAlliedOrTruced(actor, neighbor.ownerId)) && !isNewcomerProtected(neighbor, input.nowMs) &&
        !input.locksByTile.targetLockAt(currentKey) &&
        !input.locksByTile.targetLockAt(nKey)
      ) {
        if (committedOwner && neighbor.ownerId !== committedOwner && !neighbor.ownerId.startsWith("barbarian")) {
          const dist = distanceToTarget(x, y);
          if (dist < distFlagToTarget && (!routeBlockedBy || dist < routeBlockedBy.dist)) routeBlockedBy = { x, y, ownerId: neighbor.ownerId, dist };
          continue;
        }
        if (availableMuster >= input.requiredMusterForTarget(neighbor, playerId)) {
          const score = scoreCandidate(currentKey, neighbor);
          if (siegeTarget && touchesSiegeTarget(neighbor, siegeTarget) && widensSiegeFoothold(input, playerId, neighbor, siegeVectors, spareMuster)) {
            if (!bestRing || isStraighterRoute(score, bestRing.score)) bestRing = { from: current, to: neighbor, attack: true, score };
          }
          // Never fire on a candidate that's no closer to the target than the
          // flag already is — see distFlagToTarget's comment above — or that
          // leaves the route corridor.
          if (score.remainingToTarget < distFlagToTarget && score.routeLength <= corridorLimit && (!best || isStraighterRoute(score, best.score))) {
            best = { from: current, enemy: neighbor, score };
          }
        } else {
          // The one nearest the target: an army at (209, 77) sent at (209, 78) said it waited "for (208, 76)" (playtest 2027-01-01, pt-predator).
          if (!unaffordable || distanceToTarget(x, y) < distanceToTarget(unaffordable.x, unaffordable.y)) unaffordable = neighbor;
        }
      } else if (
        // Deliberately NOT reach-gated. validateFrontierCommand allows EXPAND
        // onto neutral land outside the actor's reach border -- see the
        // "EXPAND is intentionally NOT reach-gated" comment there -- paid for
        // with out-of-reach frontier decay if reach never catches up. Filtering
        // reach here made MARCH stricter than the rules it dispatches into: a
        // flag on an out-of-reach frontier edge found no candidate anywhere
        // near its target, silently fell through to the globally cheapest
        // candidate back inside the reach disk, and reported fighting on the
        // far side of the empire instead of walking the two tiles it was told
        // to walk. Do not reintroduce the gate without also gating EXPAND in
        // validateFrontierCommand.
        !neighbor.ownerId &&
        !input.locksByTile.targetLockAt(currentKey) &&
        !input.locksByTile.targetLockAt(nKey)
      ) {
        const score = scoreCandidate(currentKey, neighbor);
        if (siegeTarget && touchesSiegeTarget(neighbor, siegeTarget) && widensSiegeFoothold(input, playerId, neighbor, siegeVectors, spareMuster)) {
          if (!bestRing || isStraighterRoute(score, bestRing.score)) bestRing = { from: current, to: neighbor, attack: false, score };
        }
        // Same progress and corridor guards as the attack branch above.
        if (score.remainingToTarget < distFlagToTarget && score.routeLength <= corridorLimit && (!bestExpand || isStraighterRoute(score, bestExpand.score))) {
          bestExpand = { from: current, neutral: neighbor, score };
        }
      }
    }
  }

  // Siege focus (enemy town/structure target): widen the foothold around the
  // target to siegeFrontsWanted tiles, then attack the target and
  // nothing else -- saving up for it rather than wandering off to expand.
  const holdFoothold = siegeVectors >= siegeFrontsWanted(input, playerId) || !bestRing;
  if (siegeTarget && siegeAttack && holdFoothold) {
    if (siegeAttack.affordable && !siegeAttack.locked) {
      best = { from: siegeAttack.from, enemy: siegeTarget, score: scoreCandidate(simulationTileKey(siegeAttack.from.x, siegeAttack.from.y), siegeTarget) };
      bestExpand = undefined;
    } else {
      reportSiegeWait(input, musterTile, originKey, playerId, {
        target: siegeTarget,
        locked: siegeAttack.locked,
        affordable: siegeAttack.affordable,
        required: siegeAttack.required,
        flagCap: musterFlagCapFor(input, playerId, musterTile),
        regimentWait: siegeAttack.affordable ? undefined : regimentWaitForTile(tickInput, musterTile, playerId, siegeTarget),
        inFlightCount: inFlightLocks.length
      });
      return false;
    }
  } else if (siegeTarget && bestRing && siegeVectors < siegeFrontsWanted(input, playerId)) {
    if (bestRing.attack) {
      best = { from: bestRing.from, enemy: bestRing.to, score: bestRing.score };
      bestExpand = undefined;
    } else {
      bestExpand = { from: bestRing.from, neutral: bestRing.to, score: bestRing.score };
      best = undefined;
    }
  }

  // Off the path band only once nothing is in flight: while the flag's own
  // fights on the path are still resolving, wait for them rather than spread.
  // MARCH only: an ADVANCE flag approaching a hostile (options.target) counts
  // its unrelated fights as in flight too, and must keep approaching.
  const holdForPath = !options.target && inFlightLocks.length > 0;
  if (holdForPath && best?.score.offPath) best = undefined;
  if (holdForPath && bestExpand?.score.offPath) bestExpand = undefined;

  if (!best && !bestExpand) {
    // Stop short: the target is a mountain or sea tile, or land the terrain
    // flood never connected to the flag (an isle with no dock or bridge, or a
    // route longer than the flood cap), and no land on our side gets any
    // closer. The player may have aimed into unexplored ground without
    // knowing, so this ends the march quietly at the closest point instead of
    // retrying forever as "no target in range". landStepCloser already counts
    // closer tiles the flag can't afford, so an unaffordable tile behind the
    // flag must not keep the march alive. Wait for the flag's own steps in
    // flight to resolve first: one may still capture closer ground.
    const targetUnreachable = targetTile?.terrain !== "LAND" || !flagReachedByFlood;
    if (!options.target && inFlightLocks.length === 0 && !landStepCloser && targetUnreachable) {
      endMarch(input, musterTile, originKey, playerId, "stopped-short");
      return false;
    }
    reportMarchWait(input, musterTile, originKey, playerId, { blockedBy, routeBlockedBy: routeBlockedBy && { x: routeBlockedBy.x, y: routeBlockedBy.y, ownerId: routeBlockedBy.ownerId }, foundUnaffordable: unaffordable !== undefined, regimentWait: unaffordable && regimentWaitForTile(tickInput, musterTile, playerId, unaffordable), inFlightCount: inFlightLocks.length, ownNextResolvesAt: inFlightLocks.length > 0 ? Math.min(...inFlightLocks.map((lock) => lock.resolvesAt)) : undefined });
    return false;
  }

  // Straightest route wins whether it's fought or walked; an attack wins an
  // exact tie. A sidestep onto empty land beside a blocked path competes with the fights beside it as an equal.
  const step = bestExpand && { ...bestExpand.score, offPath: !pathBand.has(simulationTileKey(bestExpand.neutral.x, bestExpand.neutral.y)) };
  const useAttack = !!best && (!step || !isStraighterRoute(step, best.score));

  const remainingRoadDist = 1 + (useAttack ? best!.score.remainingToTarget : bestExpand!.score.remainingToTarget);
  if (remainingRoadDist > ADVANCE_THROTTLE_DIST) {
    input.advanceCooldowns.set(originKey, input.nowMs + ADVANCE_FAR_COOLDOWN_MS);
  } else {
    input.advanceCooldowns.delete(originKey); // next tick
  }

  const from = useAttack ? best!.from : bestExpand!.from;
  const to = useAttack ? best!.enemy : bestExpand!.neutral;
  // The command fires unconditionally below — mark in-flight now rather than
  // waiting for the lock to show up next tick.
  syncMusterStatus(input, musterTile, originKey, playerId, input.nowMs, {
    inFlight: true,
    inFlightCount: inFlightLocks.length + 1,
    nextActionAt: undefined,
    fightX: to.x,
    fightY: to.y
  });
  const commandId = input.nextTerritoryAutomationCommandId(
    "muster-march",
    playerId,
    simulationTileKey(to.x, to.y),
    input.nowMs
  );
  const march = { target: { x: targetX, y: targetY }, to, commit: musterTile.muster?.commitManpower };
  const commitManpower = useAttack ? aiBattleCommit(tickInput, playerId, to, input.requiredMusterForTarget(to, playerId)) ?? marchAttackCommit(input, playerId, march) : undefined;
  const claimFunds = useAttack ? 0 : fundMarchClaim(input, originKey, playerId, to, spareMuster);
  const result = input.handleFrontierCommand(
    {
      commandId,
      sessionId: `system-runtime:territory-automation:${playerId}`,
      playerId,
      clientSeq: 0,
      issuedAt: input.nowMs,
      type: useAttack ? "ATTACK" : "EXPAND",
      payloadJson: JSON.stringify({
        fromX: from.x,
        fromY: from.y,
        toX: to.x,
        toY: to.y,
        musterSourceX: musterTile.x,
        musterSourceY: musterTile.y,
        // docs/replenishment-update-plan.md D6: carry this flag's chosen
        // commitment into the ATTACK it fires, all of it at the target and a
        // capped share on the way (marchAttackCommit) -- and only where it
        // changes the odds: any other FRONTIER tile auto-captures
        // (resolveAttackCombat's GUARANTEED_CAPTURE path), so commitment
        // there would be wasted. EXPAND has no commitManpower field.
        ...(commitManpower ? { commitManpower } : {})
      })
    },
    useAttack ? "ATTACK" : "EXPAND"
  );
  // A rejected command (no coin/manpower, tile locked...) must not be retried
  // every second now that flags tick at 1s -- back off like a far target.
  if (!result.accepted) {
    input.advanceCooldowns.set(originKey, input.nowMs + ADVANCE_FAR_COOLDOWN_MS);
    returnMarchClaimFunds(input, originKey, playerId, claimFunds);
  } else if (useAttack) chargeMarchStep(input, originKey, playerId, march, availableMuster, commitManpower);
  return result.accepted;
};
