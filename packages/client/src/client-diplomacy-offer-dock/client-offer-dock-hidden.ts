import { storageGet, storageSet } from "../client-state/client-storage.js";

// Offers the player hid from the dock ("answer later in Diplomacy"), kept per
// player in localStorage. They used to live in memory and were dropped as
// soon as an offer left the client's list, so a deploy (reconnect or reload)
// brought every hidden truce offer back over the map. Entries outlive any
// offer (a week at most, TRUCE_REQUEST_TTL_MS) and then age out.

export const OFFER_DOCK_HIDDEN_TTL_MS = 8 * 24 * 60 * 60_000;
const MAX_STORED = 200;
const storageKey = (playerId: string): string => `be:offer-dock:hidden:${playerId}`;

export type HiddenOfferStore = {
  has(playerId: string, offerId: string, nowMs: number): boolean;
  hide(playerId: string, offerId: string, nowMs: number): void;
};

const load = (playerId: string): Map<string, number> => {
  const hiddenAtById = new Map<string, number>();
  try {
    const parsed: unknown = JSON.parse(storageGet(storageKey(playerId)) ?? "[]");
    if (!Array.isArray(parsed)) return hiddenAtById;
    for (const item of parsed) {
      if (Array.isArray(item) && typeof item[0] === "string" && typeof item[1] === "number") hiddenAtById.set(item[0], item[1]);
    }
  } catch {
    storageSet(storageKey(playerId), "[]");
  }
  return hiddenAtById;
};

export const createHiddenOfferStore = (): HiddenOfferStore => {
  // One player's set at a time: the account rarely changes within a page.
  let loaded: { playerId: string; hiddenAtById: Map<string, number> } | undefined;
  const setFor = (playerId: string): Map<string, number> => {
    if (loaded?.playerId !== playerId) loaded = { playerId, hiddenAtById: load(playerId) };
    return loaded.hiddenAtById;
  };
  const persist = (playerId: string, hiddenAtById: Map<string, number>, nowMs: number): void => {
    const entries = [...hiddenAtById].filter(([, hiddenAt]) => nowMs - hiddenAt < OFFER_DOCK_HIDDEN_TTL_MS).slice(-MAX_STORED);
    storageSet(storageKey(playerId), JSON.stringify(entries));
  };
  return {
    has(playerId, offerId, nowMs) {
      if (!playerId) return false;
      const hiddenAt = setFor(playerId).get(offerId);
      return hiddenAt !== undefined && nowMs - hiddenAt < OFFER_DOCK_HIDDEN_TTL_MS;
    },
    hide(playerId, offerId, nowMs) {
      if (!playerId) return;
      const hiddenAtById = setFor(playerId);
      hiddenAtById.delete(offerId);
      hiddenAtById.set(offerId, nowMs);
      persist(playerId, hiddenAtById, nowMs);
    }
  };
};
