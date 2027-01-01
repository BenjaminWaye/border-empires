// The way out for an isolated AI House. Claims are kept inside its reach by AI
// policy (out-of-reach land can't be garrisoned; the server allows the claim),
// so a House whose reach ends a few tiles short of its neighbour took all its
// land, met nobody and sat on a full pool: production ai-4 House Emberwick,
// 2026-12-26 to 2027-01-01, three unclaimed tiles from House Pellbrook.
//
// When the planner would otherwise wait, no other owner touches the House and
// its pool is at least half full, it claims one tile past its reach toward
// ground it hasn't seen yet. Plan after plan that makes a strip of at most
// REACH_STRIP_MAX_TILES, which ends as soon as it touches another owner; from
// there the ordinary ATTACK/MUSTER planning takes over.
//
// Fair play: a frontier tile sees one tile around it, so who owns the ground
// beyond that is never read. Only its terrain is, as in scoutExpandScore.
//
// Cost: one pass over the frontier (8 lookups a tile), only on such a wait.
import { OUTPOST_REACH_RADIUS, WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";

import { forEachFrontierNeighbor } from "../frontier-topology.js";
import { createAiExpandPricing, pricedExpandCandidate } from "./ai-expand-pricing.js";
import { actionAdmissionKey } from "./ai-rejection-cooldown.js";
import type { AutomationPlannerInput, AutomationPlannerResult, AutomationPlannerTile } from "./automation-command-planner-types.js";
import { createFrontierCommand, sortTiles, tileKeyOf } from "./frontier-scoring.js";
import type { ReachLookup } from "./frontier-command-planner.js";

/** How far past its reach a strip may run: one Relay Beacon's reach, so the House can still beacon into what it holds. */
export const REACH_STRIP_MAX_TILES = OUTPOST_REACH_RADIUS;

/** Share of the manpower cap the pool must hold, so only a House with nothing to spend on does this. */
export const REACH_STRIP_MIN_POOL_RATIO = 0.5;

type StripCandidate<TTile> = { from: TTile; target: TTile; tilesPastReach: number; onward: number };

const touchesAnotherOwner = <TTile extends AutomationPlannerTile>(
  tiles: readonly TTile[],
  input: AutomationPlannerInput<TTile>
): boolean =>
  tiles.some((tile) => {
    let found = false;
    forEachFrontierNeighbor(tile.x, tile.y, (x, y) => {
      const neighbor = found ? undefined : input.tilesByKey.get(tileKeyOf(x, y));
      if (neighbor?.terrain === "LAND" && neighbor.ownerId && neighbor.ownerId !== input.playerId) found = true;
    });
    return found;
  });

/** Tiles from `tile` to the House's nearest reach, or undefined when that is further than a strip may run. */
const tilesPastReach = (tile: { x: number; y: number }, playerId: string, reach: ReachLookup): number | undefined => {
  let nearest: number | undefined;
  for (let dy = -REACH_STRIP_MAX_TILES; dy <= REACH_STRIP_MAX_TILES; dy += 1) {
    for (let dx = -REACH_STRIP_MAX_TILES; dx <= REACH_STRIP_MAX_TILES; dx += 1) {
      const distance = Math.max(Math.abs(dx), Math.abs(dy));
      if (nearest !== undefined && distance >= nearest) continue;
      if (reach.isInReach(playerId, wrapX(tile.x + dx, WORLD_WIDTH), wrapY(tile.y + dy, WORLD_HEIGHT))) nearest = distance;
    }
  }
  return nearest;
};

/** Every tile that could start or extend a strip, best first; undefined when another owner touches the frontier. */
const stripCandidates = <TTile extends AutomationPlannerTile>(
  input: AutomationPlannerInput<TTile>,
  reach: ReachLookup
): StripCandidate<TTile>[] | undefined => {
  const isOwn = (x: number, y: number): boolean => input.tilesByKey.get(tileKeyOf(x, y))?.ownerId === input.playerId;
  // Land beyond `target` that no tile of the House touches yet: the strip leads somewhere.
  const onwardLandCount = (target: TTile): number => {
    let count = 0;
    forEachFrontierNeighbor(target.x, target.y, (x, y) => {
      if (input.tilesByKey.get(tileKeyOf(x, y))?.terrain !== "LAND" || isOwn(x, y)) return;
      let touchesOwn = false;
      forEachFrontierNeighbor(x, y, (nx, ny) => {
        if (!touchesOwn && isOwn(nx, ny)) touchesOwn = true;
      });
      if (!touchesOwn) count += 1;
    });
    return count;
  };

  // One pass over the whole frontier; only the few unclaimed tiles it touches get the dearer checks.
  const originByTargetKey = new Map<string, { from: TTile; target: TTile }>();
  let foreign = false;
  for (const from of input.frontierTiles) {
    forEachFrontierNeighbor(from.x, from.y, (x, y) => {
      const key = tileKeyOf(x, y);
      const target = input.tilesByKey.get(key);
      if (!target || target.terrain !== "LAND" || target.ownerId === input.playerId) return;
      if (target.ownerId) foreign = true;
      else if (!originByTargetKey.has(key)) originByTargetKey.set(key, { from, target });
    });
    if (foreign) return undefined;
  }
  const candidates: StripCandidate<TTile>[] = [];
  for (const { from, target } of originByTargetKey.values()) {
    const past = tilesPastReach(target, input.playerId, reach);
    if (past === undefined) continue;
    const onward = onwardLandCount(target);
    if (onward > 0) candidates.push({ from, target, tilesPastReach: past, onward });
  }
  // Furthest first, so one strip is finished before the next is opened.
  return candidates.sort((a, b) => b.tilesPastReach - a.tilesPastReach || b.onward - a.onward || sortTiles(a.target, b.target));
};

/** Turns a wait into the next claim of a strip past the House's reach, when it is isolated with manpower to spare. */
export const withReachStripClaim = <TTile extends AutomationPlannerTile>(
  input: AutomationPlannerInput<TTile>,
  result: AutomationPlannerResult,
  budget: { canExpand: boolean; spendableManpower: number }
): AutomationPlannerResult => {
  if (result.command || result.diagnostic.utilityWinner !== "WAIT" || input.sessionPrefix !== "ai-runtime") return result;
  const { reachLookup: reach, manpowerCapacity: cap } = input;
  if (!budget.canExpand || !reach || !cap || input.manpower < cap * REACH_STRIP_MIN_POOL_RATIO) return result;
  // Hot frontier and build-candidate tiles hold nearly every border with another owner, garrisons included, so a House at a front stops here.
  if (touchesAnotherOwner(input.hotFrontierTiles ?? [], input) || touchesAnotherOwner(input.buildCandidateTiles ?? [], input)) return result;

  const pricing = createAiExpandPricing(input, input.expandPriceAnchors ?? [], budget.spendableManpower);
  for (const { from, target } of stripCandidates(input, reach) ?? []) {
    if (!pricedExpandCandidate(pricing, from, target)) continue;
    const command = createFrontierCommand({ from, target, score: 0 }, input.playerId, input.clientSeq, input.issuedAt, input.sessionPrefix, "EXPAND");
    if (input.blockedActionKeys?.has(actionAdmissionKey(command))) continue;
    const { noCommandReason: _waitReason, ...diagnostic } = result.diagnostic;
    return { command, diagnostic: { ...diagnostic, utilityWinner: "EXPAND", reachStripClaim: tileKeyOf(target.x, target.y) } };
  }
  return result;
};
