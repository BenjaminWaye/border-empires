import { InMemoryResourceTradeOfferStore, type ResourceTradeOfferStore } from "../resource-trade/resource-trade-store.js";
import { InMemoryHouseThreadStore, type HouseThreadStore } from "../house-threads/house-thread-store.js";
import { InMemoryHouseSafetyStore, type HouseSafetyStore } from "../house-safety/house-safety-store.js";
import {
  MAX_TRUCE_BREAKS_PER_PLAYER,
  type SocialActiveTruce,
  type SocialAllianceBreak,
  type SocialAllianceRequest,
  type SocialCompletedAllianceBreak,
  type SocialTruceBreakRecord,
  type SocialTruceRequest
} from "../social-state/social-state.js";
import type { SocialOfferCooldown } from "../social-state/social-offer-cooldowns.js";
import type { AllianceFealty } from "@border-empires/shared";
import {
  DIPLOMACY_HISTORY_PER_PLAYER_CAP,
  DIPLOMACY_HISTORY_TTL_MS,
  type DiplomacyHistoryEntry,
  type StoredDiplomacyHistoryEntry
} from "../social-state/social-diplomacy-history.js";
import {
  diplomacyMemoryPairKey,
  MAX_DIPLOMACY_MEMORY_PAIRS,
  type StoredDiplomacyMemoryPair
} from "../ai-diplomacy-memory/ai-diplomacy-memory-record.js";
import type { DiplomacyMemoryRemoval } from "../ai-diplomacy-memory/ai-diplomacy-memory-writer.js";

export type SocialStoreSnapshot = {
  players: Array<{ id: string; name: string; allies: string[] }>;
  // Same pairs as players[].allies, with `createdAt` -- feeds GET /api/activity's `since` (social-activity-views.ts).
  allianceRecords: Array<{ playerAId: string; playerBId: string; createdAt: number; fealty?: AllianceFealty }>;
  allianceRequests: SocialAllianceRequest[];
  activeAllianceBreaks: SocialAllianceBreak[];
  completedAllianceBreaks: SocialCompletedAllianceBreak[];
  truceRequests: SocialTruceRequest[];
  activeTruces: SocialActiveTruce[];
  truceLockouts: Array<{ playerId: string; lockoutUntil: number }>;
  truceBreaks: Array<{ playerId: string } & SocialTruceBreakRecord>;
  offerCooldowns: SocialOfferCooldown[];
  forcedTruceCooldowns: Array<{ playerId: string; cooldownUntil: number }>;
  diplomacyHistory: StoredDiplomacyHistoryEntry[];
  /** What each AI remembers about each player (ai-diplomacy-memory.ts), least recently touched first; absent from older fixtures. */
  aiDiplomacyMemory?: StoredDiplomacyMemoryPair[];
};

export type GatewaySocialStore = {
  resourceTrades?: ResourceTradeOfferStore;
  /** Per-House message threads (house-thread-store.ts); season-scoped, cleared by clearSeasonData. */
  houseThreads?: HouseThreadStore;
  /** House-thread blocks and reports (house-safety-store.ts); NOT season-scoped, so clearSeasonData leaves them. */
  houseSafety?: HouseSafetyStore;
  loadSnapshot(): SocialStoreSnapshot;
  upsertPlayer(playerId: string, name: string): void;
  commitAcceptedAlliance?(requestId: string, playerAId: string, playerBId: string, createdAt: number, fealty?: AllianceFealty): void;
  commitAcceptedTruce?(requestId: string, truce: SocialActiveTruce): void;
  saveAllianceRequest(request: SocialAllianceRequest): void;
  deleteAllianceRequest(requestId: string): void;
  saveAllianceBreak(notice: SocialAllianceBreak): void;
  removeAllianceBreak(playerAId: string, playerBId: string): void;
  saveCompletedAllianceBreak(notice: SocialCompletedAllianceBreak): void;
  removeCompletedAllianceBreak(playerAId: string, playerBId: string): void;
  saveTruceRequest(request: SocialTruceRequest): void;
  deleteTruceRequest(requestId: string): void;
  addAlliance(playerAId: string, playerBId: string, createdAt: number, fealty?: AllianceFealty): void;
  /** Records an existing alliance's liege (a legacy bond given one once); no-op when the pair isn't allied. */
  setAllianceFealty?(playerAId: string, playerBId: string, fealty: AllianceFealty): void;
  removeAlliance(playerAId: string, playerBId: string): void;
  saveActiveTruce(truce: SocialActiveTruce): void;
  saveForcedTruce(truce: SocialActiveTruce, cooldownUntil: number): void;
  removeActiveTruce(playerAId: string, playerBId: string): void;
  saveTruceLockout(playerId: string, lockoutUntil: number): void;
  saveTruceBreak(playerId: string, record: SocialTruceBreakRecord): void;
  saveOfferCooldown(cooldown: SocialOfferCooldown): void;
  saveDiplomacyHistory(playerId: string, entry: DiplomacyHistoryEntry): void;
  /** Upserts changed AI memory pairs and deletes evicted/pruned ones together (ai-diplomacy-memory-writer.ts). */
  writeAiDiplomacyMemory(upserts: readonly StoredDiplomacyMemoryPair[], removals: readonly DiplomacyMemoryRemoval[]): void;
  pruneExpired(now: number): void;
  clearSeasonData(): void;
};

export const orderedPair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

export const pairKey = (a: string, b: string): string => {
  const [first, second] = orderedPair(a, b);
  return `${first}:${second}`;
};

export class InMemoryGatewaySocialStore implements GatewaySocialStore {
  readonly resourceTrades = new InMemoryResourceTradeOfferStore();
  readonly houseThreads = new InMemoryHouseThreadStore();
  readonly houseSafety = new InMemoryHouseSafetyStore();
  private readonly players = new Map<string, { name: string; updatedAt: number }>();
  private readonly alliances = new Map<string, { aId: string; bId: string; createdAt: number; fealty?: AllianceFealty }>();
  private readonly allianceRequests = new Map<string, SocialAllianceRequest>();
  private readonly activeAllianceBreaks = new Map<string, SocialAllianceBreak>();
  private readonly completedAllianceBreaks = new Map<string, SocialCompletedAllianceBreak>();
  private readonly truceRequests = new Map<string, SocialTruceRequest>();
  private readonly forcedTruceCooldowns = new Map<string, number>();
  private readonly activeTruces = new Map<string, SocialActiveTruce>();
  private readonly truceLockouts = new Map<string, number>();
  private readonly truceBreaks: Array<{ playerId: string } & SocialTruceBreakRecord> = [];
  private readonly offerCooldowns = new Map<string, SocialOfferCooldown>();
  // Bounded like the SQLite table: per player on write, to the 24h window by pruneExpired.
  private diplomacyHistory: StoredDiplomacyHistoryEntry[] = [];
  // Bounded like the SQLite table: faded pairs by pruneExpired, then the pair cap.
  private readonly aiDiplomacyMemory = new Map<string, StoredDiplomacyMemoryPair>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  loadSnapshot(): SocialStoreSnapshot {
    const alliesByPlayer = new Map<string, Set<string>>();
    for (const entry of this.alliances.values()) {
      if (!alliesByPlayer.has(entry.aId)) alliesByPlayer.set(entry.aId, new Set());
      if (!alliesByPlayer.has(entry.bId)) alliesByPlayer.set(entry.bId, new Set());
      alliesByPlayer.get(entry.aId)!.add(entry.bId);
      alliesByPlayer.get(entry.bId)!.add(entry.aId);
    }
    return {
      players: [...this.players.entries()].map(([id, { name }]) => ({
        id,
        name,
        allies: [...(alliesByPlayer.get(id) ?? [])]
      })),
      allianceRecords: [...this.alliances.values()].map(({ aId, bId, createdAt, fealty }) => ({ playerAId: aId, playerBId: bId, createdAt, ...(fealty ? { fealty: { ...fealty } } : {}) })),
      allianceRequests: [...this.allianceRequests.values()].map((r) => ({ ...r })),
      activeAllianceBreaks: [...this.activeAllianceBreaks.values()].map((notice) => ({ ...notice })),
      completedAllianceBreaks: [...this.completedAllianceBreaks.values()].map((notice) => ({ ...notice })),
      truceRequests: [...this.truceRequests.values()].map((r) => ({ ...r })),
      activeTruces: [...this.activeTruces.values()].map((t) => ({ ...t })),
      truceLockouts: [...this.truceLockouts.entries()].map(([playerId, lockoutUntil]) => ({ playerId, lockoutUntil })),
      truceBreaks: this.truceBreaks.map((record) => ({ ...record })),
      offerCooldowns: [...this.offerCooldowns.values()].map((entry) => ({ ...entry })),
      forcedTruceCooldowns: [...this.forcedTruceCooldowns.entries()].map(([playerId, cooldownUntil]) => ({ playerId, cooldownUntil })),
      diplomacyHistory: this.diplomacyHistory.map((entry) => ({ ...entry })),
      aiDiplomacyMemory: [...this.aiDiplomacyMemory.values()].sort((left, right) => left.touchedAt - right.touchedAt).map((pair) => ({ ...pair }))
    };
  }

  upsertPlayer(playerId: string, name: string): void {
    this.players.set(playerId, { name, updatedAt: this.now() });
  }

  saveAllianceRequest(request: SocialAllianceRequest): void {
    this.allianceRequests.set(request.id, { ...request });
  }

  deleteAllianceRequest(requestId: string): void {
    this.allianceRequests.delete(requestId);
  }

  saveAllianceBreak(notice: SocialAllianceBreak): void {
    this.activeAllianceBreaks.set(pairKey(notice.playerAId, notice.playerBId), { ...notice });
  }

  removeAllianceBreak(playerAId: string, playerBId: string): void {
    this.activeAllianceBreaks.delete(pairKey(playerAId, playerBId));
  }

  saveCompletedAllianceBreak(notice: SocialCompletedAllianceBreak): void {
    this.completedAllianceBreaks.set(pairKey(notice.playerAId, notice.playerBId), { ...notice });
  }

  removeCompletedAllianceBreak(playerAId: string, playerBId: string): void {
    this.completedAllianceBreaks.delete(pairKey(playerAId, playerBId));
  }

  saveTruceRequest(request: SocialTruceRequest): void {
    this.truceRequests.set(request.id, { ...request });
  }

  deleteTruceRequest(requestId: string): void {
    this.truceRequests.delete(requestId);
  }

  addAlliance(playerAId: string, playerBId: string, createdAt: number, fealty?: AllianceFealty): void {
    const [aId, bId] = orderedPair(playerAId, playerBId);
    this.alliances.set(pairKey(aId, bId), { aId, bId, createdAt, ...(fealty ? { fealty: { ...fealty } } : {}) });
  }

  setAllianceFealty(playerAId: string, playerBId: string, fealty: AllianceFealty): void {
    const alliance = this.alliances.get(pairKey(playerAId, playerBId));
    if (alliance) alliance.fealty = { ...fealty };
  }

  removeAlliance(playerAId: string, playerBId: string): void {
    this.alliances.delete(pairKey(playerAId, playerBId));
  }

  saveForcedTruce(truce: SocialActiveTruce, cooldownUntil: number): void {
    this.saveActiveTruce(truce);
    this.forcedTruceCooldowns.set(truce.createdByPlayerId, cooldownUntil);
  }

  saveActiveTruce(truce: SocialActiveTruce): void {
    this.activeTruces.set(pairKey(truce.playerAId, truce.playerBId), { ...truce });
  }

  removeActiveTruce(playerAId: string, playerBId: string): void {
    this.activeTruces.delete(pairKey(playerAId, playerBId));
  }

  saveTruceLockout(playerId: string, lockoutUntil: number): void {
    this.truceLockouts.set(playerId, lockoutUntil);
  }

  saveTruceBreak(playerId: string, record: SocialTruceBreakRecord): void {
    this.truceBreaks.push({ playerId, ...record });
    const forPlayer = this.truceBreaks.filter((entry) => entry.playerId === playerId);
    if (forPlayer.length > MAX_TRUCE_BREAKS_PER_PLAYER) {
      const dropCount = forPlayer.length - MAX_TRUCE_BREAKS_PER_PLAYER;
      let dropped = 0;
      for (let i = 0; i < this.truceBreaks.length && dropped < dropCount; ) {
        if (this.truceBreaks[i]!.playerId === playerId) {
          this.truceBreaks.splice(i, 1);
          dropped += 1;
        } else {
          i += 1;
        }
      }
    }
  }

  saveOfferCooldown(cooldown: SocialOfferCooldown): void {
    this.offerCooldowns.set(`${cooldown.kind}:${cooldown.fromPlayerId}:${cooldown.toPlayerId}`, { ...cooldown });
  }

  saveDiplomacyHistory(playerId: string, entry: DiplomacyHistoryEntry): void {
    this.diplomacyHistory.push({ playerId, ...entry });
    const forPlayer = this.diplomacyHistory.filter((stored) => stored.playerId === playerId).sort((left, right) => right.occurredAt - left.occurredAt);
    const dropped = new Set(forPlayer.slice(DIPLOMACY_HISTORY_PER_PLAYER_CAP));
    if (dropped.size > 0) this.diplomacyHistory = this.diplomacyHistory.filter((stored) => !dropped.has(stored));
  }

  writeAiDiplomacyMemory(upserts: readonly StoredDiplomacyMemoryPair[], removals: readonly DiplomacyMemoryRemoval[]): void {
    for (const { aiPlayerId, playerId } of removals) this.aiDiplomacyMemory.delete(diplomacyMemoryPairKey(aiPlayerId, playerId));
    for (const pair of upserts) this.aiDiplomacyMemory.set(diplomacyMemoryPairKey(pair.aiPlayerId, pair.playerId), { ...pair });
  }

  pruneExpired(now: number): void {
    for (const [key, pair] of this.aiDiplomacyMemory) if (pair.expiresAt <= now) this.aiDiplomacyMemory.delete(key);
    if (this.aiDiplomacyMemory.size > MAX_DIPLOMACY_MEMORY_PAIRS) {
      const overCap = [...this.aiDiplomacyMemory].sort(([, left], [, right]) => right.touchedAt - left.touchedAt).slice(MAX_DIPLOMACY_MEMORY_PAIRS);
      for (const [key] of overCap) this.aiDiplomacyMemory.delete(key);
    }
    this.diplomacyHistory = this.diplomacyHistory.filter((entry) => entry.occurredAt >= now - DIPLOMACY_HISTORY_TTL_MS);
    for (const [id, until] of this.forcedTruceCooldowns) if (until <= now) this.forcedTruceCooldowns.delete(id);
    for (const [key, entry] of this.offerCooldowns) {
      if (entry.until <= now) this.offerCooldowns.delete(key);
    }
    for (const [id, request] of this.truceRequests) {
      if (request.expiresAt <= now && !request.settlementPhase) this.truceRequests.delete(id);
    }
    for (const [key, truce] of this.activeTruces) {
      if (truce.endsAt <= now) this.activeTruces.delete(key);
    }
    for (const [key, notice] of this.completedAllianceBreaks) {
      if (notice.notificationExpiresAt <= now) this.completedAllianceBreaks.delete(key);
    }
    for (const [playerId, lockoutUntil] of this.truceLockouts) {
      if (lockoutUntil <= now) this.truceLockouts.delete(playerId);
    }
  }

  clearSeasonData(): void {
    this.resourceTrades.clear();
    this.houseThreads.clear();
    this.forcedTruceCooldowns.clear();
    this.alliances.clear();
    this.allianceRequests.clear();
    this.activeAllianceBreaks.clear();
    this.completedAllianceBreaks.clear();
    this.truceRequests.clear();
    this.activeTruces.clear();
    this.truceLockouts.clear();
    this.truceBreaks.length = 0;
    this.offerCooldowns.clear();
    this.diplomacyHistory = [];
    this.aiDiplomacyMemory.clear();
  }
}

export { SqliteGatewaySocialStore } from "./social-store-sqlite.js";
