// Standing regiments, MVP (docs/standing-regiments-plan.md): a House trains a
// Levy regiment at one of its towns or AFCs, the regiment waits there without going
// stale, and is later sent to one of the House's muster flags. On arrival its
// manpower joins that flag. Staging only, behind REGIMENTS_ENABLED.
import { MUSTER_TRANSIT_MS_PER_TILE, SETTLE_MANPOWER_COST } from "../config.js";
import { COMPASS_DIRECTIONS, type CompassDirection } from "../compass-direction/compass-direction.js";
import { wrappedChebyshevDistance } from "../math/math.js";
import { FORT_TIER_LADDER } from "../structure-costs/structure-costs.js";
import type { FortVariant, PopulationTier } from "../types.js";
import { REGIMENT_GARRISON_SIZE, parseRegimentBattleReport, type RegimentBattleReport } from "./regiment-battle.js";

declare const process: { env: { REGIMENTS_ENABLED?: string } };

/** Server switch, read when the simulation runtime is built; the client learns it from the REGIMENTS push's `enabled`. */
export const regimentsEnabled = (): boolean => process.env["REGIMENTS_ENABLED"] === "true";

/** Manpower to garrison a tile, before any discount: the soldiers it puts there while regiments are on (owner 2026-12-27). */
export const garrisonManpowerCost = (): number => (regimentsEnabled() ? REGIMENT_GARRISON_SIZE : SETTLE_MANPOWER_COST);

export const REGIMENTS_MESSAGE_TYPE = "REGIMENTS";
/** Manpower one regiment takes from the pool and brings to a flag. */
export const REGIMENT_SIZE = 100;
/** Staging-test value (owner 2026-12-23: 1 minute, to try it quickly); the plan doc starts at 45 minutes. */
export const REGIMENT_TRAIN_MS = 60_000;
/** What a regiment overrun with its flag loses of its strength, when no battle had already taken its losses. */
export const REGIMENT_OVERRUN_LOSS_SHARE = 0.5;
/** A beaten regiment left with less than this is gone instead of falling back. */
export const REGIMENT_REMNANT_MIN = 10;
/** How fast a worn regiment heals on a flag inside its House's reach, as a share of the rate at home. A first guess, to tune. */
export const REGIMENT_FLAG_REFILL_SHARE = 0.5;
/**
 * Marching time per tile (Chebyshev distance) from the home town to the flag: the same as a flag's own march
 * (owner 2026-12-23: "make the regiments walk the same speed as when attacking / marching"; it was 60 s).
 */
export const REGIMENT_MARCH_MS_PER_TILE = MUSTER_TRANSIT_MS_PER_TILE;
/** How long a marching army regroups on a tile it won in battle before it goes on (owner 2026-12-31). */
export const REGIMENT_REGROUP_MS = 60_000;
/** An army on the march takes land nobody defends in this share of the usual time (sim regiment-march-pace.ts). */
export const ARMY_OPEN_LAND_PACE = 0.5;
/** Hard bound on one House's regiments, above any capacity a real empire reaches. */
export const REGIMENT_PLAYER_MAX = 40;

/** How many regiments a town of each tier can hold (training ones included). */
export const REGIMENT_CAPACITY_BY_TIER: Readonly<Record<PopulationTier, number>> = {
  SETTLEMENT: 0,
  TOWN: 1,
  CITY: 2,
  GREAT_CITY: 3,
  METROPOLIS: 4
};

/** An AFC holds this many regiments (owner 2026-12-23: enough for two Forts or one Titanium Bastion). */
export const REGIMENT_AFC_CAPACITY = 6;

export type RegimentStatus = "TRAINING" | "STATIONED" | "MARCHING";

export type RegimentState = {
  id: string;
  /** The town or AFC it was raised at and waits in. */
  homeX: number;
  homeY: number;
  size: number;
  status: RegimentStatus;
  /** TRAINING: when it is ready. */
  readyAt?: number;
  /**
   * The flag it is meant for: TRAINING, ordered from it (Train Regiment on a flag); or worn and refilling at home
   * before it goes back (owner 2026-12-28). At full strength it marches there by itself, or waits at home if that
   * flag is gone (owner 2026-12-26).
   */
  forFlagX?: number;
  forFlagY?: number;
  /** MARCHING: the flag it is going to and when it gets there. */
  targetX?: number;
  targetY?: number;
  departedAt?: number;
  arrivesAt?: number;
  /** MARCHING home from a disbanded flag (its target is its home): it stations there, never joins a flag. */
  returning?: true;
  /** STATIONED below full strength: when it last refilled from the pool (regiment-refill.ts). */
  refilledAt?: number;
  /** MARCHING home: the flag it set off from, so the map can draw the road (otherwise a march starts at home). */
  fromX?: number;
  fromY?: number;
  /** Battles won and the number it goes by (regiment-tactics.ts). */
  wins?: number;
  no?: number;
  /** Set when something outside the regiment tick changed it (a flag disbanded); the next tick sends the House a push. */
  pushPending?: true;
};

/** The nearest rival House: which way and about how far, never where (sim regiment-nearest-rival.ts). */
export type NearestRival = {
  playerId: string;
  name?: string;
  direction: CompassDirection;
  /** Over land from the House's border; with `overWater`, from base to base as the crow flies. */
  tiles: number;
  overWater?: true;
  /** The tile of the House's own border it is measured from; absent with `overWater`. */
  from?: { x: number; y: number };
  /** That rival's nearest garrisoned town, measured the same way; absent when none was found. */
  town?: { direction: CompassDirection; tiles: number };
  /** Empty land some of the way there, for an army to march to; absent with `overWater` or when it is already close. */
  toward?: { x: number; y: number };
  /** Set when the way there crosses water at one of the House's own docks: the shore it lands on. */
  crossing?: { x: number; y: number };
};

const parseRivalTown = (raw: unknown): NearestRival["town"] => {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const direction = COMPASS_DIRECTIONS.find((known) => known === r.direction);
  return direction && isFiniteNumber(r.tiles) ? { direction, tiles: r.tiles } : undefined;
};

const parseRivalPoint = (raw: unknown): NearestRival["from"] => {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  return isFiniteNumber(r.x) && isFiniteNumber(r.y) ? { x: r.x, y: r.y } : undefined;
};

const parseNearestRival = (raw: unknown): NearestRival | undefined => {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const direction = COMPASS_DIRECTIONS.find((known) => known === r.direction);
  if (typeof r.playerId !== "string" || !direction || !isFiniteNumber(r.tiles)) return undefined;
  const from = parseRivalPoint(r.from);
  const toward = parseRivalPoint(r.toward);
  const crossing = parseRivalPoint(r.crossing);
  const town = parseRivalTown(r.town);
  return { playerId: r.playerId, ...(typeof r.name === "string" ? { name: r.name } : {}), direction, tiles: r.tiles, ...(r.overWater === true ? { overWater: true as const } : {}), ...(from ? { from } : {}), ...(town ? { town } : {}), ...(toward ? { toward } : {}), ...(crossing ? { crossing } : {}) };
};

export type RegimentsPayload = {
  type: typeof REGIMENTS_MESSAGE_TYPE;
  enabled: boolean;
  serverNow: number;
  regiments: RegimentState[];
  /** The House can't pay its regiments: they defend but don't attack (regiment-coin-upkeep.ts). */
  unpaid?: true;
  /** The House's latest battles between regiments, newest first (regiment-battle.ts). */
  battles?: RegimentBattleReport[];
  nearestRival?: NearestRival;
  /** The pool as it stood, for a restart: regiments are paid from it (event-recovery-player-messages.ts). */
  manpower?: { amount: number; updatedAt?: number };
};

export const regimentCapacityForTier = (tier: PopulationTier | undefined): number => (tier ? REGIMENT_CAPACITY_BY_TIER[tier] : 0);

/** The short way round: the map wraps, and a home just over its seam read as 20 minutes away (playtest 2026-12-29). */
export const regimentMarchMs = (fromX: number, fromY: number, toX: number, toY: number): number =>
  Math.max(1, wrappedChebyshevDistance(fromX, fromY, toX, toY)) * REGIMENT_MARCH_MS_PER_TILE;

export const regimentsAtTown = (regiments: readonly RegimentState[] | undefined, x: number, y: number): RegimentState[] =>
  (regiments ?? []).filter((regiment) => regiment.homeX === x && regiment.homeY === y);

/** When a home's training queue is free: the last training regiment's readyAt, or now. A new order is ready REGIMENT_TRAIN_MS after it. */
export const regimentQueueEnd = (atHome: readonly RegimentState[], now: number): number =>
  atHome.reduce((end, regiment) => (regiment.status === "TRAINING" && (regiment.readyAt ?? 0) > end ? regiment.readyAt ?? end : end), now);

/** A training regiment that hasn't started yet: one ahead of it at the same home is still training. */
export const regimentIsQueued = (regiment: RegimentState, atHome: readonly RegimentState[]): boolean =>
  regiment.status === "TRAINING" && atHome.some((other) => other !== regiment && other.status === "TRAINING" && (other.readyAt ?? 0) < (regiment.readyAt ?? 0));

/** The fields of a tile that decide whether it can base regiments. */
export type RegimentHomeTile = {
  ownerId?: string | null | undefined;
  ownershipState?: string | null | undefined;
  town?: { populationTier?: PopulationTier | undefined } | null | undefined;
  afc?: { ownerId: string; status: string } | null | undefined;
  fort?: { ownerId: string; status: string; variant?: FortVariant | undefined; upgradingFrom?: FortVariant | undefined } | null | undefined;
};

export type RegimentHome = { kind: "town" | "afc" | "fort"; capacity: number; active: boolean };

/**
 * Regiments a fort holds: its manpower cost in whole regiments (owner 2026-12-27), so a Fort holds 3, a Titanium
 * Bastion 4, a Thunder Bastion 9 and a Palisade none.
 */
export const regimentFortCapacity = (variant: FortVariant | undefined): number =>
  Math.floor(FORT_TIER_LADDER[variant ?? "FORT"].manpower / REGIMENT_SIZE);

/** What to call a home in copy: "town", "AFC" or "fort". */
export const regimentHomePlace = (kind: RegimentHome["kind"]): string => (kind === "afc" ? "AFC" : kind);

/** Why a home that isn't active can't train, in a few words. */
export const regimentHomeIdleReason = (kind: RegimentHome["kind"]): string => (kind === "fort" ? "Garrison the fort's land first" : "AFC is inactive");

/** The places a House's fort on this tile adds: the tier standing, so an upgrade keeps the old tier's until it's done. */
export const fortCapacityAt = (tile: RegimentHomeTile, playerId: string): number => {
  const fort = tile.fort;
  if (!fort || fort.ownerId !== playerId) return 0;
  if (fort.status === "under_construction") return fort.upgradingFrom ? regimentFortCapacity(fort.upgradingFrom) : 0;
  return regimentFortCapacity(fort.variant);
};

/**
 * Where a House can base regiments: one of its garrisoned towns (capacity by
 * tier; a Settlement holds 0, a fort on it adds its own), one of its AFCs, or one of its forts
 * (regimentFortCapacity). An inactive AFC still holds
 * its regiments but can't train more, and so does a fort on frontier land: one attack takes it with no battle
 * (playtest 2026-12-27: a flag's training order went to a ruined fort just retaken, and both regiments fell with it).
 * Undefined when the tile is neither, and
 * the regiments based there are lost.
 */
export const regimentHomeAt = (tile: RegimentHomeTile | undefined, playerId: string): RegimentHome | undefined => {
  if (!tile) return undefined;
  if (tile.afc) return tile.afc.ownerId === playerId ? { kind: "afc", capacity: REGIMENT_AFC_CAPACITY, active: tile.afc.status === "active" } : undefined;
  const fortCapacity = fortCapacityAt(tile, playerId);
  // A fort on a town adds its places to the town's.
  if (tile.town && tile.ownerId === playerId && tile.ownershipState === "SETTLED") return { kind: "town", capacity: regimentCapacityForTier(tile.town.populationTier ?? "SETTLEMENT") + fortCapacity, active: true };
  if (fortCapacity > 0 && tile.ownerId === playerId) return { kind: "fort", capacity: fortCapacity, active: tile.ownershipState === "SETTLED" };
  return undefined;
};

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const STATUSES: readonly RegimentStatus[] = ["TRAINING", "STATIONED", "MARCHING"];

const parseRegiment = (raw: unknown): RegimentState | undefined => {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !isFiniteNumber(r.homeX) || !isFiniteNumber(r.homeY) || !isFiniteNumber(r.size)) return undefined;
  if (typeof r.status !== "string" || !STATUSES.includes(r.status as RegimentStatus)) return undefined;
  return {
    id: r.id,
    homeX: r.homeX,
    homeY: r.homeY,
    size: r.size,
    status: r.status as RegimentStatus,
    ...(isFiniteNumber(r.readyAt) ? { readyAt: r.readyAt } : {}),
    ...(isFiniteNumber(r.targetX) ? { targetX: r.targetX } : {}),
    ...(isFiniteNumber(r.targetY) ? { targetY: r.targetY } : {}),
    ...(isFiniteNumber(r.departedAt) ? { departedAt: r.departedAt } : {}),
    ...(isFiniteNumber(r.arrivesAt) ? { arrivesAt: r.arrivesAt } : {}),
    ...(isFiniteNumber(r.forFlagX) && isFiniteNumber(r.forFlagY) ? { forFlagX: r.forFlagX, forFlagY: r.forFlagY } : {}),
    // Dropped before 2026-12-26, so the client couldn't tell a march home from one to a flag.
    ...(r.returning === true ? { returning: true as const } : {}),
    ...(isFiniteNumber(r.wins) ? { wins: r.wins } : {}),
    ...(isFiniteNumber(r.no) ? { no: r.no } : {}),
    ...(isFiniteNumber(r.fromX) && isFiniteNumber(r.fromY) ? { fromX: r.fromX, fromY: r.fromY } : {})
  };
};

/** Parses a REGIMENTS push; undefined for anything malformed. Bad entries are dropped. */
export const parseRegimentsPayload = (msg: Record<string, unknown>): RegimentsPayload | undefined => {
  if (msg.type !== REGIMENTS_MESSAGE_TYPE || typeof msg.enabled !== "boolean" || !isFiniteNumber(msg.serverNow) || !Array.isArray(msg.regiments)) return undefined;
  const regiments = msg.regiments.map(parseRegiment).filter((r): r is RegimentState => r !== undefined);
  const battles = Array.isArray(msg.battles) ? msg.battles.map(parseRegimentBattleReport).filter((b): b is RegimentBattleReport => b !== undefined) : [];
  const nearestRival = parseNearestRival(msg.nearestRival);
  return { type: REGIMENTS_MESSAGE_TYPE, enabled: msg.enabled, serverNow: msg.serverNow, regiments, ...(msg.unpaid === true ? { unpaid: true as const } : {}), ...(battles.length ? { battles } : {}), ...(nearestRival ? { nearestRival } : {}) };
};
