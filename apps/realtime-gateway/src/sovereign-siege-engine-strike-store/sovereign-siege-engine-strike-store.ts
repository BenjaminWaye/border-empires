// Durable log of Sovereign Siege Engine strikes that landed on an enemy-owned town,
// kept for SOVEREIGN_SIEGE_ENGINE_STRIKE_HISTORY_WINDOW_MS so a player who connects or
// reconnects after the live broadcast still finds out what happened. The
// live broadcast itself (gateway-app.ts's __broadcast__ PLAYER_MESSAGE fan-out)
// is independent of this store — this only backs the history fetch.
export const SOVEREIGN_SIEGE_ENGINE_STRIKE_HISTORY_WINDOW_MS = 12 * 60 * 60_000;
// How long a strike is kept at all. Longer than the 12h history window: the
// daily digest (activity-api/daily-story-worldbreaker.ts) reports every shot
// of the last 24h, and a shot fired the evening before the 07:00 post must
// still be in the store. The hour of slack covers a late or retried post.
export const SOVEREIGN_SIEGE_ENGINE_STRIKE_RETENTION_MS = 25 * 60 * 60_000;

export type SovereignSiegeEngineStrikeRecord = {
  strikeId: string;
  occurredAt: number;
  casterName: string;
  targetX: number;
  targetY: number;
  townName: string;
  populationTier: string;
  populationLost: number;
  targetOwnerName: string;
  // What the blast did. Optional: strikes logged before these were recorded
  // carry only populationLost.
  townDestroyed?: boolean;
  townsHit?: number;
  townsDestroyed?: number;
  structuresDestroyed?: number;
};

export type SovereignSiegeEngineStrikeStore = {
  insert: (record: SovereignSiegeEngineStrikeRecord) => Promise<void>;
  listSince: (sinceMs: number) => Promise<SovereignSiegeEngineStrikeRecord[]>;
};

const readString = (payload: Record<string, unknown>, key: string): string | undefined => {
  const value = payload[key];
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
};

const readNumber = (payload: Record<string, unknown>, key: string): number | undefined => {
  const value = payload[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
};

/** The optional blast-outcome fields, only those the payload actually carries. */
const readBlastOutcome = (payload: Record<string, unknown>): Pick<SovereignSiegeEngineStrikeRecord, "townDestroyed" | "townsHit" | "townsDestroyed" | "structuresDestroyed"> => {
  const townsHit = readNumber(payload, "townsHit");
  const townsDestroyed = readNumber(payload, "townsDestroyed");
  const structuresDestroyed = readNumber(payload, "structuresDestroyed");
  return {
    ...(typeof payload.townDestroyed === "boolean" ? { townDestroyed: payload.townDestroyed } : {}),
    ...(townsHit === undefined ? {} : { townsHit }),
    ...(townsDestroyed === undefined ? {} : { townsDestroyed }),
    ...(structuresDestroyed === undefined ? {} : { structuresDestroyed })
  };
};

// Parses the free-form PLAYER_MESSAGE payload the simulation emits for a
// SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT broadcast into a durable record. Returns
// undefined on a malformed/incomplete payload so a bad event can't corrupt
// the store or crash the gateway's event loop.
export const readSovereignSiegeEngineStrikeAnnouncement = (payload: Record<string, unknown>): SovereignSiegeEngineStrikeRecord | undefined => {
  const strikeId = readString(payload, "strikeId");
  const occurredAt = readNumber(payload, "occurredAt");
  const targetX = readNumber(payload, "targetX");
  const targetY = readNumber(payload, "targetY");
  if (!strikeId || typeof occurredAt !== "number" || typeof targetX !== "number" || typeof targetY !== "number") return undefined;
  return {
    strikeId,
    occurredAt,
    casterName: readString(payload, "casterName") ?? "Unknown Empire",
    targetX,
    targetY,
    townName: readString(payload, "townName") ?? "",
    populationTier: readString(payload, "populationTier") ?? "TOWN",
    populationLost: readNumber(payload, "populationLost") ?? 0,
    targetOwnerName: readString(payload, "targetOwnerName") ?? "Unknown Empire",
    ...readBlastOutcome(payload)
  };
};

export class InMemorySovereignSiegeEngineStrikeStore implements SovereignSiegeEngineStrikeStore {
  private records: SovereignSiegeEngineStrikeRecord[] = [];

  constructor(private readonly now: () => number = () => Date.now()) {}

  async insert(record: SovereignSiegeEngineStrikeRecord): Promise<void> {
    if (this.records.some((existing) => existing.strikeId === record.strikeId)) return;
    this.records.push(record);
    // Filter the whole array rather than shifting off the front — insert()
    // makes no ordering guarantee about occurredAt across calls, so the
    // oldest record isn't necessarily at index 0.
    const cutoff = this.now() - SOVEREIGN_SIEGE_ENGINE_STRIKE_RETENTION_MS;
    this.records = this.records.filter((existing) => existing.occurredAt >= cutoff);
  }

  async listSince(sinceMs: number): Promise<SovereignSiegeEngineStrikeRecord[]> {
    return this.records.filter((record) => record.occurredAt >= sinceMs).map((record) => ({ ...record }));
  }
}
