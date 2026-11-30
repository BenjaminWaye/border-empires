// Every treaty between two Houses is fealty: one liege, one sworn House
// (owner decisions 2026-11-27 and 2026-11-29, "no alliances where two members
// treat each other as equals"). Internally the treaty is still the alliance
// (`allies`, ALLIANCE_* messages); only its meaning and wording changed.
//
// The liege is recorded when the offer is sent and carried onto the bond it
// forms, and it never changes after that: sizes moving later must not flip an
// oath nobody renegotiated (owner, 2026-11-29). The sender picks the side on
// the deal screen (Swear fealty / Demand fealty); an offer that names no side
// (an older client, an AI counter) gets one from sizes at send time. A bond or
// offer from before liege records existed (liegePlayerId null or no record) is
// given a liege once by the gateway, which persists it
// (realtime-gateway social-state-legacy-lieges.ts); after that the stored
// value is read everywhere.

/** One side has at least this many times the other's garrisoned tiles: a "much bigger" House. */
export const FEALTY_SIZE_RATIO = 2;

/**
 * The pair's recorded standing. `null` only on records stored before every
 * treaty had a liege; nothing new is ever written with null.
 */
export type AllianceFealty = { liegePlayerId: string | null };

/** A record with its liege: what every new offer and bond carries. */
export type SwornFealty = { liegePlayerId: string };

/**
 * The liege between two Houses from their garrisoned (leaderboard) tile
 * counts: the larger House. A size that isn't known counts as 0, and a tie
 * goes to the id that sorts first, so the answer is always one of the two
 * and the same whichever way round the pair is asked.
 */
export const allianceFealtyFromTiles = (
  a: { id: string; tiles: number | undefined },
  b: { id: string; tiles: number | undefined }
): SwornFealty => {
  const aTiles = a.tiles ?? 0;
  const bTiles = b.tiles ?? 0;
  if (aTiles !== bTiles) return { liegePlayerId: aTiles > bTiles ? a.id : b.id };
  return { liegePlayerId: a.id < b.id ? a.id : b.id };
};

/**
 * The sender's side of a fealty offer as its deal screen worded it: SWEAR (the
 * sender becomes the sworn House) or DEMAND (the sender becomes liege).
 */
export const ALLIANCE_FEALTY_STANDINGS = ["SWEAR", "DEMAND"] as const;
export type AllianceFealtyStanding = (typeof ALLIANCE_FEALTY_STANDINGS)[number];

/**
 * What ALLIANCE_REQUEST.fealtyStanding accepts: the two sides, plus "ALLIANCE"
 * from clients built before 2026-11-29. The gateway treats "ALLIANCE" like no
 * standing at all and picks the liege from sizes, so it never records an
 * equal pair.
 */
export const ALLIANCE_FEALTY_STANDINGS_ACCEPTED = ["SWEAR", "DEMAND", "ALLIANCE"] as const;

/** The record for an offer the sender's deal screen worded as `standing`: only the two Houses can be liege. */
export const allianceFealtyFromStanding = (standing: AllianceFealtyStanding, senderId: string, targetId: string): SwornFealty =>
  ({ liegePlayerId: standing === "SWEAR" ? targetId : senderId });

/** The side a sender takes in an offer whose record names `liegePlayerId`. */
export const fealtyStandingOfSender = (fealty: SwornFealty, senderId: string): AllianceFealtyStanding =>
  fealty.liegePlayerId === senderId ? "DEMAND" : "SWEAR";

/** True when the record names a liege (every record written since 2026-11-29). */
export const hasLiege = (fealty: AllianceFealty | undefined): fealty is SwornFealty =>
  typeof fealty?.liegePlayerId === "string" && fealty.liegePlayerId.length > 0;

/** A stored or received record, or undefined when it is missing or malformed (an older offer). */
export const parseAllianceFealty = (value: unknown): AllianceFealty | undefined => {
  if (typeof value !== "object" || value === null || !("liegePlayerId" in value)) return undefined;
  const liege = (value as { liegePlayerId: unknown }).liegePlayerId;
  return liege === null || typeof liege === "string" ? { liegePlayerId: liege } : undefined;
};
