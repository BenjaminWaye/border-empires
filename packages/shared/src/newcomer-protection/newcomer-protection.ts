// A new player's landed AFC and the first town they garrison can't be taken for their first 48 hours (owner decision
// 2026-12-31: a player who grew in peace lost everything on the first night). It ends early when they attack another
// House. Everything else they hold can be fought over from the start.

export const NEWCOMER_PROTECTION_MS = 48 * 60 * 60_000;

/** Stored on the town or AFC it covers. It names its House, so a town handed to another House isn't covered there. */
export type NewcomerProtection = { ownerId: string; until: number };

/** Loose on purpose: the AI's planner tiles type their town and AFC as `unknown`. */
export type NewcomerProtectedTile = { ownerId?: string | undefined; town?: unknown; afc?: unknown };

const coverOn = (holder: unknown): NewcomerProtection | undefined =>
  typeof holder === "object" && holder !== null ? parseNewcomerProtection((holder as { newcomerProtection?: unknown }).newcomerProtection) : undefined;

/** When the tile's protection ends, or undefined with none in force. */
export const newcomerProtectedUntil = (tile: NewcomerProtectedTile, nowMs: number): number | undefined => {
  for (const cover of [coverOn(tile.afc), coverOn(tile.town)]) {
    if (cover && cover.ownerId === tile.ownerId && cover.until > nowMs) return cover.until;
  }
  return undefined;
};

export const isNewcomerProtected = (tile: NewcomerProtectedTile, nowMs: number): boolean => newcomerProtectedUntil(tile, nowMs) !== undefined;

/** The value read back from JSON, or undefined when it isn't one. */
export const parseNewcomerProtection = (value: unknown): NewcomerProtection | undefined => {
  if (typeof value !== "object" || value === null) return undefined;
  const { ownerId, until } = value as Partial<Record<keyof NewcomerProtection, unknown>>;
  return typeof ownerId === "string" && typeof until === "number" && Number.isFinite(until) ? { ownerId, until } : undefined;
};
