// Defence threat (owner decision 2026-12-14): an AI House is threatened when a
// hostile neighbour can hit harder (more available manpower) or is attacking
// (took a tile from it within the last manpower-refill window). A threatened
// AI may spend its war reserve on defence and fortifies before building economy.
//
// Main-thread side, bounded: the border scan is cached per AI House for two minutes and capped
// at BORDER_OWNER_SCAN_TILE_CAP tiles; the attack tracker is TTL- and
// size-bounded with an eviction counter (state-and-persistence-discipline.md).
import { MANPOWER_REFILL_WINDOW_MS, type FrontierCombatModifiers } from "@border-empires/shared";

import { forEachFrontierNeighbor } from "../frontier-topology.js";

export type HostileNeighbour = {
  playerId: string;
  availableManpower: number;
  /** Tech, weapons-factory and relic terms of an attack by this AI on them (runtime-attack-combat.ts), for the planner's odds check. */
  attackModifiers?: FrontierCombatModifiers;
  /** Met only across a dock link: weighed as a target, not counted as a border threat. */
  overseas?: true;
};
export type DefenceThreat = { threatened: boolean; threatPlayerIds: string[] };

export const HOSTILE_NEIGHBOUR_MAX = 8;

/** Owners that never count as a defence threat: barbarians, whose ids Planetary Defense camps share (camp-rules.ts). */
const isNonPlayerOwner = (ownerId: string): boolean => ownerId.startsWith("barbarian");

/**
 * Hostile players among `borderOwnerIds` and their available manpower (pool +
 * staged muster), strongest first, at most HOSTILE_NEIGHBOUR_MAX. Allies and
 * truce partners (`nonHostileIds`), barbarians and owners `availableManpowerOf`
 * doesn't know (not a player) are skipped.
 */
export const hostileNeighboursFrom = (input: {
  borderOwnerIds: readonly string[];
  nonHostileIds: ReadonlySet<string>;
  availableManpowerOf: (ownerId: string) => number | undefined;
}): HostileNeighbour[] => {
  const neighbours: HostileNeighbour[] = [];
  for (const ownerId of input.borderOwnerIds) {
    if (input.nonHostileIds.has(ownerId) || isNonPlayerOwner(ownerId)) continue;
    const availableManpower = input.availableManpowerOf(ownerId);
    if (availableManpower === undefined) continue;
    neighbours.push({ playerId: ownerId, availableManpower });
  }
  // Strongest first, so the cap never drops the neighbour that makes the threat.
  neighbours.sort((left, right) => right.availableManpower - left.availableManpower || left.playerId.localeCompare(right.playerId));
  return neighbours.slice(0, HOSTILE_NEIGHBOUR_MAX);
};

/** The threat rule: a bordering hostile with more available manpower, or any recent attacker. */
export const defenceThreatFor = (input: {
  ownAvailableManpower: number;
  hostileNeighbours: readonly HostileNeighbour[];
  recentAttackerIds: readonly string[];
  nonHostileIds?: ReadonlySet<string>;
}): DefenceThreat => {
  const threatPlayerIds = new Set<string>();
  for (const neighbour of input.hostileNeighbours) {
    if (!neighbour.overseas && neighbour.availableManpower > input.ownAvailableManpower) threatPlayerIds.add(neighbour.playerId);
  }
  for (const attackerId of input.recentAttackerIds) {
    if (!input.nonHostileIds?.has(attackerId) && !isNonPlayerOwner(attackerId)) threatPlayerIds.add(attackerId);
  }
  const ids = [...threatPlayerIds].sort();
  return { threatened: ids.length > 0, threatPlayerIds: ids };
};

export const RECENT_ATTACK_TRACKER_MAX_DEFENDERS = 512;
export const RECENT_ATTACK_TRACKER_MAX_ATTACKERS_PER_DEFENDER = 16;

/** Who took tiles from whom in the last window. Bounded by TTL and size; evictions are counted. */
export const createRecentAttackTracker = (options: { windowMs?: number; maxDefenders?: number } = {}) => {
  const windowMs = options.windowMs ?? MANPOWER_REFILL_WINDOW_MS;
  const maxDefenders = options.maxDefenders ?? RECENT_ATTACK_TRACKER_MAX_DEFENDERS;
  const byDefender = new Map<string, Map<string, number>>();
  let evictions = 0;
  const prune = (defenderId: string, attackers: Map<string, number>, nowMs: number): void => {
    for (const [attackerId, at] of attackers) {
      if (nowMs - at > windowMs) attackers.delete(attackerId);
    }
    if (attackers.size === 0) byDefender.delete(defenderId);
  };
  return {
    record(defenderId: string, attackerId: string, nowMs: number): void {
      if (defenderId === attackerId) return;
      let attackers = byDefender.get(defenderId);
      if (attackers) {
        // Most recently attacked last, so the cap evicts the quietest defender.
        byDefender.delete(defenderId);
        byDefender.set(defenderId, attackers);
      } else {
        if (byDefender.size >= maxDefenders) {
          for (const [id, entries] of byDefender) prune(id, entries, nowMs);
        }
        if (byDefender.size >= maxDefenders) {
          const oldest = byDefender.keys().next().value;
          if (oldest !== undefined) byDefender.delete(oldest);
          evictions += 1;
        }
        attackers = new Map();
        byDefender.set(defenderId, attackers);
      }
      attackers.delete(attackerId);
      attackers.set(attackerId, nowMs);
      if (attackers.size > RECENT_ATTACK_TRACKER_MAX_ATTACKERS_PER_DEFENDER) {
        const oldest = attackers.keys().next().value;
        if (oldest !== undefined) attackers.delete(oldest);
        evictions += 1;
      }
    },
    attackersOf(defenderId: string, nowMs: number): string[] {
      const attackers = byDefender.get(defenderId);
      if (!attackers) return [];
      prune(defenderId, attackers, nowMs);
      return [...attackers.keys()];
    },
    size: (): number => byDefender.size,
    evictions: (): number => evictions
  };
};

export type RecentAttackTracker = ReturnType<typeof createRecentAttackTracker>;

/**
 * How long a bordering-owner set is reused. Time-only, not keyed on the AI's
 * topology: that changes every few seconds in an active turn, and the scan is
 * O(territory). A new neighbour is seen within this long; an attacker at once
 * (the recent-attack tracker).
 */
export const BORDER_OWNER_CACHE_MAX_AGE_MS = 2 * 60_000;
/** Territory tiles scanned per refresh; a larger empire scans its first this-many tiles. */
export const BORDER_OWNER_SCAN_TILE_CAP = 20_000;

type BorderOwnerEntry = { computedAt: number; ownerIds: string[] };
let borderScanTruncatedTotal = 0;
/** Scans that hit BORDER_OWNER_SCAN_TILE_CAP and left territory unread (gauge source; counter on every cap). */
export const borderOwnerScanTruncatedTotal = (): number => borderScanTruncatedTotal;

/** 0..30 s per player, so AI entries cached by the same export don't all expire on the same tick. */
const refreshJitterMs = (playerId: string): number => {
  let hash = 0;
  for (let index = 0; index < playerId.length; index += 1) hash = (hash * 31 + playerId.charCodeAt(index)) >>> 0;
  return hash % 30_000;
};
// Per-world memo, keyed by the runtime's tiles map so each runtime (and each
// test world) has its own. One entry per AI House planned, so bounded by the
// AI player count.
const borderOwnerCacheByWorld = new WeakMap<object, Map<string, BorderOwnerEntry>>();

/**
 * Every other owner bordering `playerId`'s territory (garrisoned and frontier
 * edges alike). Rescanned once the entry is BORDER_OWNER_CACHE_MAX_AGE_MS old
 * (plus a per-player jitter). Hot-frontier tiles are scanned before the rest
 * of the territory; a scan cut short by the cap is counted.
 */
export const borderOwnerIdsForPlayer = (input: {
  world: object;
  playerId: string;
  nowMs: number;
  /** Scanned first (the hot frontier: the live front), so the cap never drops it. */
  priorityTileKeys?: readonly string[];
  territoryTileKeys: readonly string[];
  ownerAt: (tileKey: string) => string | undefined;
}): string[] => {
  let cache = borderOwnerCacheByWorld.get(input.world);
  if (!cache) {
    cache = new Map();
    borderOwnerCacheByWorld.set(input.world, cache);
  }
  const cached = cache.get(input.playerId);
  if (cached && input.nowMs - cached.computedAt < BORDER_OWNER_CACHE_MAX_AGE_MS + refreshJitterMs(input.playerId)) {
    return cached.ownerIds;
  }
  const ownerIds = new Set<string>();
  let scanned = 0;
  const scan = (tileKeys: readonly string[]): void => {
    for (let index = 0; index < tileKeys.length && scanned < BORDER_OWNER_SCAN_TILE_CAP; index += 1, scanned += 1) {
      const [x, y] = tileKeys[index]!.split(",").map(Number) as [number, number];
      forEachFrontierNeighbor(x, y, (nx, ny) => {
        const ownerId = input.ownerAt(`${nx},${ny}`);
        if (ownerId && ownerId !== input.playerId) ownerIds.add(ownerId);
      });
    }
  };
  scan(input.priorityTileKeys ?? []);
  scan(input.territoryTileKeys);
  if (scanned >= BORDER_OWNER_SCAN_TILE_CAP && (input.priorityTileKeys?.length ?? 0) + input.territoryTileKeys.length > scanned) borderScanTruncatedTotal += 1;
  const entry = { computedAt: input.nowMs, ownerIds: [...ownerIds].sort() };
  cache.set(input.playerId, entry);
  return entry.ownerIds;
};
