// Rolling in-memory log of tile-ownership changes, captured from
// runtime-lock-resolution.ts every time a tile flips owner (EXPAND onto
// neutral land, ATTACK capture, or an overreached EXPAND's origin falling
// back to its previous owner). Feeds the /api/activity aggregations
// (computeWars, computeTerritoryMomentum, computeBiggestSwing24h,
// computeFrontlineHotspots) in ../territory-flip-log/territory-flip-log-aggregations.ts.
//
// Bounding (see docs/agents/state-and-persistence-discipline.md): this is a
// pure activity feed, not reconstructable world state, so it does NOT belong
// in checkpoints/snapshots and is rebuilt empty on restart (acceptable --
// the aggregations only ever look at a trailing 24h window anyway, and a
// restart naturally means "no history yet" rather than corrupted history).
//
// Two independent bounds:
//   1. Rolling prune -- entries older than TERRITORY_FLIP_WINDOW_MS are
//      dropped, since nothing downstream reads past that window. It is longer
//      than a day for the personal Chronicle; readers that want a trailing 24h
//      use lastDayEntries (../activity-dashboard/last-day-entries.ts).
//   2. A hard entry-count cap (TERRITORY_FLIP_LOG_MAX_ENTRIES = 50,000) as a
//      safety valve independent of the time prune: at a sustained rate far
//      beyond anything the game produces today (~35 flips/minute for 24h
//      straight) the time-based prune alone would still let the log grow
//      unbounded before the next prune pass catches up. 50,000 entries is
//      roughly a full day of an implausibly hot free-for-all (every player
//      flipping a tile every few seconds, round the clock) while staying
//      trivially cheap in memory (each entry is a handful of primitives
//      plus, on a tile that held something, a short `features` list bounded
//      by what one tile can hold -- well under 1KB even boxed) --
//      comfortably above real traffic, but a concrete ceiling rather than
//      "however big the game gets".
//
// No flip-flop collapsing in v1 (e.g. A->B->A on the same tile within
// minutes is logged as two separate flips) -- deliberately deferred; see
// docs/agents/territory-flip-log-and-activity-api.md.
import { PERSONAL_ACTIVITY_WINDOW_MS, type PersonalActivityTileFeature } from "@border-empires/game-domain";

export const TERRITORY_FLIP_WINDOW_MS = PERSONAL_ACTIVITY_WINDOW_MS;
export const TERRITORY_FLIP_LOG_MAX_ENTRIES = 50_000;

export type TerritoryFlip = {
  tileId: string;
  x: number;
  y: number;
  fromOwner: string | undefined;
  toOwner: string | undefined;
  at: number;
  /**
   * What stood on the tile just before it flipped (tileFeaturesForActivity),
   * so the personal timeline can name a lost Palisade, Dock or wonder.
   * Omitted when there was nothing, and absent on entries persisted before
   * this field existed.
   */
  features?: PersonalActivityTileFeature[];
  /**
   * Whether the tile was SETTLED (garrisoned) just before it flipped, so the
   * daily story can count garrisoned land lost apart from shed frontier.
   * Absent on entries persisted before this field existed.
   */
  wasSettled?: boolean;
};

export type TerritoryFlipLogGauge = {
  entryCount: number;
  oldestAt: number | undefined;
  newestAt: number | undefined;
  capHits: number;
};

export type TerritoryFlipLog = {
  record: (flip: TerritoryFlip) => void;
  prune: (now: number) => void;
  entries: () => readonly TerritoryFlip[];
  gauge: () => TerritoryFlipLogGauge;
  /**
   * Reseeds the log from persisted entries on boot (see
   * activity-log-persistence.ts). Only meaningful on an empty log -- it
   * replaces rather than merges, so a stray second call cannot duplicate
   * history -- and drops anything already outside the window.
   */
  restore: (entries: readonly TerritoryFlip[], now: number) => void;
};

/**
 * Distinct tiles across a set of flips. Summaries count tiles, not flips: a
 * tile that changes hands three times is still one tile taken. Per-tile flip
 * counts (frontline hotspots) and the per-flip timeline keep the raw log.
 */
export const uniqueTileCount = (flips: Iterable<Pick<TerritoryFlip, "tileId">>): number => {
  const tiles = new Set<string>();
  for (const flip of flips) tiles.add(flip.tileId);
  return tiles.size;
};

/** Each tile's most recent flip, so a summary names what stood on it once. */
export const latestFlipPerTile = (flips: readonly TerritoryFlip[]): TerritoryFlip[] => {
  const byTile = new Map<string, TerritoryFlip>();
  for (const flip of flips) {
    const existing = byTile.get(flip.tileId);
    if (!existing || flip.at >= existing.at) byTile.set(flip.tileId, flip);
  }
  return [...byTile.values()];
};

/**
 * A barbarian stepping onto or off neutral land (`undefined <-> barbarianId`).
 * The old barbarian walk (replaced by Planetary Defense camps) only ever
 * logged the step onto a tile -- never the release of the tile it left -- so these entries
 * were half a picture, and at ~47k/day they crowded the 50k entry cap and
 * evicted real player history. No public aggregation wants them (wars,
 * hotspots, momentum and combat all exclude the barbarian), and no personal
 * timeline involves them, so the log drops them on record and restore.
 * Flips between the barbarian and a real player are kept.
 */
export const isBarbarianRoamingFlip = (flip: Pick<TerritoryFlip, "fromOwner" | "toOwner">, barbarianId: string): boolean =>
  (flip.fromOwner === undefined && flip.toOwner === barbarianId) || (flip.fromOwner === barbarianId && flip.toOwner === undefined);

export type TerritoryFlipLogOptions = {
  now?: () => number;
  /** Flips matching this are never stored (checked on record and restore). */
  ignore?: (flip: TerritoryFlip) => boolean;
};

export const createTerritoryFlipLog = (options: TerritoryFlipLogOptions = {}): TerritoryFlipLog => {
  const now = options.now ?? (() => Date.now());
  const ignore = options.ignore ?? (() => false);
  let flips: TerritoryFlip[] = [];
  let capHits = 0;

  const prune = (at: number): void => {
    const cutoff = at - TERRITORY_FLIP_WINDOW_MS;
    if (flips.length > 0 && flips[0]!.at >= cutoff) return;
    flips = flips.filter((flip) => flip.at >= cutoff);
  };

  const record = (flip: TerritoryFlip): void => {
    if (ignore(flip)) return;
    prune(now());
    flips.push(flip);
    if (flips.length > TERRITORY_FLIP_LOG_MAX_ENTRIES) {
      capHits += 1;
      // Drop the oldest entries first -- the array is append-ordered by
      // `at` (record() is only ever called with the current time), so the
      // front of the array is the oldest.
      flips = flips.slice(flips.length - TERRITORY_FLIP_LOG_MAX_ENTRIES);
    }
  };

  const restore = (entries: readonly TerritoryFlip[], at: number): void => {
    const cutoff = at - TERRITORY_FLIP_WINDOW_MS;
    flips = entries
      .filter((flip) => flip.at >= cutoff && !ignore(flip))
      .sort((left, right) => left.at - right.at)
      .slice(-TERRITORY_FLIP_LOG_MAX_ENTRIES);
  };

  return {
    record,
    prune,
    restore,
    entries: () => flips,
    gauge: (): TerritoryFlipLogGauge => ({
      entryCount: flips.length,
      oldestAt: flips[0]?.at,
      newestAt: flips[flips.length - 1]?.at,
      capHits
    })
  };
};
