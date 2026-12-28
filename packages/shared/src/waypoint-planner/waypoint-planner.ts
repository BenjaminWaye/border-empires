// Portable A* planner for the waypoint/expand queue's "walk toward a
// target, expanding/attacking each tile along the way" routing. Pure data
// in, pure data out (no browser globals, no ClientState dependency) so it
// can run identically from packages/client (live UI planning while
// connected) and apps/simulation (server-side queue drain while
// disconnected) -- both must compute the exact same path for a given
// world state, or a reconnecting client would see a different queue than
// what the server actually executed.
//
// Originally packages/client/src/client-waypoint-planner/client-waypoint-planner.ts;
// relocated here verbatim (algorithm untouched) so apps/simulation *could*
// import it too.
//
// It doesn't, though, and that is a deliberate end state, not an unfinished
// migration -- see docs/waypoint-client-planning-plan.md. The client is the
// only planner: it computes the full route and sends the ordered steps[]
// over the wire (WaypointWireStep, waypoint-planner-types.ts), and
// apps/simulation's runtime-waypoint-drain only ever replays that
// client-supplied plan verbatim while the player is offline -- it never
// re-plans or imports this A* itself. If you're tempted to "finish" the
// migration by wiring this module into apps/simulation, read that doc's
// Decisions table first: server-side replanning was considered and
// rejected.

import {
  COMBAT_LOCK_MS,
  EXPAND_MANPOWER_COST,
  FRONTIER_CLAIM_COST,
  FRONTIER_CLAIM_MS,
  WORLD_HEIGHT,
  WORLD_WIDTH
} from "../config.js";
import { wrapX, wrapY } from "../math/math.js";
import { dockLandingGroundCoords } from "../dock-landing/dock-landing.js";
import { expandManpowerCostForClaim } from "../expand-manpower-cost/expand-manpower-cost.js";
import {
  NEIGHBOR_OFFSETS,
  NO_DIR,
  TURN_PENALTY_MS,
  classifyTile,
  defaultExpandDurationMsAt,
  isFrontierOriginCutOff,
  requiredMusterForTarget,
  type ClassifiedTile,
  type WaypointAction,
  type WaypointBlockReason,
  type WaypointPlan,
  type WaypointPlannerDeps,
  type WaypointPlannerState,
  type WaypointPlannerTile,
  type WaypointStep,
  type WaypointWireStep
} from "./waypoint-planner-types.js";

export {
  isFrontierOriginCutOff,
  requiredMusterForTarget,
  type WaypointAction,
  type WaypointBlockReason,
  type WaypointPlan,
  type WaypointPlannerDeps,
  type WaypointPlannerState,
  type WaypointPlannerTile,
  type WaypointStep,
  type WaypointWireStep
};

// Narrow a full plan's steps down to the wire projection (§1). Bounded by
// WAYPOINT_MAX_WIRE_STEPS at the call site (the enqueue handler), not here --
// this is a pure projection, not a validator.
export const wireStepsForPlan = (steps: readonly WaypointStep[] | undefined): WaypointWireStep[] =>
  (steps ?? []).map((step) => ({ origin: { ...step.origin }, target: { ...step.target }, action: step.action }));

const chebyshevToroid = (ax: number, ay: number, bx: number, by: number): number => {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  return Math.max(Math.min(dx, WORLD_WIDTH - dx), Math.min(dy, WORLD_HEIGHT - dy));
};

const worldIndex = (x: number, y: number): number => y * WORLD_WIDTH + x;
const coordFromIndex = (idx: number): { x: number; y: number } => ({
  x: idx % WORLD_WIDTH,
  y: Math.floor(idx / WORLD_WIDTH)
});

// Min-heap keyed on f-score, with parallel node-index array. Stale
// entries are detected on pop by comparing against the recorded gScore.
class MinHeap {
  private readonly score: number[] = [];
  private readonly node: number[] = [];

  size(): number {
    return this.score.length;
  }

  push(score: number, node: number): void {
    this.score.push(score);
    this.node.push(node);
    let i = this.score.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.score[parent]! <= this.score[i]!) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  pop(): { score: number; node: number } | undefined {
    if (this.score.length === 0) return undefined;
    const score = this.score[0]!;
    const node = this.node[0]!;
    const tailScore = this.score.pop()!;
    const tailNode = this.node.pop()!;
    if (this.score.length === 0) return { score, node };
    this.score[0] = tailScore;
    this.node[0] = tailNode;
    const n = this.score.length;
    let i = 0;
    while (true) {
      const left = 2 * i + 1;
      const right = 2 * i + 2;
      let smallest = i;
      if (left < n && this.score[left]! < this.score[smallest]!) smallest = left;
      if (right < n && this.score[right]! < this.score[smallest]!) smallest = right;
      if (smallest === i) break;
      this.swap(i, smallest);
      i = smallest;
    }
    return { score, node };
  }

  private swap(i: number, j: number): void {
    [this.score[i], this.score[j]] = [this.score[j]!, this.score[i]!];
    [this.node[i], this.node[j]] = [this.node[j]!, this.node[i]!];
  }
}

// Every dock-pair jump: from each end to the far dock's landing ground (the
// dock itself and the beaches beside it, ../dock-landing/dock-landing.ts),
// the same ground the simulation accepts a dock crossing onto.
const dockPairLinks = (
  state: Pick<WaypointPlannerState, "dockPairs" | "tiles">
): Map<number, number[]> => {
  const terrainAt = (x: number, y: number): string | undefined => state.tiles.get(`${x},${y}`)?.terrain;
  const out = new Map<number, number[]>();
  const addJumps = (fromX: number, fromY: number, dockX: number, dockY: number): void => {
    const fromIdx = worldIndex(fromX, fromY);
    const list = out.get(fromIdx) ?? [];
    for (const { x, y } of dockLandingGroundCoords(dockX, dockY, terrainAt)) list.push(worldIndex(x, y));
    out.set(fromIdx, list);
  };
  for (const pair of state.dockPairs) {
    addJumps(pair.ax, pair.ay, pair.bx, pair.by);
    addJumps(pair.bx, pair.by, pair.ax, pair.ay);
  }
  return out;
};

const truceTargetIdsOf = (
  state: Pick<WaypointPlannerState, "me" | "activeTruces">,
  now: number
): Set<string> => {
  const out = new Set<string>();
  const me = state.me;
  if (!me) return out;
  const truces = state.activeTruces ?? [];
  for (const truce of truces) {
    if (truce.endsAt && truce.endsAt < now) continue;
    if (truce.otherPlayerId) out.add(truce.otherPlayerId);
  }
  return out;
};

const alliedPlayerIdsOf = (state: Pick<WaypointPlannerState, "allies">): Set<string> => new Set(state.allies ?? []);

export const planWaypoint = (
  target: { x: number; y: number },
  deps: WaypointPlannerDeps
): WaypointPlan => {
  const { state, keyFor } = deps;
  const attackDurationMs = deps.attackDurationMs ?? COMBAT_LOCK_MS;
  const expandDurationMsAt = deps.expandDurationMsAt ?? defaultExpandDurationMsAt;
  const now = deps.now ?? Date.now();
  const me = state.me;
  const goalX = wrapX(target.x, WORLD_WIDTH);
  const goalY = wrapY(target.y, WORLD_HEIGHT);
  const goalIdx = worldIndex(goalX, goalY);
  const truceTargetIds = truceTargetIdsOf(state, now);

  const blockedPlan = (reason: WaypointBlockReason): WaypointPlan => ({
    target: { x: goalX, y: goalY },
    steps: [],
    totalGold: 0,
    totalManpower: 0,
    totalDurationMs: 0,
    expandCount: 0,
    attackCount: 0,
    reachable: false,
    blockReason: reason
  });

  if (!me) return blockedPlan("NO_OWNED_TERRITORY");

  const goalTile = state.tiles.get(keyFor(goalX, goalY));
  // Unexplored targets skip every check below — never pre-emptively refuse a
  // guess. The A* below (classifyForSearch) optimistically treats ANY
  // undiscovered tile as reachable NEUTRAL, goal included; once real data
  // reveals a barrier, a later re-plan returns TARGET_BARRIER and the caller
  // (topUpFromWaypoint) cancels, keeping whatever ground was captured.
  const goalUnexplored = !goalTile;
  const rememberedTerrainAt = (x: number, y: number): string | undefined => deps.rememberedTerrainAt?.(x, y);
  if (goalUnexplored && (rememberedTerrainAt(goalX, goalY) ?? "LAND") !== "LAND") return blockedPlan("TARGET_BARRIER");
  const alliedPlayerIds = alliedPlayerIdsOf(state);
  // EXPAND is no longer reach-gated server-side (fixed-border reach only
  // gates SETTLE/build now), so a waypoint chain whose target is plain
  // neutral land (an EXPAND-only chain — never an ATTACK) may route through
  // out-of-reach tiles too. An ATTACK target (or an undiscovered target,
  // which is always optimistically NEUTRAL) is unaffected either way, and
  // chains actually targeting an enemy tile keep the existing reach pruning
  // on their intermediate NEUTRAL/EXPAND steps.
  if (!goalUnexplored) {
    if (goalTile.terrain !== "LAND") return blockedPlan("TARGET_BARRIER");
    if (goalTile.ownerId === me) return blockedPlan("TARGET_OWN");
    if (goalTile.ownerId && alliedPlayerIds.has(goalTile.ownerId)) return blockedPlan("TARGET_ALLIED");
    if (goalTile.ownerId && truceTargetIds.has(goalTile.ownerId)) return blockedPlan("TARGET_TRUCED");
  }

  // Any tile absent from state.tiles is undiscovered, not just the
  // destination — reaching a distant target means crossing other
  // undiscovered tiles too, which get the same optimistic treatment (a known
  // tile, e.g. a confirmed mountain/sea/enemy, still classifies for real).
  const unheldGroundBlocks = (x: number, y: number): boolean => {
    const remembered = rememberedTerrainAt(x, y);
    if (remembered !== undefined) return remembered !== "LAND";
    return !(x === goalX && y === goalY) && (deps.unexploredBlockedAt?.(x, y) ?? false);
  };
  const classifyForSearch = (tile: WaypointPlannerTile | undefined, x: number, y: number): ClassifiedTile =>
    !tile
      ? unheldGroundBlocks(x, y)
        ? { kind: "IMPASSABLE" }
        : { kind: "NEUTRAL", durationMs: expandDurationMsAt(x, y) }
      : classifyTile(tile, x, y, me, attackDurationMs, alliedPlayerIds, truceTargetIds, expandDurationMsAt, now);

  const isExpandOnlyChain = classifyForSearch(goalTile, goalX, goalY).kind === "NEUTRAL";

  // Shared by both edge sources below (8-way neighbor steps and dock-pair
  // jumps): classify a tile and apply the two universal traversal gates --
  // IMPASSABLE is never enterable, and an out-of-reach NEUTRAL tile is
  // treated as impassable too (see the reach comment at its 8-way call site
  // below). Returns undefined when the tile can't be entered at all.
  const classifyIfPassable = (
    x: number,
    y: number
  ): Exclude<ClassifiedTile, { kind: "IMPASSABLE" }> | undefined => {
    const classified = classifyForSearch(state.tiles.get(keyFor(x, y)), x, y);
    if (classified.kind === "IMPASSABLE") return undefined;
    if (classified.kind === "NEUTRAL" && deps.isInReach && !deps.isInReach(x, y) && !isExpandOnlyChain) return undefined;
    return classified;
  };

  // Collect sources: all currently-owned land tiles (gScore 0 each).
  // A source remains valid even if fogged — the server may reject the
  // command later, but the planner gives the player the optimistic
  // best-known plan from their territory.
  const sources: number[] = [];
  const preOwned = new Set<number>();
  for (const tile of state.tiles.values()) {
    if (tile.ownerId !== me) continue;
    if (tile.terrain !== "LAND") continue;
    if (isFrontierOriginCutOff(tile, now)) continue;
    const idx = worldIndex(tile.x, tile.y);
    sources.push(idx);
    preOwned.add(idx);
  }
  if (sources.length === 0) return blockedPlan("NO_OWNED_TERRITORY");

  const dockLinks = dockPairLinks(state);
  // Search states are (tile, incoming-direction) pairs, not bare tiles.
  // Direction is an index into NEIGHBOR_OFFSETS, or NO_DIR for source tiles
  // and dock-pair landings. Splitting on direction lets the turn penalty
  // below stay correct: the cheapest way to *reach* a tile depends on which
  // direction you arrived from (a tile entered heading east can continue
  // east for free, but the same tile entered heading north-east cannot),
  // and a scalar per-tile cost cannot capture that.
  const DIR_CODES = NEIGHBOR_OFFSETS.length + 1; // 8 directions + NO_DIR
  const encodeState = (nodeIdx: number, dir: number): number =>
    nodeIdx * DIR_CODES + (dir === NO_DIR ? 0 : dir + 1);
  const nodeOfState = (stateId: number): number => Math.floor(stateId / DIR_CODES);
  const dirOfState = (stateId: number): number => {
    const code = stateId % DIR_CODES;
    return code === 0 ? NO_DIR : code - 1;
  };

  const gScore = new Map<number, number>();
  const cameFrom = new Map<number, number>();
  const viaDock = new Set<number>();
  const heap = new MinHeap();

  const h = (idx: number): number => {
    const { x, y } = coordFromIndex(idx);
    return chebyshevToroid(x, y, goalX, goalY) * FRONTIER_CLAIM_MS;
  };

  for (const src of sources) {
    const startState = encodeState(src, NO_DIR);
    gScore.set(startState, 0);
    heap.push(h(src), startState);
  }

  // Dock-pair jumps, seeded up front rather than relaxed inside the search
  // loop. A jump is only ever legal from an owned dock tile, and every owned
  // land tile is a gScore-0 source above, so every dock jump necessarily
  // starts from g = 0 -- seeding them here is equivalent in reachability and
  // cost. It is NOT equivalent in ordering, and that is the point: a free
  // teleport edge discovered mid-search makes h() (plain Chebyshev-to-goal)
  // inadmissible, so A* would settle on whatever land route reached the goal
  // first -- typically a long walk from the owned tile nearest the goal,
  // straight through undiscovered tiles that classifyForSearch optimistically
  // treats as neutral land. With the landings pre-relaxed, the search graph
  // has no free teleports left, h() is admissible again, and the cheap
  // cross-water plan wins on cost the way a player clicking a connected dock
  // expects.
  for (const src of sources) {
    const links = dockLinks.get(src);
    if (!links) continue;
    for (const destIdx of links) {
      const { x: dxw, y: dyw } = coordFromIndex(destIdx);
      const classified = classifyIfPassable(dxw, dyw);
      if (!classified) continue;
      const tentative = classified.kind === "OWN" ? 0 : classified.durationMs;
      const destState = encodeState(destIdx, NO_DIR);
      const existing = gScore.get(destState) ?? Number.POSITIVE_INFINITY;
      if (tentative >= existing) continue;
      gScore.set(destState, tentative);
      cameFrom.set(destState, encodeState(src, NO_DIR));
      viaDock.add(destState);
      heap.push(tentative + h(destIdx), destState);
    }
  }

  const maxExpanded = deps.maxExpanded ?? 200_000;
  let expanded = 0;
  let goalState: number | undefined;

  while (heap.size() > 0 && expanded < maxExpanded) {
    const popped = heap.pop()!;
    const currentState = popped.node;
    const current = nodeOfState(currentState);
    const currentG = gScore.get(currentState) ?? Number.POSITIVE_INFINITY;
    if (popped.score > currentG + h(current)) continue;
    if (current === goalIdx) {
      goalState = currentState;
      break;
    }
    expanded += 1;
    const { x: cx, y: cy } = coordFromIndex(current);

    // 8-way neighbors.
    const parentDir = dirOfState(currentState);
    for (let dirIdx = 0; dirIdx < NEIGHBOR_OFFSETS.length; dirIdx += 1) {
      const [dx, dy] = NEIGHBOR_OFFSETS[dirIdx]!;
      const nx = wrapX(cx + dx, WORLD_WIDTH);
      const ny = wrapY(cy + dy, WORLD_HEIGHT);
      const neighborIdx = worldIndex(nx, ny);
      // A NEUTRAL tile becomes an EXPAND step, which requires the target to
      // fall inside the fixed-border reach server-side -- ENEMY (ATTACK)
      // and OWN steps are never gated by this. Treating an out-of-reach
      // NEUTRAL tile as impassable makes the search route around it (or
      // fail outright if reach is what's actually blocking every path),
      // instead of producing a plan whose EXPAND steps the server would
      // reject once the chain got there.
      const classified = classifyIfPassable(nx, ny);
      if (!classified) continue;
      const baseCost = classified.kind === "OWN" ? 0 : classified.durationMs;
      const turnPenalty = parentDir === NO_DIR || parentDir === dirIdx ? 0 : TURN_PENALTY_MS;
      const tentative = currentG + baseCost + turnPenalty;
      const neighborState = encodeState(neighborIdx, dirIdx);
      const existing = gScore.get(neighborState) ?? Number.POSITIVE_INFINITY;
      if (tentative >= existing) continue;
      gScore.set(neighborState, tentative);
      cameFrom.set(neighborState, currentState);
      // Clear any dock flag a prior iteration recorded for this state,
      // since the cheaper path we just found is an 8-way step.
      viaDock.delete(neighborState);
      heap.push(tentative + h(neighborIdx), neighborState);
    }
  }

  if (goalState === undefined) return expanded >= maxExpanded ? { ...blockedPlan("NO_PATH"), searchCapped: true } : blockedPlan("NO_PATH");

  // Reconstruct path from goal back to the source it entered through.
  // Track both the tile indices (for steps) and the states that produced
  // them (so the dock flag, which is per-state, lines up with each tile).
  const pathIndices: number[] = [];
  const pathStates: number[] = [];
  let cursor: number | undefined = goalState;
  while (cursor !== undefined) {
    pathIndices.push(nodeOfState(cursor));
    pathStates.push(cursor);
    if (preOwned.has(nodeOfState(cursor))) break;
    cursor = cameFrom.get(cursor);
  }
  pathStates.reverse();
  pathIndices.reverse();
  if (pathIndices.length < 2) return blockedPlan("NO_PATH");
  // A relic's or AFC's nine tiles are one site: the claim on the first of them takes the centre too, at the centre's
  // price (landmark-super-tile.ts), so the walk ends there instead of quoting a second claim.
  const claimsSite = isExpandOnlyChain && Boolean(goalTile?.naturalWonder || goalTile?.afc);
  const inSite = (idx: number): boolean => { const at = coordFromIndex(idx); return chebyshevToroid(at.x, at.y, goalX, goalY) <= 1; };
  while (claimsSite && pathIndices.length > 2 && inSite(pathIndices[pathIndices.length - 2]!)) pathIndices.pop();

  const steps: WaypointStep[] = [];
  let totalGold = 0;
  let totalManpower = 0;
  let totalDurationMs = 0;
  let expandCount = 0;
  let attackCount = 0;
  let unexploredCount = 0;
  let firstAttackFromExistingFrontier: boolean | undefined;

  for (let i = 1; i < pathIndices.length; i += 1) {
    const prevIdx = pathIndices[i - 1]!;
    const nextIdx = pathIndices[i]!;
    const prev = coordFromIndex(prevIdx);
    const next = coordFromIndex(nextIdx);
    const nextTile = state.tiles.get(keyFor(next.x, next.y));
    const classified = classifyForSearch(nextTile, next.x, next.y);
    if (classified.kind === "OWN" || classified.kind === "IMPASSABLE") {
      // Should not happen — A* never traverses impassable, and own tiles
      // are sources which terminate reconstruction.
      continue;
    }
    const action: WaypointAction = classified.kind === "ENEMY" ? "ATTACK" : "EXPAND";
    const goldCost = FRONTIER_CLAIM_COST;
    const isViaDock = viaDock.has(pathStates[i]!);
    // EXPAND is priced at its own tile by distance from home; a dock hop is
    // priced from where it lands (base), same as the sim.
    const expandCost = isViaDock
      ? EXPAND_MANPOWER_COST
      : claimsSite && inSite(nextIdx)
        ? expandManpowerCostForClaim({ x: goalX, y: goalY }, state.expandPriceAnchors ?? [], state.expandDistanceCostMult ?? 1)
        : expandManpowerCostForClaim(next, state.expandPriceAnchors ?? [], state.expandDistanceCostMult ?? 1, prev);
    const manpowerCost = action === "ATTACK" ? requiredMusterForTarget(nextTile, state.domainIds) : expandCost;
    const manpowerMin = manpowerCost;
    const throughFog = Boolean(nextTile?.fogged);
    const step: WaypointStep = {
      origin: prev,
      target: next,
      action,
      durationMs: classified.durationMs,
      goldCost,
      manpowerCost,
      manpowerMin,
      throughFog,
      viaDock: isViaDock
    };
    steps.push(step);
    if (!nextTile && rememberedTerrainAt(next.x, next.y) === undefined) unexploredCount += 1;
    totalGold += goldCost;
    totalManpower += manpowerCost;
    totalDurationMs += classified.durationMs;
    if (action === "ATTACK") {
      attackCount += 1;
      if (firstAttackFromExistingFrontier === undefined) {
        firstAttackFromExistingFrontier = preOwned.has(prevIdx);
      }
    } else {
      expandCount += 1;
    }
  }

  const plan: WaypointPlan = {
    target: { x: goalX, y: goalY },
    steps,
    totalGold,
    totalManpower,
    totalDurationMs,
    expandCount,
    attackCount,
    ...(unexploredCount > 0 ? { unexploredCount } : {}),
    reachable: true
  };
  if (firstAttackFromExistingFrontier !== undefined) {
    plan.firstAttackFromExistingFrontier = firstAttackFromExistingFrontier;
  }
  return plan;
};
