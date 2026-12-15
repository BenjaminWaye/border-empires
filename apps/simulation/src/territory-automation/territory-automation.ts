import { relicRemainingUses, WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";
import type { DomainTileState, DomainPlayer } from "@border-empires/game-domain";
import { hasRevealedResourceForPlayer } from "../tech-domain-bridge/tech-domain-bridge.js";

/**
 * Tech-reveal gate for auto-settle: a resource tile is only eligible once
 * the settling player has researched the tech that reveals that resource
 * category (see hasRevealedResourceForPlayer) -- distinct from, and in
 * addition to, the fog-of-war visibility gate callers layer on separately.
 * Non-resource tiles (town/dock/support) are always tech-revealed.
 */
export const isAutoSettlementResourceTechRevealed = (
  tile: DomainTileState,
  player: Pick<DomainPlayer, "techIds"> | undefined
): boolean => !tile.resource || (Boolean(player) && hasRevealedResourceForPlayer(player!, tile.resource));

/**
 * Chebyshev distance between two points, without world-wrap (used for sweep
 * targeting where radius is small enough that wrap is irrelevant).
 */
export const chebyshevDistanceSimple = (ax: number, ay: number, bx: number, by: number): number =>
  Math.max(Math.abs(ax - bx), Math.abs(ay - by));

/**
 * Chebyshev distance between two points on the toroidal (wrapping) world —
 * each axis takes the shorter of the direct delta and the wrap-around delta.
 * Use this instead of chebyshevDistanceSimple wherever the two points can be
 * far enough apart that the wrap-around path might be shorter (e.g. a
 * march/muster target on the other side of the map); chebyshevDistanceSimple
 * is only correct for small-radius sweeps where wrap is provably irrelevant.
 */
export const chebyshevDistanceToroidal = (ax: number, ay: number, bx: number, by: number): number => {
  const dx = Math.min(Math.abs(ax - bx), WORLD_WIDTH - Math.abs(ax - bx));
  const dy = Math.min(Math.abs(ay - by), WORLD_HEIGHT - Math.abs(ay - by));
  return Math.max(dx, dy);
};

/**
 * Attack candidate tiles: all enemy-player and barbarian tiles within
 * chebyshev distance <= radius from the anchor tile. Returns tiles sorted by
 * distance ascending; tie-break: lower x first, then lower y.
 *
 * Hot-path callers should prefer PlayerCandidateIndex.sortedAttackCandidates()
 * to avoid per-tick sort and intermediate-array allocations.
 */
export const sweepAttackCandidates = (
  outpost: DomainTileState,
  playerId: string,
  radius: number,
  getTile: (x: number, y: number) => DomainTileState | undefined
): DomainTileState[] =>
  coordsInChebyshevRadius(outpost.x, outpost.y, radius)
    .map(({ x, y }) => getTile(x, y))
    .filter(
      (tile): tile is DomainTileState =>
        Boolean(
          tile &&
            tile.terrain === "LAND" &&
            tile.ownerId &&
            tile.ownerId !== playerId &&
            (tile.ownershipState === "FRONTIER" || tile.ownershipState === "SETTLED" || tile.ownershipState === "BARBARIAN")
        )
    )
    .sort((a, b) => {
      const distA = chebyshevDistanceSimple(outpost.x, outpost.y, a.x, a.y);
      const distB = chebyshevDistanceSimple(outpost.x, outpost.y, b.x, b.y);
      return distA - distB || a.x - b.x || a.y - b.y;
    });

export const TOWN_AUTO_FRONTIER_RADIUS = 1;
export const FORT_PATROL_GRACE_MS = 20_000;

export const coordsInChebyshevRadius = (
  centerX: number,
  centerY: number,
  radius: number
): Array<{ x: number; y: number }> => {
  const coords: Array<{ x: number; y: number }> = [];
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      coords.push({
        x: wrapX(centerX + dx, WORLD_WIDTH),
        y: wrapY(centerY + dy, WORLD_HEIGHT)
      });
    }
  }
  return coords;
};


export const isSettledTownAnchor = (tile: DomainTileState, playerId: string): boolean =>
  tile.ownerId === playerId &&
  tile.ownershipState === "SETTLED" &&
  tile.terrain === "LAND" &&
  Boolean(tile.town && tile.town.populationTier !== "SETTLEMENT");

export const isAutoClaimTarget = (tile: DomainTileState | undefined): tile is DomainTileState =>
  Boolean(tile && tile.terrain === "LAND" && !tile.ownerId);

export const isAutoSettlementTarget = (
  tile: DomainTileState | undefined,
  playerId: string
): tile is DomainTileState =>
  Boolean(
    tile &&
      tile.terrain === "LAND" &&
      tile.ownerId === playerId &&
      tile.ownershipState === "FRONTIER"
  );

export const isAutoSettlementEligibleTarget = (
  tile: DomainTileState | undefined,
  playerId: string,
  hasTownSupport: (tile: DomainTileState) => boolean,
  isRevealedToPlayer: (tile: DomainTileState) => boolean,
  // Fixed-border reach gate (packages/shared/src/reach/reach.ts) — same check
  // handleSettleCommand applies to a human-dispatched SETTLE. Auto-settle
  // (both the AI's own driver and the queue the client auto-fills SETTLE
  // commands from) previously skipped this: a tile claimed while in reach
  // stays FRONTIER-owned forever if never settled, and a shrinking/contested
  // border could leave it outside reach by the time auto-settle got to it,
  // silently converting a tile the player couldn't legally SETTLE by hand.
  //
  // Town/dock tiles are exempt from this gate (see below) -- a captured
  // town/dock is deliberately allowed to auto-settle even out of reach,
  // mirroring the existing capture-time bypass in
  // runtime-out-of-reach-auto-settle/runtime-out-of-reach-auto-settle.ts
  // (canAutoSettleCapturedAnchor) that already settles a captured anchor
  // immediately regardless of reach. Reach only gates resource tiles and
  // plain support tiles here -- those have no such bypass and no
  // consolation prize for being claimed too far out.
  isInReach: (tile: DomainTileState) => boolean = () => true,
  // AI Houses only: a live captured relic garrisons like a town, in reach or not. The
  // AI has no Garrison decision of its own, so without this its relics stayed
  // FRONTIER for good and never operated or gave off a wake. Humans garrison
  // relics by hand (61e8e836a: "wonders are rare and strategic"), with the
  // relic card's Garrison now; a relic still auto-garrisons as an ordinary
  // support-ring tile below, for anyone.
  garrisonsRelics = false
): tile is DomainTileState => {
  if (!isAutoSettlementTarget(tile, playerId)) return false;
  if (tile.town || tile.dockId) return true;
  // A relic makes its own reach (owner rule 2026-12-15), so like a dock it needs none to garrison.
  // A depleted relic is not taken for its own sake (it can no longer operate), but falls through like any tile.
  if (garrisonsRelics && tile.naturalWonder && relicRemainingUses(tile.naturalWonder) !== 0) return true;
  if (!isInReach(tile)) return false;
  if (tile.resource) return isRevealedToPlayer(tile);
  return hasTownSupport(tile);
};

export const orderedAutoSettlementTileKeys = (
  playerId: string,
  territoryTileKeys: Iterable<string>,
  deps: {
    getTile: (tileKey: string) => DomainTileState | undefined;
    isBlocked: (tileKey: string) => boolean;
    hasTownSupport: (tile: DomainTileState) => boolean;
    // Only gates resource tiles: a resource must have actually been revealed
    // to the settling player — both currently within their fog-of-war vision
    // coverage (see VisibilityCoverageTracker.isVisible) AND unlocked by the
    // player's researched tech (see hasRevealedResourceForPlayer in
    // tech-domain-bridge.ts) — before auto-settle may claim it. Town/dock/
    // town-support tiles are always considered revealed since a player's own
    // towns/docks are never hidden from them.
    isRevealedToPlayer: (tile: DomainTileState) => boolean;
    // Fixed-border reach check, forwarded to isAutoSettlementEligibleTarget.
    // Optional (defaults to always-true) so existing callers/tests that don't
    // care about reach keep working unchanged.
    isInReach?: (tile: DomainTileState) => boolean;
    // Optional read-through cache for the (resource || town || dockId ||
    // hasTownSupport) eligibility result, keyed by tileKey. hasTownSupport is
    // the dominant per-tile cost (an 8-neighbor scan) and its result rarely
    // changes between calls, so a caller that knows a rejected/accepted tile
    // is still valid can skip recomputing it. isBlocked and isInReach are
    // intentionally NOT cached here — both are cheap (O(1) map/border
    // lookups) and genuinely transient (locks/pending settlements and the
    // reach border both come and go), so they're always checked fresh.
    eligibilityCache?: { get: (tileKey: string) => boolean | undefined; set: (tileKey: string, eligible: boolean) => void } | undefined;
  }
): string[] => {
  const output: string[] = [];
  for (const tileKey of territoryTileKeys) {
    if (deps.isBlocked(tileKey)) continue;
    const tile = deps.getTile(tileKey);
    // Town/dock/relic tiles are exempt from the reach gate (see
    // isAutoSettlementEligibleTarget) -- don't let this cheap early-out skip
    // them before eligibility even gets a look.
    if (tile && !tile.town && !tile.dockId && !tile.naturalWonder && deps.isInReach && !deps.isInReach(tile)) continue;
    let eligible = deps.eligibilityCache?.get(tileKey);
    if (eligible === undefined) {
      eligible = isAutoSettlementEligibleTarget(tile, playerId, deps.hasTownSupport, deps.isRevealedToPlayer, deps.isInReach);
      deps.eligibilityCache?.set(tileKey, eligible);
    }
    if (eligible) output.push(tileKey);
  }
  return output;
};
