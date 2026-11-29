import { isAiHouseId, type HouseThreadOfferKind, type ResourceTradeOffer } from "@border-empires/shared";

import type { DiplomacyHistoryEntry } from "../social-state/social-diplomacy-history.js";
import type { HouseThreadStore } from "./house-thread-store.js";

// Offers between two Houses appear inline in their thread, with their notes. Truce and alliance offers are taken
// from the Chronicle's diplomacy history as it is saved (every offer path, the AIs' own included, records
// TRUCE_OFFERED / ALLIANCE_OFFERED there); resource trade offers from the trade service. Offers between two AI
// Houses are skipped: nobody can read that thread. A failure to record never blocks the offer itself.

export const houseThreadOfferDiagnostics = { recorded: 0, failures: 0 };

const TREATY_OFFERS: Readonly<Partial<Record<DiplomacyHistoryEntry["event"], HouseThreadOfferKind>>> = {
  TRUCE_OFFERED: "truce",
  ALLIANCE_OFFERED: "alliance"
};

const appendOffer = (
  store: HouseThreadStore | undefined,
  fromPlayerId: string,
  toPlayerId: string,
  at: number,
  offer: HouseThreadOfferKind,
  note: string | undefined
): void => {
  if (!store || (isAiHouseId(fromPlayerId) && isAiHouseId(toPlayerId))) return;
  try {
    store.append({ fromPlayerId, toPlayerId, at, kind: "offer", offer, text: note });
    houseThreadOfferDiagnostics.recorded += 1;
  } catch {
    houseThreadOfferDiagnostics.failures += 1;
  }
};

/**
 * Called with each diplomacy history row as it is saved. The history saves one row per side; only the sender's
 * row (byPlayerId is the row's own player) is recorded, so each offer lands once.
 */
export const recordTreatyOfferInThread = (store: HouseThreadStore | undefined, playerId: string, entry: DiplomacyHistoryEntry): void => {
  const offer = TREATY_OFFERS[entry.event];
  if (!offer || entry.byPlayerId !== playerId) return;
  appendOffer(store, playerId, entry.counterpartyPlayerId, entry.occurredAt, offer, entry.note);
};

/** Called once a resource trade offer is stored (resource-trade-service.ts). */
export const recordTradeOfferInThread = (store: HouseThreadStore | undefined, row: ResourceTradeOffer): void =>
  appendOffer(store, row.fromPlayerId, row.toPlayerId, row.createdAt, "trade", row.note);
