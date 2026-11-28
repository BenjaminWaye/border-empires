// The request the deal screen sends for a truce, an alliance or a resource
// trade. Split out of client-diplomacy-trade.ts (line cap).
//
// An alliance carries the fealty standing its button showed ("Alliance",
// "Swear fealty", "Demand fealty"), and the gateway records exactly that.
// First-15 round 2 (pt-diplomat): a button reading "Alliance" was recorded as
// fealty, so the answer said "Fealty refused" and the Chronicle "You offered
// House Umberly your fealty". The gateway had re-measured sizes from its own
// leaderboard, a different board read at a different moment from the one the
// button was worded from.
import { diplomacyTermsAreEmpty, type AllianceFealtyStanding, type DiplomacyCounterRef, type DiplomacyTerms } from "@border-empires/shared";

export type OfferRequestInput = {
  kind: "truce" | "alliance" | "trade";
  targetName: string;
  targetPlayerId: string | undefined;
  durationHours: 12 | 24;
  terms: DiplomacyTerms;
  /** The offer this deal answers, if any; sending replaces it. */
  counters: DiplomacyCounterRef | undefined;
  /** The incoming resource offer this deal answers, if any. */
  resourceCounters: string | undefined;
  note: { note?: string };
  /** The standing the alliance button showed when last rendered. */
  fealty: AllianceFealtyStanding;
};

export type OfferRequest = { payload: Record<string, unknown>; notSignedInMessage: string };

export const offerRequest = (input: OfferRequestInput): OfferRequest => {
  const target = { targetPlayerName: input.targetName, ...(input.targetPlayerId ? { targetPlayerId: input.targetPlayerId } : {}) };
  if (input.kind === "trade") {
    return {
      payload: { type: "RESOURCE_TRADE_REQUEST", ...target, terms: input.terms, ...(input.resourceCounters ? { countersOfferId: input.resourceCounters } : {}), ...input.note },
      notSignedInMessage: "Finish sign-in before trading resources."
    };
  }
  const shared = {
    ...target,
    ...(!diplomacyTermsAreEmpty(input.terms) ? { terms: input.terms } : {}),
    ...(input.counters ? { counters: input.counters } : {}),
    ...input.note
  };
  if (input.kind === "alliance") {
    return { payload: { type: "ALLIANCE_REQUEST", ...shared, fealtyStanding: input.fealty }, notSignedInMessage: "Finish sign-in before sending alliance requests." };
  }
  return { payload: { type: "TRUCE_REQUEST", ...shared, durationHours: input.durationHours }, notSignedInMessage: "Finish sign-in before sending truce offers." };
};
