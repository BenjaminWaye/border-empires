// The way out for an isolated AI House. Claims are kept inside its reach by AI
// policy (out-of-reach land can't be garrisoned; the server allows the claim),
// so a House whose reach ends a few tiles short of its neighbour took all its
// land, met nobody and sat on a full pool: production ai-4 House Emberwick,
// 2026-12-26 to 2027-01-01, three unclaimed tiles from House Pellbrook.
//
// It acts only when the planner settled on waiting (not on a busy build slot or
// a fresh refusal), the land in reach is about used up, no other owner is in
// contact and the pool is at least half full. It then searches the land just
// past its reach for routes to ground it hasn't seen, at most
// REACH_STRIP_MAX_TILES claims past reach, and claims the next tile of the best
// one: deepest first, then furthest from land already explored, so strips spread
// round the border instead of ringing it. The search doesn't depend on what is
// already claimed, so plan after plan finishes the same strip. Contact with
// another owner ends it, and ATTACK/MUSTER planning takes over.
//
// Fair play: a frontier tile sees one tile around it, so who owns the ground
// beyond that is never read. Only its terrain is, as in scoutExpandScore.
//
// Cost: the frontier's neighbours once, plus the unclaimed land up to six tiles
// past it, only on such a wait. AI turns end after two idle minutes, so a House
// with no route left doesn't repeat it for long.
import { OUTPOST_REACH_RADIUS, WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";

import { forEachFrontierNeighbor } from "../frontier-topology.js";
import { createAiExpandPricing, pricedExpandCandidate } from "./ai-expand-pricing.js";
import { actionAdmissionKey } from "./ai-rejection-cooldown.js";
import type { AutomationPlannerInput, AutomationPlannerResult, AutomationPlannerTile } from "./automation-command-planner-types.js";
import { createFrontierCommand, sortTiles, tileKeyOf } from "./frontier-scoring.js";
import type { ReachLookup } from "./frontier-command-planner.js";

/** Most claims a strip makes past reach: one Relay Beacon's reach, so the House can still beacon into what it holds. */
export const REACH_STRIP_MAX_TILES = OUTPOST_REACH_RADIUS;

/** Ground this close to the end of an equally deep strip counts as explored. Bounds the number of strips by the length of the border. */
export const REACH_STRIP_SPACING = REACH_STRIP_MAX_TILES;

/** Share of the frontier's size that unclaimed plots in reach may reach and still count as "used up" (the planner refuses plain ones), and its floor. */
const MAX_LEFTOVER_SHARE = 0.02;
const MIN_LEFTOVER_ALLOWANCE = 5;

/** Share of the manpower cap the pool must hold, so only a House with nothing to spend on does this. */
export const REACH_STRIP_MIN_POOL_RATIO = 0.5;

type Point = { x: number; y: number };
/** One tile of the search: how many tiles past reach its route runs, and the tile before it on that route. */
type Step<TTile> = { tile: TTile; depth: number; previous: Step<TTile> | undefined };

const wrappedGap = (a: number, b: number, size: number): number => Math.min(Math.abs(a - b), size - Math.abs(a - b));
const distanceBetween = (a: Point, b: Point): number => Math.max(wrappedGap(a.x, b.x, WORLD_WIDTH), wrappedGap(a.y, b.y, WORLD_HEIGHT));

/**
 * Breadth-first over land from the House's frontier in reach to one tile beyond the longest strip.
 * Undefined when another owner is in contact or too much land in reach is still unclaimed.
 */
const searchPastReach = <TTile extends AutomationPlannerTile>(input: AutomationPlannerInput<TTile>, reach: ReachLookup): Map<string, Step<TTile>> | undefined => {
  const { playerId, tilesByKey } = input;
  const dockReachesAnotherOwner = (tile: TTile): boolean =>
    (input.dockLinksByDockTileKey?.get(tileKeyOf(tile.x, tile.y)) ?? []).some((key) => {
      const ownerId = tilesByKey.get(key)?.ownerId;
      return ownerId !== undefined && ownerId !== playerId;
    });
  const forEachLandNeighbor = (tile: TTile, visit: (neighbor: TTile, key: string) => void): void =>
    forEachFrontierNeighbor(tile.x, tile.y, (x, y) => {
      const key = tileKeyOf(x, y);
      const neighbor = tilesByKey.get(key);
      if (neighbor?.terrain === "LAND") visit(neighbor, key);
    });
  const inContact = (tile: TTile): boolean => {
    let found = dockReachesAnotherOwner(tile);
    forEachLandNeighbor(tile, ({ ownerId }) => {
      if (ownerId && ownerId !== playerId) found = true;
    });
    return found;
  };
  // Hot frontier and build-candidate tiles hold nearly every border with another owner, garrisons included, so a House at a front stops here.
  if ((input.hotFrontierTiles ?? []).some(inContact) || (input.buildCandidateTiles ?? []).some(inContact)) return undefined;

  // A frontier tile is its neighbours' neighbour, so each answer is asked for up to nine times.
  const reachByKey = new Map<string, boolean>();
  const isInReach = (tile: TTile, key: string): boolean => {
    let known = reachByKey.get(key);
    if (known === undefined) reachByKey.set(key, (known = reach.isInReach(playerId, tile.x, tile.y)));
    return known;
  };

  const steps = new Map<string, Step<TTile>>();
  let level: Step<TTile>[] = [];
  const maxLeftover = Math.max(MIN_LEFTOVER_ALLOWANCE, input.frontierTiles.length * MAX_LEFTOVER_SHARE);
  let leftover = 0;
  for (const tile of input.frontierTiles) {
    const inReach = isInReach(tile, tileKeyOf(tile.x, tile.y));
    const origin: Step<TTile> = { tile, depth: 0, previous: undefined };
    let touched = dockReachesAnotherOwner(tile);
    let onBorder = false;
    forEachLandNeighbor(tile, (neighbor, key) => {
      if (neighbor.ownerId && neighbor.ownerId !== playerId) touched = true;
      if (!inReach || steps.has(key)) return;
      if (!isInReach(neighbor, key)) onBorder = true;
      else if (!neighbor.ownerId) {
        // A plot left in reach: routes may cross it.
        const step: Step<TTile> = { tile: neighbor, depth: 0, previous: origin };
        steps.set(key, step);
        level.push(step);
        leftover += 1;
      }
    });
    if (touched || leftover > maxLeftover) return undefined;
    if (onBorder) level.push(origin);
  }
  for (let depth = 1; depth <= REACH_STRIP_MAX_TILES + 1; depth += 1) {
    const next: Step<TTile>[] = [];
    for (const previous of level) {
      forEachLandNeighbor(previous.tile, (tile, key) => {
        if (steps.has(key) || isInReach(tile, key)) return;
        const step: Step<TTile> = { tile, depth, previous };
        steps.set(key, step);
        next.push(step);
      });
    }
    level = next;
  }
  return steps;
};

/** The next claim of every route to unexplored ground, best route first. */
const nextClaims = <TTile extends AutomationPlannerTile>(input: AutomationPlannerInput<TTile>, reach: ReachLookup): { from: TTile; target: TTile }[] => {
  const steps = searchPastReach(input, reach);
  if (!steps) return [];
  const held = [...steps.values()].filter(({ tile, depth }) => depth > 0 && tile.ownerId === input.playerId);
  const routes: { end: TTile; depth: number; exploredDistance: number; remaining: number; from: TTile; target: TTile }[] = [];
  for (const { tile: end, depth, previous } of steps.values()) {
    // A strip stops one tile short of `end`, which it then sees. One tile out is already in sight.
    if (depth < 2 || !previous) continue;
    let leadsFurther = false;
    forEachFrontierNeighbor(end.x, end.y, (x, y) => {
      if (steps.get(tileKeyOf(x, y))?.depth === depth + 1) leadsFurther = true;
    });
    if (leadsFurther) continue;
    // A strip still under way isn't this deep yet, so it doesn't rule out its own end.
    const exploredDistance = held.reduce((nearest, step) => (step.depth >= depth - 1 ? Math.min(nearest, distanceBetween(step.tile, end)) : nearest), Infinity);
    if (exploredDistance < REACH_STRIP_SPACING) continue;
    let claim: Step<TTile> | undefined;
    let remaining = 0;
    for (let step: Step<TTile> | undefined = previous; step; step = step.previous) {
      if (step.tile.ownerId === input.playerId) continue;
      claim = step;
      remaining += 1;
    }
    if (claim?.previous) routes.push({ end, depth, exploredDistance, remaining, from: claim.previous.tile, target: claim.tile });
  }
  // Fewest claims left comes after the spread: it only keeps a strip under way ahead of an equal one.
  return routes.sort((a, b) =>
    b.depth - a.depth ||
    (a.exploredDistance === b.exploredDistance ? 0 : b.exploredDistance - a.exploredDistance) ||
    a.remaining - b.remaining ||
    sortTiles(a.end, b.end));
};

/** True when the planner has nothing to do, rather than being held up for a moment by a build slot or a refusal. */
const isSettledWait = <TTile extends AutomationPlannerTile>(input: AutomationPlannerInput<TTile>, { command, diagnostic }: AutomationPlannerResult): boolean =>
  !command &&
  diagnostic.utilityWinner === "WAIT" &&
  diagnostic.noCommandReason !== "development_process_limit" &&
  diagnostic.noCommandReason !== "BLOCKED_ACTION_RETRY" &&
  !Object.values(input.decisionCooldowns ?? {}).some(Boolean) &&
  diagnostic.frontierEnemyTargetCount === 0 &&
  !diagnostic.frontierNonHostileTargetCount;

/** Turns a wait into the next claim of a strip past the House's reach, when it is isolated with manpower to spare. */
export const withReachStripClaim = <TTile extends AutomationPlannerTile>(
  input: AutomationPlannerInput<TTile>,
  result: AutomationPlannerResult,
  budget: { canExpand: boolean; spendableManpower: number }
): AutomationPlannerResult => {
  const { reachLookup: reach, manpowerCapacity: cap } = input;
  if (input.sessionPrefix !== "ai-runtime" || !budget.canExpand || !reach || !cap) return result;
  if (input.manpower < cap * REACH_STRIP_MIN_POOL_RATIO || !isSettledWait(input, result)) return result;

  const pricing = createAiExpandPricing(input, input.expandPriceAnchors ?? [], budget.spendableManpower);
  for (const { from, target } of nextClaims(input, reach)) {
    if (!pricedExpandCandidate(pricing, from, target)) continue;
    const command = createFrontierCommand({ from, target, score: 0 }, input.playerId, input.clientSeq, input.issuedAt, input.sessionPrefix, "EXPAND");
    if (input.blockedActionKeys?.has(actionAdmissionKey(command))) continue;
    // utilityWinner stays WAIT, with its scores and vetoes: the policy did choose to wait, and reachStripClaim says what was done instead.
    const { noCommandReason: _waitReason, ...diagnostic } = result.diagnostic;
    return { command, diagnostic: { ...diagnostic, reachStripClaim: tileKeyOf(target.x, target.y) } };
  }
  return result;
};
