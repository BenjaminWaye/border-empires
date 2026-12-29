import { AFC_VANGUARD } from "../afc-specializations/afc-vanguard.js";
// Types and small pure helpers for the waypoint planner (see
// waypoint-planner.ts for the A* algorithm itself) -- split into its own
// file to stay under the repo's per-file line cap.
import { frontierClaimDurationMsAt } from "../frontier-claim-duration/frontier-claim-duration.js";
import { defendingFortVariant, requiredMusterForFort } from "../structure-costs/structure-costs.js";
import type { FortVariant } from "../types.js";
import type { ExpandPriceAnchor } from "../expand-manpower-cost/expand-manpower-cost.js";

export type WaypointAction = "EXPAND" | "ATTACK";

// Deliberately narrow wire projection of WaypointStep -- see
// docs/waypoint-client-planning-plan.md §1. Carries only what a replayer
// needs (origin/target/action) to dispatch a leg, not the costing fields
// (durationMs/goldCost/manpowerCost/...) the client only needs for its own
// UI. Produced by wireStepsForPlan below and consumed server-side by
// apps/simulation's runtime-waypoint-drain.
export type WaypointWireStep = {
  origin: { x: number; y: number };
  target: { x: number; y: number };
  action: WaypointAction;
  /** ATTACK only: the House the player approved attacking here. The offline replay attacks nobody else. */
  ownerId?: string;
};

export type WaypointStep = {
  origin: { x: number; y: number };
  target: { x: number; y: number };
  action: WaypointAction;
  durationMs: number;
  goldCost: number;
  manpowerCost: number;
  manpowerMin: number;
  throughFog: boolean;
  viaDock: boolean;
};

// TARGET_UNEXPLORED is intentionally absent: an unexplored target is never
// pre-emptively blocked (see planWaypoint below) — it's attempted exactly
// like any other coordinate, and can only ever resolve to NO_PATH or, once
// discovered, TARGET_BARRIER/TARGET_OWN/TARGET_ALLIED/TARGET_TRUCED.
export type WaypointBlockReason =
  | "NO_PATH"
  | "TARGET_OWN"
  | "TARGET_BARRIER"
  | "TARGET_ALLIED"
  | "TARGET_TRUCED"
  | "NO_OWNED_TERRITORY";

export type WaypointPlan = {
  target: { x: number; y: number };
  steps: WaypointStep[];
  totalGold: number;
  totalManpower: number;
  totalDurationMs: number;
  expandCount: number;
  attackCount: number;
  // Steps over ground never explored: the route assumes land there, so its price can change once it is seen.
  unexploredCount?: number;
  reachable: boolean;
  blockReason?: WaypointBlockReason;
  // True when the first ATTACK step launches from a tile already
  // owned at plan time. False when the first attack launches from a
  // tile that an earlier EXPAND step claimed (a new front).
  // Undefined when the plan contains no attacks.
  firstAttackFromExistingFrontier?: boolean;
  // True on a NO_PATH plan whose search hit its node budget (deps.maxExpanded) before deciding: a route may exist.
  searchCapped?: boolean;
};

// Structural subset of a tile shared by ClientState's Tile and
// apps/simulation's DomainTileState -- both use these exact field names.
export type WaypointPlannerTile = {
  x: number;
  y: number;
  terrain: string;
  ownerId?: string | undefined;
  ownershipState?: "FRONTIER" | "SETTLED" | "BARBARIAN" | undefined;
  fogged?: boolean | undefined;
  frontierDecayAt?: number | undefined;
  frontierDecayKind?: string | undefined;
  /** A relic or an AFC here: its nine tiles are claimed as one. */
  naturalWonder?: unknown;
  afc?: unknown;
  fort?: { attackCommitmentMult?: number | undefined; status?: string | undefined; variant?: FortVariant | undefined; upgradingFrom?: FortVariant | undefined } | null | undefined;
};

export type WaypointPlannerState = {
  domainIds?: readonly string[];
  me: string | undefined;
  tiles: ReadonlyMap<string, WaypointPlannerTile>;
  dockPairs: ReadonlyArray<{ ax: number; ay: number; bx: number; by: number }>;
  allies: ReadonlyArray<string>;
  activeTruces: ReadonlyArray<{ otherPlayerId?: string | undefined; endsAt?: number | undefined }>;
  // Home anchors (settled towns, AFCs, docks) EXPAND is priced from, per
  // step tile (expand-manpower-cost.ts). Omitted = no anchors = base price.
  expandPriceAnchors?: ReadonlyArray<ExpandPriceAnchor>;
  // Scales EXPAND's distance surcharge (Expansion Doctrine); defaults to 1.
  expandDistanceCostMult?: number;
};

export type WaypointPlannerDeps = {
  state: WaypointPlannerState;
  keyFor: (x: number, y: number) => string;
  // Test override; defaults to wall-clock combat lock.
  attackDurationMs?: number;
  // Test override; defaults to forest-aware FRONTIER_CLAIM_MS lookup.
  expandDurationMsAt?: (x: number, y: number) => number;
  // Test override; defaults to Date.now for truce expiry checks.
  now?: number;
  // Fixed-borders-via-reach gate for EXPAND-type steps specifically (a
  // NEUTRAL tile the search would otherwise walk through). Omitted =
  // reach-blind (every caller must supply this to get a reach-correct
  // plan; there is no safe default since reach is caller/player-specific).
  // ATTACK-type steps (ENEMY tiles) are deliberately never checked against
  // this -- ATTACK is not reach-gated, matching the fixed-borders-via-reach
  // plan and validateFrontierCommand's own EXPAND-only reach requirement.
  isInReach?: (x: number, y: number) => boolean;
  // Terrain of ground the player has explored but the caller holds no tile for (a reload keeps which tiles were seen,
  // not their data); undefined for unexplored ground. Without it that ground counts as unexplored, i.e. as open land.
  rememberedTerrainAt?: (x: number, y: number) => string | undefined;
  // Unexplored ground a route may not be planned over (seeded sea and mountains), as marches already do: the price then
  // holds instead of jumping when the line meets a coast. Never asked about the target itself, so it gives nothing away.
  unexploredBlockedAt?: (x: number, y: number) => boolean;
  // Search node budget; defaults to 200,000. Background scans (the empty Towns screen's next step) pass far less.
  maxExpanded?: number;
};

// Must match ENCIRCLEMENT_DECAY_MS in apps/simulation/src/encirclement.ts.
const ENCIRCLEMENT_DECAY_MS = 60_000;

/** True iff this owned tile is an encircled (cut-off-from-supply) frontier
 *  tile, which the sim rejects as an ATTACK/EXPAND origin (ORIGIN_CUT_OFF). */
export const isFrontierOriginCutOff = (tile: WaypointPlannerTile, nowMs = Date.now()): boolean => {
  if (tile.ownershipState !== "FRONTIER") return false;
  if (typeof tile.frontierDecayAt !== "number") return false;
  if (tile.frontierDecayKind !== "ENCIRCLEMENT") return false;
  const remaining = tile.frontierDecayAt - nowMs;
  return remaining > 0 && remaining <= ENCIRCLEMENT_DECAY_MS;
};

export const NEIGHBOR_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0],           [1, 0],
  [-1, 1],  [0, 1],  [1, 1]
];

// Tiebreaker added to step cost when a step changes direction from its
// parent step. Must be small enough that no sum of turn penalties along
// any feasible path can exceed the smallest real step cost (one expand,
// FRONTIER_CLAIM_MS = 1250ms) — otherwise the planner could prefer a
// longer detour to avoid turns. A path of a few hundred turns still sums
// to well under one extra tile.
export const TURN_PENALTY_MS = 1;
// Sentinel for "no incoming direction" (source tile or dock-pair jump).
// Any first step from such a node is treated as straight (no penalty).
export const NO_DIR = -1;

// Was previously reimplemented locally (forest-only, no hills penalty),
// silently understating the cost of an EXPAND through hills terrain versus
// what the sim actually enforces. Now delegates to the shared formula.
export const defaultExpandDurationMsAt = frontierClaimDurationMsAt;

export type ClassifiedTile =
  | { kind: "OWN" }
  | { kind: "NEUTRAL"; durationMs: number }
  | { kind: "ENEMY"; durationMs: number }
  | { kind: "IMPASSABLE" };

export const classifyTile = (
  tile: WaypointPlannerTile | undefined,
  x: number,
  y: number,
  me: string | undefined,
  attackDurationMs: number,
  alliedPlayerIds: ReadonlySet<string>,
  truceTargetIds: ReadonlySet<string>,
  expandDurationMsAt: (x: number, y: number) => number,
  now: number
): ClassifiedTile => {
  // Unexplored tiles return undefined; we cannot plan through them.
  if (!tile) return { kind: "IMPASSABLE" };
  if (tile.terrain !== "LAND") return { kind: "IMPASSABLE" };
  if (tile.ownerId && me && tile.ownerId === me) {
    // Cut-off frontier tiles cannot serve as action origins or as free
    // corridors — treat them as impassable so the planner routes around them.
    if (isFrontierOriginCutOff(tile, now)) return { kind: "IMPASSABLE" };
    return { kind: "OWN" };
  }
  if (!tile.ownerId) return { kind: "NEUTRAL", durationMs: expandDurationMsAt(x, y) };
  if (alliedPlayerIds.has(tile.ownerId)) return { kind: "IMPASSABLE" };
  if (truceTargetIds.has(tile.ownerId)) return { kind: "IMPASSABLE" };
  return { kind: "ENEMY", durationMs: attackDurationMs };
};

export const requiredMusterForTarget = (tile: WaypointPlannerTile | undefined, domainIds: readonly string[] = []): number => {
  const fort = defendingFortVariant(tile?.fort);
  const sapper = fort && domainIds.includes("afc-vanguard-4") ? AFC_VANGUARD[3].effects.fortAttackManpowerCostMult : 1;
  return Math.max(1, Math.ceil(requiredMusterForFort(fort) * (fort ? tile?.fort?.attackCommitmentMult ?? 1 : 1) * sapper));
};
