import type { PersonalActivityDiplomacyCard } from "@border-empires/game-domain";
import type { PlayerNameLookup } from "./client-activity-dashboard-names.js";
import { relativeDayTimeLabel } from "./client-activity-dashboard-time.js";
import type { FealtyStanding } from "../client-fealty/client-fealty.js";
import { recordedFealtyStanding } from "../client-fealty/client-fealty-recorded.js";
import { truceLengthLabel, truceOfferRemainingMs } from "../client-truce-offer-length/client-truce-offer-length.js";
import type { TruceRequest } from "../client-types.js";

// " · ends Sun 00:45": a truce row's end as of that row, so an extension visibly moves it.
const endsPart = (card: PersonalActivityDiplomacyCard, nowMs: number): string =>
  typeof card.endsAt === "number" ? ` · ends ${relativeDayTimeLabel(card.endsAt, nowMs)}` : "";

// Every alliance row reads as fealty (owner, 2026-11-29). The card carries
// the offer's liege from when it was sent (client-fealty-recorded.ts), so the
// row never changes with sizes. A row from before a liege was recorded, and a
// broken bond, read as an oath of fealty without naming sides.
const fealtyCardText = (card: PersonalActivityDiplomacyCard, playerId: string, other: string, standing: FealtyStanding | undefined): string | undefined => {
  if (!standing) return undefined;
  const swear = standing === "SWEAR";
  const byMe = card.byPlayerId === playerId;
  switch (card.event) {
    case "ALLIANCE_OFFERED":
      if (byMe) return swear ? `You offered ${other} your fealty` : `You demanded ${other}'s fealty`;
      return swear ? `${other} demanded your fealty` : `${other} offered you fealty`;
    case "ALLIANCE_DECLINED":
      if (byMe) return swear ? `You refused to swear fealty to ${other}` : `You refused ${other}'s fealty`;
      return swear ? `${other} refused your fealty` : `${other} refused to swear fealty`;
    case "ALLIANCE_FORMED":
      return swear ? `You swore fealty to ${other}` : `${other} swore fealty to you`;
    default:
      return undefined;
  }
};

/**
 * " · 3h 50m left" on a new-truce offer that is still open: the truce runs from the offer, so the hours
 * offered aren't what accepting gives (run 7: a "12h" row accepted late gave 26 minutes). The open offer
 * is the one between the same two Houses sent at this row's time; read on the same clock as the offer
 * dock and the Diplomacy list (client-truce-offer-length.ts). Answered or lapsed offers say nothing more.
 */
const openOfferLeftPart = (card: PersonalActivityDiplomacyCard, playerId: string, openTruceOffers: readonly TruceRequest[], nowMs: number): string => {
  const offer = openTruceOffers.find((request) =>
    !request.extendsTruce && request.createdAt === card.occurredAt &&
    ((request.fromPlayerId === playerId && request.toPlayerId === card.counterpartyPlayerId) || (request.toPlayerId === playerId && request.fromPlayerId === card.counterpartyPlayerId)));
  const remainingMs = offer ? truceOfferRemainingMs(offer, nowMs) : 0;
  return remainingMs > 0 ? ` · ${truceLengthLabel(remainingMs)} left` : "";
};

// Timeline text for the gateway's truce/alliance rows. The live roster name
// wins (a renamed player reads correctly); the card's own name is the
// fallback for someone this client never saw. The offer's note, if any, is
// quoted after by diplomacyCardText below.
const diplomacyEventText = (card: PersonalActivityDiplomacyCard, playerId: string, playerNames: PlayerNameLookup, nowMs: number, openTruceOffers: readonly TruceRequest[]): string => {
  const other = playerNames(card.counterpartyPlayerId) ?? card.counterpartyName;
  const fealty = fealtyCardText(card, playerId, other, recordedFealtyStanding(card.fealty, playerId, card.counterpartyPlayerId));
  if (fealty) return fealty;
  switch (card.event) {
    case "TRUCE_OFFERED": {
      const hours = `${card.durationHours ? ` · ${card.durationHours}h` : ""}${openOfferLeftPart(card, playerId, openTruceOffers, nowMs)}`;
      return card.byPlayerId === playerId ? `You offered ${other} a truce${hours}` : `${other} offered you a truce${hours}`;
    }
    case "TRUCE_DECLINED":
      return card.byPlayerId === playerId ? `You declined ${other}'s truce offer` : `${other} declined your truce offer`;
    case "TRUCE_OFFER_EXPIRED":
      return card.byPlayerId === playerId ? `Your truce offer to ${other} expired` : `${other}'s truce offer expired`;
    case "TRUCE_STARTED":
      if (card.court) return `Court armistice with ${other} began${card.durationHours ? ` · ${card.durationHours}h` : ""}${endsPart(card, nowMs)}`;
      return `Truce with ${other} began${card.durationHours ? ` · ${card.durationHours}h` : ""}${endsPart(card, nowMs)}`;
    case "TRUCE_EXTENDED":
      return `Truce with ${other} extended${card.durationHours ? ` by ${card.durationHours}h` : ""}${endsPart(card, nowMs)}`;
    case "TRUCE_ENDED":
      return `Truce with ${other} ended`;
    case "TRUCE_BROKEN":
      return card.byPlayerId === playerId ? `You broke the truce with ${other}` : `${other} broke your truce`;
    case "ALLIANCE_OFFERED":
      return card.byPlayerId === playerId ? `You offered ${other} an oath of fealty` : `${other} offered you an oath of fealty`;
    case "ALLIANCE_DECLINED":
      return card.byPlayerId === playerId ? `You declined ${other}'s oath of fealty` : `${other} declined your oath of fealty`;
    case "ALLIANCE_FORMED":
      return `Oath of fealty with ${other} sworn`;
    case "ALLIANCE_BROKEN":
      return `Oath of fealty with ${other} broken`;
    default:
      return `Diplomacy with ${other} changed`;
  }
};

/**
 * A Chronicle diplomacy row's text; an offer's note (plain text, escaped by the caller) is quoted after it.
 * `openTruceOffers`: your incoming and sent truce offers still waiting, for the time a new-truce offer has left.
 */
export const diplomacyCardText = (
  card: PersonalActivityDiplomacyCard,
  playerId: string,
  playerNames: PlayerNameLookup,
  nowMs: number = Date.now(),
  openTruceOffers: readonly TruceRequest[] = []
): string =>
  `${diplomacyEventText(card, playerId, playerNames, nowMs, openTruceOffers)}${card.note ? ` · “${card.note}”` : ""}`;
