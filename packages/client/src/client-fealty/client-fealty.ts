// Fealty wording. Owner decisions 2026-11-27 and 2026-11-29: every treaty
// between two Houses is fealty, with one liege and one sworn House; there are
// no alliances between equals. Internally it is still the alliance (`allies`,
// ALLIANCE_* messages); only the meaning and the words changed.
//
// The sender picks the side on the deal screen: Swear fealty (you become the
// sworn House) or Demand fealty (you become liege), whatever the sizes. The
// gateway records the liege when the offer is sent and it never changes, so
// every list, bar, status and Chronicle row reads that record
// (client-fealty-recorded.ts), never live sizes. Live sizes here only pick the
// deal screen's starting side for a NEW offer.
import { FEALTY_SIZE_RATIO } from "@border-empires/shared";

export { FEALTY_SIZE_RATIO };

/** Your side of a bond of fealty with another House. SWEAR: they are (or would be) your liege. DEMAND: you are theirs. */
export type FealtyStanding = "SWEAR" | "DEMAND";

/**
 * Your side with another House, or undefined when there is none to show: no
 * bond or offer, or a bond stored before every treaty had a liege that the
 * gateway has not yet given one (it reads "Bound by oath" until then).
 */
export type FealtyLookup = (otherPlayerId: string | undefined) => FealtyStanding | undefined;

/** The deal screen's starting side by size: swear to a House at least your size, demand fealty of a smaller one. */
export const fealtyStanding = (mine: number | undefined, theirs: number | undefined): FealtyStanding =>
  (mine ?? 0) > (theirs ?? 0) ? "DEMAND" : "SWEAR";

type SizedEntry = { id: string; tiles: number };
export type FealtyState = {
  me: string;
  leaderboard?: { overall: readonly SizedEntry[]; selfOverall?: SizedEntry | undefined } | undefined;
};

const tilesOf = (state: FealtyState, playerId: string): number | undefined => {
  const board = state.leaderboard;
  if (!board) return undefined;
  const entry = board.overall.find((e) => e.id === playerId) ?? (board.selfOverall?.id === playerId ? board.selfOverall : undefined);
  return entry?.tiles;
};

/** The deal screen's starting side with each House, from the client's live leaderboard. Not a record: only for a new offer. */
export const fealtyLookupFor = (state: FealtyState): FealtyLookup => (otherPlayerId) =>
  !otherPlayerId || !state.me || otherPlayerId === state.me ? undefined : fealtyStanding(tilesOf(state, state.me), tilesOf(state, otherPlayerId));

/** The send button for a fealty offer. */
export const allianceActionLabel = (standing: FealtyStanding): string => (standing === "SWEAR" ? "Swear fealty" : "Demand fealty");

/** The treaty's short name: the deal screen's buttons and deal line, and the Diplomacy list's offer rows. */
export const allianceTreatyLabel = (standing: FealtyStanding | undefined): string =>
  standing === "SWEAR" ? "Swear fealty" : standing === "DEMAND" ? "Demand fealty" : "Oath of fealty";

/** "would accept ___ on these terms": the offer you are making. */
export const allianceOfferPhrase = (standing: FealtyStanding | undefined): string =>
  standing === "SWEAR" ? "your fealty" : standing === "DEMAND" ? "your demand for fealty" : "an oath of fealty";

/** What a sender's fealty offer says to you, after their name. `standing` is yours with the sender. */
export const incomingAllianceHeadline = (standing: FealtyStanding | undefined): string =>
  standing === "SWEAR" ? "demands your fealty" : standing === "DEMAND" ? "swears fealty" : "offers an oath of fealty";

/** An incoming offer's short label in the Diplomacy list. */
export const incomingAllianceLabel = (standing: FealtyStanding | undefined): string =>
  standing === "SWEAR" ? "Demands fealty" : standing === "DEMAND" ? "Swears fealty" : "Oath offered";

/** Your own pending offer's short label in the Diplomacy list. */
export const sentAllianceLabel = (standing: FealtyStanding | undefined): string =>
  standing === "SWEAR" ? "Fealty offered" : standing === "DEMAND" ? "Fealty demanded" : "Oath offered";

/** Alert title once your offer has gone out. */
export const allianceOfferedTitle = (standing: FealtyStanding | undefined): string => sentAllianceLabel(standing);

/** Feed line once your offer has gone out. */
export const allianceOfferedLine = (standing: FealtyStanding | undefined, targetName: string | undefined): string => {
  const to = targetName ? (standing === "DEMAND" ? ` of ${targetName}` : ` to ${targetName}`) : "";
  return `${allianceOfferedTitle(standing)}${to}.`;
};

/** A bound House's status: the Diplomacy list, the deal's pact line, the tile menu and the profile. */
export const allyStatusLabel = (standing: FealtyStanding | undefined): string =>
  standing === "SWEAR" ? "Your liege" : standing === "DEMAND" ? "Sworn to you" : "Bound by oath";
