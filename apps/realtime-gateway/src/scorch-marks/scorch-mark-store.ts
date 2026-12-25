import { MAX_SCORCH_MARKS, SCORCH_MARKS_MESSAGE_TYPE, isPermanentScorchMark, isScorchMarkLive, parseScorchMark, type ScorchMark } from "@border-empires/shared";

// Gateway-side memory of scorched ground (packages/shared/src/scorch-marks/),
// so a player who connects after a bombardment still sees the burn for its
// 24 h lifetime. One mark per tile: scorching a tile again refreshes it.
// Bounded twice over: burns expire after SCORCH_MARK_LIFETIME_MS, and at most
// MAX_SCORCH_MARKS are kept (oldest burns evicted first, reported via
// onEvicted). Worldbreaker craters are kept for the season: never expired,
// never evicted, cleared with everything else at a new season.

export type ScorchMarkStore = {
  insert: (marks: readonly ScorchMark[]) => Promise<void>;
  listLive: () => Promise<ScorchMark[]>;
  /** Forget everything: a new season is a new world. */
  clear: () => Promise<void>;
};

export type ScorchMarkStoreOptions = {
  now?: () => number;
  maxMarks?: number;
  /** Called with how many marks the size cap pushed out. */
  onEvicted?: (count: number) => void;
};

export type ScorchMarksAnnouncement = { readonly burnId: string; readonly marks: ScorchMark[] };

/** Parses a SCORCH_MARKS broadcast payload; undefined if it is not one or carries nothing usable. */
export const readScorchMarksAnnouncement = (payload: Record<string, unknown>): ScorchMarksAnnouncement | undefined => {
  if (payload.type !== SCORCH_MARKS_MESSAGE_TYPE || typeof payload.burnId !== "string" || !Array.isArray(payload.marks)) return undefined;
  const marks = payload.marks.map(parseScorchMark).filter((mark): mark is ScorchMark => mark !== undefined);
  return marks.length > 0 ? { burnId: payload.burnId, marks } : undefined;
};

const tileKey = (mark: Pick<ScorchMark, "x" | "y">): string => `${mark.x},${mark.y}`;

/** A later burn on a crater's tile must not turn the season-long crater back into a 24 h burn. */
export const keepsCrater = (existing: ScorchMark, incoming: ScorchMark): boolean => isPermanentScorchMark(existing) && !isPermanentScorchMark(incoming);

export class InMemoryScorchMarkStore implements ScorchMarkStore {
  private readonly marks = new Map<string, ScorchMark>();
  private readonly now: () => number;
  private readonly maxMarks: number;
  private readonly onEvicted: (count: number) => void;

  constructor(options: ScorchMarkStoreOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.maxMarks = options.maxMarks ?? MAX_SCORCH_MARKS;
    this.onEvicted = options.onEvicted ?? (() => {});
  }

  async insert(marks: readonly ScorchMark[]): Promise<void> {
    for (const mark of marks) {
      const key = tileKey(mark);
      const existing = this.marks.get(key);
      if (existing && (existing.occurredAt >= mark.occurredAt || keepsCrater(existing, mark))) continue;
      // Re-insert so Map order stays oldest-first for eviction.
      this.marks.delete(key);
      this.marks.set(key, mark);
    }
    this.prune();
  }

  async listLive(): Promise<ScorchMark[]> {
    this.prune();
    return [...this.marks.values()];
  }

  async clear(): Promise<void> {
    this.marks.clear();
  }

  size(): number {
    return this.marks.size;
  }

  private prune(): void {
    const now = this.now();
    for (const [key, mark] of this.marks) {
      if (!isScorchMarkLive(mark, now)) this.marks.delete(key);
    }
    let evicted = 0;
    // Map iteration is insertion order, and insert() re-inserts refreshed marks, so the first burn met is the oldest.
    for (const [key, mark] of this.marks) {
      if (this.marks.size <= this.maxMarks) break;
      if (isPermanentScorchMark(mark)) continue;
      this.marks.delete(key);
      evicted += 1;
    }
    if (evicted > 0) this.onEvicted(evicted);
  }
}
