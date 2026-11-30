import { isAiHouseId, type HouseThreadEntryKind, type HouseThreadOfferKind, type ResourceTradeOffer } from "@border-empires/shared";

import type { DiplomacyHistoryEntry } from "../social-state/social-diplomacy-history.js";
import type { HouseThreadStore } from "./house-thread-store.js";

// Offers between two Houses appear inline in their thread, with their notes. Truce and alliance offers are taken
// from the Chronicle's diplomacy history as it is saved (every offer path, the AIs' own included, records
// TRUCE_OFFERED / ALLIANCE_OFFERED there); resource trade offers from the trade service. Offers between two AI
// Houses are skipped: nobody can read that thread. A failure to record never blocks the offer itself.
// The answer lands too: accepted or declined, from the House that answered (first-15 r4, pt-diplomat: the thread
// said "You offered a truce" and never that it was accepted).

export const houseThreadOfferDiagnostics = { recorded: 0, failures: 0 };

const TREATY_ROWS: Readonly<Partial<Record<DiplomacyHistoryEntry["event"], { kind: HouseThreadEntryKind; offer: HouseThreadOfferKind }>>> = {
  TRUCE_OFFERED: { kind: "offer", offer: "truce" },
  ALLIANCE_OFFERED: { kind: "offer", offer: "alliance" },
  TRUCE_STARTED: { kind: "accepted", offer: "truce" },
  TRUCE_EXTENDED: { kind: "accepted", offer: "truce" },
  TRUCE_DECLINED: { kind: "declined", offer: "truce" },
  ALLIANCE_FORMED: { kind: "accepted", offer: "alliance" },
  ALLIANCE_DECLINED: { kind: "declined", offer: "alliance" }
};

const appendOffer = (
  store: HouseThreadStore | undefined,
  fromPlayerId: string,
  toPlayerId: string,
  at: number,
  row: { kind: HouseThreadEntryKind; offer: HouseThreadOfferKind },
  note: string | undefined
): void => {
  if (!store || (isAiHouseId(fromPlayerId) && isAiHouseId(toPlayerId))) return;
  try {
    store.append({ fromPlayerId, toPlayerId, at, kind: row.kind, offer: row.offer, text: note });
    houseThreadOfferDiagnostics.recorded += 1;
  } catch {
    houseThreadOfferDiagnostics.failures += 1;
  }
};

/**
 * Called with each diplomacy history row as it is saved. The history saves one row per side; only the row of the
 * House that acted (byPlayerId is the row's own player: the sender of an offer, the House that answered it) is
 * recorded, so each lands once. A Court-forced truce has no such House and stays out of the thread.
 */
export const recordTreatyOfferInThread = (store: HouseThreadStore | undefined, playerId: string, entry: DiplomacyHistoryEntry): void => {
  const row = TREATY_ROWS[entry.event];
  if (!row || entry.byPlayerId !== playerId) return;
  appendOffer(store, playerId, entry.counterpartyPlayerId, entry.occurredAt, row, row.kind === "offer" ? entry.note : undefined);
};

/** Called once a resource trade offer is stored (resource-trade-service.ts). */
export const recordTradeOfferInThread = (store: HouseThreadStore | undefined, row: ResourceTradeOffer): void =>
  appendOffer(store, row.fromPlayerId, row.toPlayerId, row.createdAt, { kind: "offer", offer: "trade" }, row.note);
