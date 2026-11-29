import { HOUSE_THREAD_MAX_ENTRIES, type HouseThreadEntry, type HouseThreadOfferKind } from "@border-empires/shared";

// Per-House message threads (house-threads.ts in shared): one thread per pair of Houses, holding messages and the
// offers the two sent each other. Kept for the current Sector Contest only: the social store clears it at a new
// contest, and account erasure deletes every row naming the account (scripts/account-deletion).
//
// Bounded directly (docs/agents/state-and-persistence-discipline.md): HOUSE_THREAD_MAX_ENTRIES per pair, and
// MAX_HOUSE_THREAD_ENTRIES_TOTAL across all pairs (oldest first). Read markers are one per (reader, other House)
// and are pruned once their thread has no entries left. Every eviction is counted in houseThreadDiagnostics.

/** All pairs together: a busy contest of 100 Houses talking to a handful of neighbours each fits well inside it. */
export const MAX_HOUSE_THREAD_ENTRIES_TOTAL = 30_000;

export const houseThreadDiagnostics = { pairEvictions: 0, totalEvictions: 0, readMarkersPruned: 0 };

export type HouseThreadAppend = {
  fromPlayerId: string;
  toPlayerId: string;
  at: number;
  kind: HouseThreadEntry["kind"];
  text?: string | undefined;
  offer?: HouseThreadOfferKind | undefined;
};

export interface HouseThreadStore {
  /** Saves an entry, trims its pair and the store to their caps, and returns it with its id. */
  append(entry: HouseThreadAppend): HouseThreadEntry;
  /** The thread between two Houses, oldest first. */
  list(playerId: string, otherPlayerId: string): HouseThreadEntry[];
  /** Marks everything in the thread read for `playerId`. */
  markRead(playerId: string, otherPlayerId: string): void;
  /** Unread messages (not offers) the other Houses sent `playerId`, keyed by the other House. */
  unreadCounts(playerId: string): Map<string, number>;
  /** Drops read markers whose thread is empty (evicted); returns how many. */
  pruneReadMarkers(): number;
  entryCount(): number;
  clear(): void;
  /** Called after every append, so the gateway can push the entry to both Houses. */
  onAppended?: ((entry: HouseThreadEntry, toPlayerId: string) => void) | undefined;
}

export const orderedHousePair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);
const pairKey = (a: string, b: string): string => orderedHousePair(a, b).join("\u0000");

const entryOf = (append: HouseThreadAppend, id: number): HouseThreadEntry => ({
  id,
  fromPlayerId: append.fromPlayerId,
  at: append.at,
  kind: append.kind,
  ...(append.text ? { text: append.text } : {}),
  ...(append.offer ? { offer: append.offer } : {})
});

export class InMemoryHouseThreadStore implements HouseThreadStore {
  onAppended?: ((entry: HouseThreadEntry, toPlayerId: string) => void) | undefined;
  private nextId = 1;
  private total = 0;
  private readonly threads = new Map<string, HouseThreadEntry[]>();
  private readonly reads = new Map<string, number>();

  constructor(private readonly totalCap = MAX_HOUSE_THREAD_ENTRIES_TOTAL) {}

  append(append: HouseThreadAppend): HouseThreadEntry {
    const entry = entryOf(append, this.nextId++);
    const key = pairKey(append.fromPlayerId, append.toPlayerId);
    const thread = this.threads.get(key) ?? [];
    thread.push(entry);
    this.threads.set(key, thread);
    this.total += 1;
    if (thread.length > HOUSE_THREAD_MAX_ENTRIES) {
      const dropped = thread.splice(0, thread.length - HOUSE_THREAD_MAX_ENTRIES).length;
      this.total -= dropped;
      houseThreadDiagnostics.pairEvictions += dropped;
    }
    while (this.total > this.totalCap) this.evictOldest();
    this.onAppended?.(entry, append.toPlayerId);
    return entry;
  }

  private evictOldest(): void {
    let oldestKey: string | undefined;
    let oldestId = Infinity;
    for (const [key, thread] of this.threads) if (thread[0] && thread[0].id < oldestId) { oldestId = thread[0].id; oldestKey = key; }
    if (oldestKey === undefined) return;
    const thread = this.threads.get(oldestKey)!;
    thread.shift();
    if (thread.length === 0) this.threads.delete(oldestKey);
    this.total -= 1;
    houseThreadDiagnostics.totalEvictions += 1;
  }

  list(playerId: string, otherPlayerId: string): HouseThreadEntry[] {
    return (this.threads.get(pairKey(playerId, otherPlayerId)) ?? []).map((entry) => ({ ...entry }));
  }

  markRead(playerId: string, otherPlayerId: string): void {
    const last = this.threads.get(pairKey(playerId, otherPlayerId))?.at(-1);
    if (last) this.reads.set(`${playerId}\u0000${otherPlayerId}`, last.id);
  }

  unreadCounts(playerId: string): Map<string, number> {
    const counts = new Map<string, number>();
    for (const [key, thread] of this.threads) {
      const [a, b] = key.split("\u0000") as [string, string];
      if (a !== playerId && b !== playerId) continue;
      const other = a === playerId ? b : a;
      const readId = this.reads.get(`${playerId}\u0000${other}`) ?? 0;
      const n = thread.filter((entry) => entry.kind === "message" && entry.fromPlayerId !== playerId && entry.id > readId).length;
      if (n > 0) counts.set(other, n);
    }
    return counts;
  }

  pruneReadMarkers(): number {
    let pruned = 0;
    for (const key of this.reads.keys()) {
      const [reader, other] = key.split("\u0000") as [string, string];
      if (!this.threads.has(pairKey(reader, other))) { this.reads.delete(key); pruned += 1; }
    }
    houseThreadDiagnostics.readMarkersPruned += pruned;
    return pruned;
  }

  entryCount(): number {
    return this.total;
  }

  clear(): void {
    this.threads.clear();
    this.reads.clear();
    this.total = 0;
  }
}
