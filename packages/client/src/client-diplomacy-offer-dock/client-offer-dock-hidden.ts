import { storageGet, storageSet } from "../client-state/client-storage.js";

// Offers the player hid from the dock ("answer later in Diplomacy"), kept per
// player in localStorage. They used to live in memory and were dropped as
// soon as an offer left the client's list, so a deploy (reconnect or reload)
// brought every hidden truce offer back over the map.
//
// A fealty offer has no expiry, so an entry's clock is "last seen still
// pending", refreshed while the dock keeps listing the offer: it ages out
// OFFER_DOCK_HIDDEN_TTL_MS after the offer itself is gone.

export const OFFER_DOCK_HIDDEN_TTL_MS = 8 * 24 * 60 * 60_000;
/** How stale an entry may get before a still-pending offer refreshes it (keeps writes rare). */
export const OFFER_DOCK_HIDDEN_REFRESH_MS = 60 * 60_000;
const MAX_STORED = 200;
const storageKey = (playerId: string): string => `be:offer-dock:hidden:${playerId}`;

export type HiddenOfferStore = {
  /** Whether the player hid this (still listed) offer; also keeps its entry fresh. */
  has(playerId: string, offerId: string, nowMs: number): boolean;
  hide(playerId: string, offerId: string, nowMs: number): void;
};

const load = (playerId: string): Map<string, number> => {
  const seenAtById = new Map<string, number>();
  try {
    const parsed: unknown = JSON.parse(storageGet(storageKey(playerId)) ?? "[]");
    if (!Array.isArray(parsed)) return seenAtById;
    for (const item of parsed) {
      if (Array.isArray(item) && typeof item[0] === "string" && typeof item[1] === "number") seenAtById.set(item[0], item[1]);
    }
  } catch {
    // Unreadable: start empty; the next write replaces it.
  }
  return seenAtById;
};

export const createHiddenOfferStore = (): HiddenOfferStore => {
  // One player's set at a time: the account rarely changes within a page.
  let loaded: { playerId: string; seenAtById: Map<string, number> } | undefined;
  const cached = (playerId: string): Map<string, number> => {
    if (loaded?.playerId !== playerId) loaded = { playerId, seenAtById: load(playerId) };
    return loaded.seenAtById;
  };
  // Another tab hid an offer: reload on next use.
  if (typeof window !== "undefined") {
    window.addEventListener("storage", (event) => {
      if (loaded && (event.key === null || event.key === storageKey(loaded.playerId))) loaded = undefined;
    });
  }
  // Re-reads storage before each write, so another tab's hides are merged rather than overwritten.
  const update = (playerId: string, offerId: string, nowMs: number): void => {
    const merged = load(playerId);
    merged.delete(offerId);
    merged.set(offerId, nowMs);
    const kept = [...merged].filter(([, seenAt]) => nowMs - seenAt < OFFER_DOCK_HIDDEN_TTL_MS).slice(-MAX_STORED);
    storageSet(storageKey(playerId), JSON.stringify(kept));
    loaded = { playerId, seenAtById: new Map(kept) };
  };
  return {
    has(playerId, offerId, nowMs) {
      if (!playerId) return false;
      const seenAt = cached(playerId).get(offerId);
      if (seenAt === undefined || nowMs - seenAt >= OFFER_DOCK_HIDDEN_TTL_MS) return false;
      if (nowMs - seenAt > OFFER_DOCK_HIDDEN_REFRESH_MS) update(playerId, offerId, nowMs);
      return true;
    },
    hide(playerId, offerId, nowMs) {
      if (playerId) update(playerId, offerId, nowMs);
    }
  };
};
