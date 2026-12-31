// The envoy card's main button: the House's proposal at the price it quoted
// (the deal screen's own pricing, sent by the gateway in AI_ENVOY). It sends
// the same TRUCE_REQUEST / ALLIANCE_REQUEST the deal screen would, so the AI
// prices the deal again itself when it answers. A demand the AI wouldn't
// accept as fealty right now falls back to a truce, if it would take one.
import { emptyDiplomacyTerms, type AiEnvoyAiPayload, type DiplomacyCounterRef, type DiplomacyTerms } from "@border-empires/shared";

import { offerRequest } from "../client-diplomacy-trade/client-diplomacy-offer-request.js";

export type AiEnvoyProposal =
  | { kind: "truce" | "fealty"; label: string; cost: string; price: number; payload: Record<string, unknown>; blocked?: string }
  /** Opens the deal screen: trade (Merchants) or open talks (when the AI couldn't be priced). */
  | { kind: "trade" | "talks"; label: string; cost: string }
  /** The AI takes no deal right now; `reason` is its own refusal. */
  | { kind: "none"; reason: string };

const coin = (amount: number): string => `${amount} coin`;

/** Terms for a quoted price: the player pays a positive price, the AI pays a negative one. */
export const termsForPrice = (price: number): DiplomacyTerms => {
  const terms = emptyDiplomacyTerms();
  if (price > 0) terms.give.gold = price;
  if (price < 0) terms.ask.gold = -price;
  return terms;
};

/** The truce an envoy offers. On the button: a once-an-evening player took one that ran out overnight (fast playtest run 4). */
const ENVOY_TRUCE_HOURS = 12;

const priced = (
  kind: "truce" | "fealty",
  envoy: Pick<AiEnvoyAiPayload, "targetPlayerId" | "houseName">,
  price: number,
  playerGold: number
): AiEnvoyProposal => {
  const payload = offerRequest({
    kind: kind === "truce" ? "truce" : "alliance",
    targetName: envoy.houseName,
    targetPlayerId: envoy.targetPlayerId,
    durationHours: ENVOY_TRUCE_HOURS,
    terms: termsForPrice(price),
    counters: undefined,
    resourceCounters: undefined,
    note: {},
    fealty: "SWEAR"
  }).payload;
  const cost = price === 0 ? "Free" : price < 0 ? `They pay ${coin(-price)}` : coin(price);
  const short = price > 0 && Math.floor(playerGold) < price;
  return {
    kind,
    label: kind === "truce" ? `Accept ${ENVOY_TRUCE_HOURS}h truce` : "Support their claim",
    cost,
    price,
    payload,
    ...(short ? { blocked: `Needs ${coin(price)} · you have ${coin(Math.max(0, Math.floor(playerGold)))}` } : {})
  };
};

export const aiEnvoyProposal = (envoy: AiEnvoyAiPayload, playerGold: number): AiEnvoyProposal => {
  if (!envoy.prices) return { kind: "talks", label: "Open talks", cost: "Deal screen" };
  if (envoy.voice === "TRADE") return { kind: "trade", label: "Open trade", cost: "Pick the goods" };
  const truce = envoy.prices.truce12 !== null && !envoy.truceRefusal ? envoy.prices.truce12 : undefined;
  if (envoy.voice === "DEMAND") {
    const fealty = envoy.prices.alliance !== null && !envoy.allianceRefusal ? envoy.prices.alliance : undefined;
    if (fealty !== undefined) return priced("fealty", envoy, fealty, playerGold);
    if (truce !== undefined) return priced("truce", envoy, truce, playerGold);
    return { kind: "none", reason: envoy.allianceRefusal ?? envoy.truceRefusal ?? `${envoy.houseName} takes no deal right now.` };
  }
  if (truce !== undefined) return priced("truce", envoy, truce, playerGold);
  return { kind: "none", reason: envoy.truceRefusal ?? `${envoy.houseName} takes no deal right now.` };
};

/**
 * What a deal's price costs the player next: the coin left, once it no longer covers the Manifest it covered before.
 * A 1-coin truce took a new House from 10 coin to 9, one short of its first Manifest (fast playtest run 16, two players).
 */
export const envoyPriceNote = (proposal: AiEnvoyProposal, playerGold: number, manifestCost: number | undefined): string | undefined => {
  if (manifestCost === undefined || !("price" in proposal) || proposal.price <= 0 || proposal.blocked) return undefined;
  const left = Math.floor(playerGold) - proposal.price;
  return Math.floor(playerGold) >= manifestCost && left < manifestCost ? `Leaves ${coin(left)} · next Manifest ${coin(manifestCost)}` : undefined;
};

type PendingOffer = { id: string; fromPlayerId: string };

/**
 * The House's own offer already waiting for an answer, named so that taking the card's terms replaces it. Without it
 * the server refused "Accept 12h truce" with "a truce offer is already pending" (fast playtest run 5, pt-explorer).
 */
export const envoyCounters = (
  state: { incomingTruceRequests: readonly PendingOffer[]; incomingAllianceRequests: readonly PendingOffer[] },
  kind: "truce" | "fealty",
  houseId: string
): { counters: DiplomacyCounterRef } | undefined => {
  const offers = kind === "truce" ? state.incomingTruceRequests : state.incomingAllianceRequests;
  const waiting = offers.find((offer) => offer.fromPlayerId === houseId);
  return waiting ? { counters: { kind: kind === "truce" ? "truce" : "alliance", requestId: waiting.id } } : undefined;
};
