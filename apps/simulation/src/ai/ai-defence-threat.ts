// Defence threat (owner decision 2026-12-14): an AI House is threatened when a
// hostile neighbour can hit harder (more available manpower) or is attacking
// (took a tile from it within the last manpower-refill window). A threatened
// AI may spend its war reserve on defence and fortifies before building economy.
//
// Main-thread side, bounded: the border scan is cached per AI House for two minutes and capped
// at BORDER_OWNER_SCAN_TILE_CAP tiles; the attack tracker is TTL- and
// size-bounded with an eviction counter (state-and-persistence-discipline.md).
import { MANPOWER_REFILL_WINDOW_MS } from "@border-empires/shared";

import { forEachFrontierNeighbor } from "../frontier-topology.js";

export type HostileNeighbour = { playerId: string; availableManpower: number };
export type DefenceThreat = { threatened: boolean; threatPlayerIds: string[] };

export const HOSTILE_NEIGHBOUR_MAX = 8;

/** Owners that never count as a defence threat: barbarians, whose ids Planetary Defense camps share (camp-rules.ts). */
const isNonPlayerOwner = (ownerId: string): boolean => ownerId.startsWith("barbarian");

/**
 * Hostile players among `borderOwnerIds` and their available manpower (pool +
 * staged muster). Allies and truce partners (`nonHostileIds`), barbarians and
 * owners `availableManpowerOf` doesn't know (not a player) are skipped.
 */
export const hostileNeighboursFrom = (input: {
  borderOwnerIds: readonly string[];
  nonHostileIds: ReadonlySet<string>;
  availableManpowerOf: (ownerId: string) => number | undefined;
}): HostileNeighbour[] => {
  const neighbours: HostileNeighbour[] = [];
  for (const ownerId of input.borderOwnerIds) {
    if (neighbours.length >= HOSTILE_NEIGHBOUR_MAX) break;
    if (input.nonHostileIds.has(ownerId) || isNonPlayerOwner(ownerId)) continue;
    const availableManpower = input.availableManpowerOf(ownerId);
    if (availableManpower === undefined) continue;
    neighbours.push({ playerId: ownerId, availableManpower });
  }
  return neighbours;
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
    if (neighbour.availableManpower > input.ownAvailableManpower) threatPlayerIds.add(neighbour.playerId);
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
      if (!attackers) {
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
// Per-world memo, keyed by the runtime's tiles map so each runtime (and each
// test world) has its own. One entry per AI House planned, so bounded by the
// AI player count.
const borderOwnerCacheByWorld = new WeakMap<object, Map<string, BorderOwnerEntry>>();

/**
 * Every other owner bordering `playerId`'s territory (garrisoned and frontier
 * edges alike). Rescanned once the entry is BORDER_OWNER_CACHE_MAX_AGE_MS old.
 */
export const borderOwnerIdsForPlayer = (input: {
  world: object;
  playerId: string;
  nowMs: number;
  territoryTileKeys: readonly string[];
  ownerAt: (tileKey: string) => string | undefined;
}): string[] => {
  let cache = borderOwnerCacheByWorld.get(input.world);
  if (!cache) {
    cache = new Map();
    borderOwnerCacheByWorld.set(input.world, cache);
  }
  const cached = cache.get(input.playerId);
  if (cached && input.nowMs - cached.computedAt < BORDER_OWNER_CACHE_MAX_AGE_MS) {
    return cached.ownerIds;
  }
  const ownerIds = new Set<string>();
  const limit = Math.min(input.territoryTileKeys.length, BORDER_OWNER_SCAN_TILE_CAP);
  for (let index = 0; index < limit; index += 1) {
    const [x, y] = input.territoryTileKeys[index]!.split(",").map(Number) as [number, number];
    forEachFrontierNeighbor(x, y, (nx, ny) => {
      const ownerId = input.ownerAt(`${nx},${ny}`);
      if (ownerId && ownerId !== input.playerId) ownerIds.add(ownerId);
    });
  }
  const entry = { computedAt: input.nowMs, ownerIds: [...ownerIds].sort() };
  cache.set(input.playerId, entry);
  return entry.ownerIds;
};
