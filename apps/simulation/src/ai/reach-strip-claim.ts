// The way out for an isolated AI House. Claims are kept inside its reach by AI
// policy (out-of-reach land can't be garrisoned; the server allows the claim),
// so a House whose reach ends a few tiles short of its neighbour took all its
// land, met nobody and sat on a full pool: production ai-4 House Emberwick,
// 2026-12-26 to 2027-01-01, three unclaimed tiles from House Pellbrook.
//
// It acts only when the planner settled on waiting (not on a busy build slot or
// a fresh refusal), the land in reach is used up, no other owner is in contact
// and the pool is at least half full. It then claims one tile past reach toward
// ground it hasn't seen. Plan after plan that makes narrow strips: each step
// goes one tile further out without forking, up to REACH_STRIP_MAX_TILES; strips start that far
// apart; and the House holds at most REACH_STRIP_MAX_HELD_TILES past its reach.
// Contact with another owner ends it, and ATTACK/MUSTER planning takes over.
//
// Fair play: a frontier tile sees one tile around it, so who owns the ground
// beyond that is never read. Only its terrain is, as in scoutExpandScore.
//
// Cost: one pass over the frontier (8 neighbours a tile), only on such a wait and
// stopped early by contact, leftover land or the held-tile limit. AI turns end
// after two idle minutes, so a House with no strip left doesn't repeat it for long.
import { OUTPOST_REACH_RADIUS, WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";

import { forEachFrontierNeighbor } from "../frontier-topology.js";
import { createAiExpandPricing, pricedExpandCandidate } from "./ai-expand-pricing.js";
import { actionAdmissionKey } from "./ai-rejection-cooldown.js";
import type { AutomationPlannerInput, AutomationPlannerResult, AutomationPlannerTile } from "./automation-command-planner-types.js";
import { createFrontierCommand, sortTiles, tileKeyOf } from "./frontier-scoring.js";
import type { ReachLookup } from "./frontier-command-planner.js";

/** How far past its reach a strip may run, and how far apart strips start: one Relay Beacon's reach, so the House can still beacon into what it holds. */
export const REACH_STRIP_MAX_TILES = OUTPOST_REACH_RADIUS;

/** Most tiles a House may hold past its reach and still add to a strip: five full strips. */
export const REACH_STRIP_MAX_HELD_TILES = 5 * REACH_STRIP_MAX_TILES;

/** Unclaimed land in reach touching the House that still counts as "used up": plots the planner keeps refusing. */
export const REACH_STRIP_MAX_LEFTOVER_TILES = 5;

/** Share of the manpower cap the pool must hold, so only a House with nothing to spend on does this. */
export const REACH_STRIP_MIN_POOL_RATIO = 0.5;

type Point = { x: number; y: number };
type StripCandidate<TTile> = { from: TTile; target: TTile; tilesPastReach: number; onward: number };

const wrappedGap = (a: number, b: number, size: number): number => Math.min(Math.abs(a - b), size - Math.abs(a - b));
const distanceBetween = (a: Point, b: Point): number => Math.max(wrappedGap(a.x, b.x, WORLD_WIDTH), wrappedGap(a.y, b.y, WORLD_HEIGHT));

/** Tiles from (x, y) to the House's nearest reach, or undefined when that is further than a strip may run. Rings outward, so near tiles are cheap. */
const tilesPastReach = ({ x, y }: Point, playerId: string, reach: ReachLookup): number | undefined => {
  const inReach = (dx: number, dy: number): boolean => reach.isInReach(playerId, wrapX(x + dx, WORLD_WIDTH), wrapY(y + dy, WORLD_HEIGHT));
  for (let ring = 0; ring <= REACH_STRIP_MAX_TILES; ring += 1) {
    for (let i = -ring; i <= ring; i += 1) {
      if (inReach(i, -ring) || inReach(i, ring) || inReach(-ring, i) || inReach(ring, i)) return ring;
    }
  }
  return undefined;
};

/** Every tile that could start or extend a strip, best first; empty when the House is in contact, has land left in reach or holds enough past it. */
const stripCandidates = <TTile extends AutomationPlannerTile>(input: AutomationPlannerInput<TTile>, reach: ReachLookup): StripCandidate<TTile>[] => {
  const { playerId, tilesByKey } = input;
  const isOwn = (x: number, y: number): boolean => tilesByKey.get(tileKeyOf(x, y))?.ownerId === playerId;
  const originsByTargetKey = new Map<string, { target: TTile; origins: TTile[] }>();
  const heldPastReach: TTile[] = [];
  let leftoverInReach = 0;

  const dockReachesAnotherOwner = (tile: TTile): boolean =>
    (input.dockLinksByDockTileKey?.get(tileKeyOf(tile.x, tile.y)) ?? []).some((key) => {
      const ownerId = tilesByKey.get(key)?.ownerId;
      return ownerId !== undefined && ownerId !== playerId;
    });
  const touchesAnotherOwner = (tile: TTile): boolean => {
    let found = dockReachesAnotherOwner(tile);
    forEachFrontierNeighbor(tile.x, tile.y, (x, y) => {
      const neighbor = tilesByKey.get(tileKeyOf(x, y));
      if (neighbor?.terrain === "LAND" && neighbor.ownerId && neighbor.ownerId !== playerId) found = true;
    });
    return found;
  };
  // Hot frontier and build-candidate tiles hold nearly every border with another owner, garrisons included, so a House at a front stops here.
  if ((input.hotFrontierTiles ?? []).some(touchesAnotherOwner) || (input.buildCandidateTiles ?? []).some(touchesAnotherOwner)) return [];

  for (const from of input.frontierTiles) {
    let inContact = dockReachesAnotherOwner(from);
    if (!reach.isInReach(playerId, from.x, from.y)) heldPastReach.push(from);
    forEachFrontierNeighbor(from.x, from.y, (x, y) => {
      const key = tileKeyOf(x, y);
      const target = tilesByKey.get(key);
      if (!target || target.terrain !== "LAND" || target.ownerId === playerId) return;
      if (target.ownerId) {
        inContact = true;
        return;
      }
      const known = originsByTargetKey.get(key);
      if (known) {
        known.origins.push(from);
        return;
      }
      originsByTargetKey.set(key, { target, origins: [from] });
      if (reach.isInReach(playerId, x, y)) leftoverInReach += 1;
    });
    if (inContact || leftoverInReach > REACH_STRIP_MAX_LEFTOVER_TILES || heldPastReach.length >= REACH_STRIP_MAX_HELD_TILES) return [];
  }

  // Land one step further out that no tile of the House touches yet: the strip leads somewhere new.
  const onwardLandCount = (target: TTile, past: number): number => {
    let count = 0;
    forEachFrontierNeighbor(target.x, target.y, (x, y) => {
      if (tilesByKey.get(tileKeyOf(x, y))?.terrain !== "LAND" || isOwn(x, y)) return;
      let touchesOwn = false;
      forEachFrontierNeighbor(x, y, (nx, ny) => {
        if (isOwn(nx, ny)) touchesOwn = true;
      });
      if (!touchesOwn && tilesPastReach({ x, y }, playerId, reach) === (past === REACH_STRIP_MAX_TILES ? undefined : past + 1)) count += 1;
    });
    return count;
  };

  // A strip tile that already leads one step out doesn't fork.
  const leadsOut = (origin: TTile, past: number): boolean => {
    let found = false;
    forEachFrontierNeighbor(origin.x, origin.y, (x, y) => {
      if (!found && isOwn(x, y) && tilesPastReach({ x, y }, playerId, reach) === past) found = true;
    });
    return found;
  };

  const candidates: StripCandidate<TTile>[] = [];
  for (const { target, origins } of originsByTargetKey.values()) {
    const past = tilesPastReach(target, playerId, reach);
    if (!past) continue;
    // Every step goes outward, so a strip can't turn and run along the border.
    const from = origins.find((origin) => tilesPastReach(origin, playerId, reach) === past - 1 && (past === 1 || !leadsOut(origin, past)));
    if (!from) continue;
    if (past === 1 && heldPastReach.some((tile) => distanceBetween(tile, target) < REACH_STRIP_MAX_TILES)) continue;
    const onward = onwardLandCount(target, past);
    if (onward > 0) candidates.push({ from, target, tilesPastReach: past, onward });
  }
  // Furthest first, so one strip is finished before the next is opened.
  return candidates.sort((a, b) => b.tilesPastReach - a.tilesPastReach || b.onward - a.onward || sortTiles(a.target, b.target));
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
  for (const { from, target } of stripCandidates(input, reach)) {
    if (!pricedExpandCandidate(pricing, from, target)) continue;
    const command = createFrontierCommand({ from, target, score: 0 }, input.playerId, input.clientSeq, input.issuedAt, input.sessionPrefix, "EXPAND");
    if (input.blockedActionKeys?.has(actionAdmissionKey(command))) continue;
    // utilityWinner stays WAIT, with its scores and vetoes: the policy did choose to wait, and reachStripClaim says what was done instead.
    const { noCommandReason: _waitReason, ...diagnostic } = result.diagnostic;
    return { command, diagnostic: { ...diagnostic, reachStripClaim: tileKeyOf(target.x, target.y) } };
  }
  return result;
};
