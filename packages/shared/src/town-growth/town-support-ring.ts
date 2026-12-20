// Shared, wrap-aware, tier-aware support-ring scan -- the single place that
// actually walks a town's support ring, split out from town-growth.ts (which
// only carries supportRingRadiusForTier/MAX_SUPPORT_RING_RADIUS, the raw
// tier->radius facts).
//
// Consolidation note (2026-09-10): before this file existed, every consumer
// of supportRingRadiusForTier hand-rolled its own `for (dy...) for (dx...)`
// scan instead of calling a shared one -- the doc comment on
// MAX_SUPPORT_RING_RADIUS said "callers should bound their dx/dy loops by
// it," but nothing enforced that beyond prose. Six of the ~12 call sites
// across the simulation, the client, and the gateway got at least one of two
// things wrong: the loop bound (hardcoded 1 instead of the real radius) or
// world-wrap (raw `x + dx` instead of wrapX/wrapY) -- three independent
// copies of the same bug, silently capping a GREAT_CITY/METROPOLIS town's
// second ring to zero effect in gold income, combat-bonus counts, and
// buildable tiles, all at once, more than once. supportRingCandidates is the
// fix: it is the only support-ring scan in the codebase now, so getting the
// radius or the wrap wrong here fixes (or breaks) every caller at once,
// rather than needing six independent fixes for six independent bugs.
import { WORLD_HEIGHT, WORLD_WIDTH } from "../config.js";
import { wrapX, wrapY } from "../math/math.js";
import { chebyshevWithWrap } from "../reach/reach-geometry.js";
import { MAX_SUPPORT_RING_RADIUS, supportRingRadiusForTier } from "./town-growth.js";

const tileKeyOf = (x: number, y: number): string => `${x},${y}`;

export type SupportRingCandidate<T> = { tile: T; dx: number; dy: number };

/**
 * Every tile within `radius` (Chebyshev, wrap-aware) of (x, y), excluding
 * (x, y) itself. Callers with a specific town in hand should pass
 * supportRingRadiusForTier(town.populationTier) as `radius` directly.
 * Callers scanning FROM a support tile OUTWARD (looking for which town it
 * belongs to, where the town's own tier isn't known yet) should pass
 * wideSupportRingScanRadiusFor's result (below) instead of a flat
 * MAX_SUPPORT_RING_RADIUS, then still filter each returned candidate by ITS
 * OWN tier's radius (`Math.max(Math.abs(dx), Math.abs(dy)) <=
 * supportRingRadiusForTier(candidate's tier)`).
 */
export const supportRingCandidates = <T>(
  tiles: ReadonlyMap<string, T>,
  x: number,
  y: number,
  radius: number
): Array<SupportRingCandidate<T>> => {
  const result: Array<SupportRingCandidate<T>> = [];
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      const tile = tiles.get(tileKeyOf(wrapX(x + dx, WORLD_WIDTH), wrapY(y + dy, WORLD_HEIGHT)));
      if (tile) result.push({ tile, dx, dy });
    }
  }
  return result;
};

// Memoized per tiles-snapshot (WeakMap key), same lifetime/cost shape as the
// old playerHasWideSupportRingTown this replaces: a single economy recompute
// calls this many times per player (once per "scan outward from a support
// tile" check), and building the position list is an O(world) tile scan --
// on a 450x450 world, that's the scan this whole file exists to avoid paying
// per candidate, so it stays memoized, not recomputed per call. WeakMap
// keying means the outer map is auto-GC'd the moment a fresh snapshot map
// replaces the old one -- no explicit eviction needed, satisfying the
// bound-every-growable-map rule without a manual cleanup path. Bounded by
// player count either way (not by load/game time), same as the cache it
// replaces.
//
// Unlike the gate it replaces, this one carries a TTL: the tiles map this is
// keyed off (this.state.tiles in the simulation) is a single object mutated
// in place for the runtime's entire uptime, never reassigned, so a
// zero-TTL cache here would compute a player's wide-ring town positions ONCE
// and never again -- a player who upgrades their first Great City AFTER
// their first support-tile check that process's lifetime would have that
// upgrade permanently invisible to this function (silently back to radius 1
// forever) until the next restart. TTL matches
// AUTO_SETTLEMENT_ELIGIBILITY_TTL_MS's own "never gameplay-visible" bound
// (runtime.ts) -- long enough that a full O(world) rescan stays rare on a
// single-CPU host with a 202,500-tile world, short enough that a tier
// upgrade is picked up within a minute rather than never.
const WIDE_SUPPORT_RING_TOWN_POSITIONS_TTL_MS = 60_000;
// One world scan per tiles map serves every player: it records each owner's
// wide-ring towns at once. Scanning the world once PER PLAYER whenever their
// entry expired cost the prod population-growth tick ~0.8s every minute
// (2026-12-14 profile, bug report d96e99f7): the tick runs every 60s, so every
// tick found every player's entry stale.
type WideSupportRingTownPositionsEntry = { byOwner: Map<string, Array<{ x: number; y: number }>>; computedAtMs: number };
const wideSupportRingTownPositionsCache = new WeakMap<object, WideSupportRingTownPositionsEntry>();

/**
 * Cost-scoped replacement for the old playerHasWideSupportRingTown gate
 * (town-growth.ts has the incident history). That gate asked "does this
 * player own a wide-ring town ANYWHERE" and, once true, widened every one of
 * that player's support-tile scans -- including ones nowhere near the actual
 * town. This asks the narrower, correct question instead: "could THIS
 * specific candidate (x, y) actually belong to one of the player's wide-ring
 * towns" -- only true when (x, y) is within MAX_SUPPORT_RING_RADIUS of one of
 * them. Everywhere else (the overwhelming majority of a large empire's
 * frontier/support checks) gets the cheap radius-1 scan, exactly like a
 * player with no wide-ring town at all -- fixing the cost blowup a large,
 * spread-out empire triggered (see town-growth.ts's incident note) without
 * giving up the second ring itself.
 *
 * Only for callers scanning OUTWARD from a support tile whose owning town
 * isn't known yet (supportTileBelongsToTown, assignedTownKeyForSupportTile,
 * live-town-summary.ts's own copy) -- a caller who already has a specific
 * town in hand should keep calling supportRingRadiusForTier(town's own tier)
 * directly (hasSupportedStructure/countSupportedStructures,
 * supportedConverterGoldPerMinuteForTown); that scan was never the cost
 * problem since it's already scoped to just that one town.
 */
export const wideSupportRingScanRadiusFor = <T extends { x: number; y: number }>(
  tiles: ReadonlyMap<string, T>,
  playerId: string,
  x: number,
  y: number,
  /** The owner of `tile` when it is a settled town with a wide support ring, else undefined. */
  wideRingTownOwner: (tile: T) => string | undefined
): number => {
  const now = Date.now();
  let entry = wideSupportRingTownPositionsCache.get(tiles);
  if (!entry || now - entry.computedAtMs >= WIDE_SUPPORT_RING_TOWN_POSITIONS_TTL_MS) {
    const byOwner = new Map<string, Array<{ x: number; y: number }>>();
    for (const tile of tiles.values()) {
      const owner = wideRingTownOwner(tile);
      if (owner === undefined) continue;
      let positions = byOwner.get(owner);
      if (!positions) {
        positions = [];
        byOwner.set(owner, positions);
      }
      positions.push({ x: tile.x, y: tile.y });
    }
    entry = { byOwner, computedAtMs: now };
    wideSupportRingTownPositionsCache.set(tiles, entry);
  }
  for (const town of entry.byOwner.get(playerId) ?? []) {
    if (chebyshevWithWrap(x, y, town.x, town.y) <= MAX_SUPPORT_RING_RADIUS) return MAX_SUPPORT_RING_RADIUS;
  }
  return 1;
};

/**
 * Which of two towns a shared support tile belongs to: the closer one (Chebyshev distance from the tile), then the
 * lower (x, y) as a stable tie-break. Owner call 2026-11-24: with Cities reaching distance 2, picking by map
 * position alone handed a Town's own inner plot (and the building on it) to a farther City.
 * Returns true when `candidate` should replace `current`.
 */
export const isPreferredSupportTown = (
  candidate: { x: number; y: number; distance: number },
  current: { x: number; y: number; distance: number } | undefined
): boolean =>
  !current ||
  candidate.distance < current.distance ||
  (candidate.distance === current.distance && (candidate.x < current.x || (candidate.x === current.x && candidate.y < current.y)));

/**
 * Whether a town gets the Census Hall tier-upgrade discount: an active Census Hall on a support tile in the town's
 * ring that is assigned to this town. The town's own tile never counts (Census Hall is placed "town_support").
 * One rule for the price the sim charges and every quote of it (sim town summary, gateway tile detail, client), so a
 * quote can't show 30 coin where the charge is 40. `isAssignedActiveCensusHall` checks owner, status, type and the
 * support-tile assignment in the caller's tile shape.
 */
export const townHasCensusHallDiscount = <T>(
  tiles: ReadonlyMap<string, T>,
  townX: number,
  townY: number,
  townTier: string | undefined,
  isAssignedActiveCensusHall: (tile: T) => boolean
): boolean => supportRingCandidates(tiles, townX, townY, supportRingRadiusForTier(townTier)).some(({ tile }) => isAssignedActiveCensusHall(tile));
