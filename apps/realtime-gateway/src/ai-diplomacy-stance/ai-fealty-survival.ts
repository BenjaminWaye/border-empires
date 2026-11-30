// Whether an AI swears fealty into a realm near Diplomatic Dominance: survival
// against ambition (owner decision 2026-11-30). Dominance goes to the realm's
// top liege, so a sworn House never wins it; swearing only helps the realm's
// top liege toward the crown. The AI weighs that against what it risks by
// refusing a strong realm on its border, and what surviving keeps: its finish
// on the leaderboard (and the House Charges it holds at the crowning).
//
//   cost       1 at 40-55% of the land, 2 at 55-66%, 3 when its oath would reach
//              the Dominance target (not a wall: a House with enough to lose kneels)
//   ambition   2 when it is still a contender: its own realm holds 75%+ of the
//              requester's realm's land, or it is first on the leaderboard
//   threat     only when its land touches a House of the requester's realm:
//              +1 the border, +1 that realm holds 2x its realm's land,
//              +1 the requester is 1.5x stronger, +1 it is losing a war to them
//   placement  +1 when it is no contender but ranks in the top half
//
// It swears when threat + placement > cost + ambition (a tie refuses: pride).
// It leaves a realm it is sworn into when cost + ambition >= threat + placement
// + LEAVE_HYSTERESIS, so it doesn't swing back and forth each review.
import { SEASON_VICTORY_DIPLOMATIC_CONTROL_SHARE } from "@border-empires/game-domain";

/** Below this share of the world's land the merged realm is no Dominance threat: the AI swears as a junior. */
export const FEALTY_WEIGH_LAND_SHARE = 0.4;
/** From this share the cost of swearing is 2. */
export const FEALTY_HIGH_COST_LAND_SHARE = 0.55;
/** The AI is still a contender while its realm holds this share of the requester's realm's land. */
export const FEALTY_CONTENDER_LAND_RATIO = 0.75;
/** The requester's realm threatens the AI at this multiple of the AI's realm's land. */
export const FEALTY_THREAT_LAND_RATIO = 2;
/** The requester threatens the AI at this multiple of its strength. */
export const FEALTY_THREAT_STRENGTH_RATIO = 1.5;
/** Extra points the refusing side needs before an AI already sworn walks out. */
export const FEALTY_LEAVE_HYSTERESIS = 1;

/** Sizes the weighing reads, from the season leaderboard and the victory check's Dominance numbers. */
export type FealtyRealmSizes = {
  /** The merged realm's share of the world's land as Dominance counts it (Chancery V doubled). */
  mergedShare: number;
  /** Leaderboard tiles of the AI's own realm, and of the requester's realm (without the AI). */
  aiRealmTiles: number;
  requesterRealmTiles: number;
  /** The AI's place on the leaderboard (1 = first) and how many Houses are ranked. */
  aiRank: number;
  rankedCount: number;
  /** The AI's land touches a House of the requester's realm. */
  bordersRealm: boolean;
};

/** Sizes for a pair well short of Dominance: no weighing (tests and callers that know it). */
export const NO_DOMINANCE_RISK: FealtyRealmSizes = { mergedShare: 0, aiRealmTiles: 0, requesterRealmTiles: 0, aiRank: 1, rankedCount: 1, bordersRealm: false };

export type FealtyRefusalKind = "CONTENDER" | "CROWN" | "NO_THREAT" | "TOO_LITTLE_THREAT";

export type FealtySurvivalVerdict = {
  /** False when the AI won't be part of this realm. */
  swear: boolean;
  /** Set when it refuses: the factor that decided it, for the message. */
  refusal?: FealtyRefusalKind;
  /** The points behind it, for gateway events. */
  cost: number;
  ambition: number;
  threat: number;
  placement: number;
};

export const fealtyDominanceCost = (share: number): number =>
  share >= SEASON_VICTORY_DIPLOMATIC_CONTROL_SHARE ? 3 : share >= FEALTY_HIGH_COST_LAND_SHARE ? 2 : share >= FEALTY_WEIGH_LAND_SHARE ? 1 : 0;

const isContender = (sizes: FealtyRealmSizes): boolean =>
  sizes.aiRank === 1 || sizes.aiRealmTiles >= sizes.requesterRealmTiles * FEALTY_CONTENDER_LAND_RATIO - 1e-9;

export const weighFealtySurvival = (input: {
  sizes: FealtyRealmSizes;
  /** How many times stronger the AI is than the requester (aiToRequesterStrength); undefined: unknown, no point. */
  aiToRequesterStrength: number | undefined;
  /** The AI is losing a war to the requester. */
  aiLosingWar: boolean;
  /** Extra points refusing needs (FEALTY_LEAVE_HYSTERESIS when re-weighing a standing oath). */
  margin?: number;
}): FealtySurvivalVerdict => {
  const { sizes } = input;
  const cost = fealtyDominanceCost(sizes.mergedShare);
  if (cost === 0) return { swear: true, cost, ambition: 0, threat: 0, placement: 0 };
  const contender = isContender(sizes);
  const ambition = contender ? 2 : 0;
  const strength = input.aiToRequesterStrength;
  const threat = !sizes.bordersRealm
    ? 0
    : 1 +
      (sizes.requesterRealmTiles >= sizes.aiRealmTiles * FEALTY_THREAT_LAND_RATIO ? 1 : 0) +
      (strength !== undefined && strength > 0 && 1 / strength >= FEALTY_THREAT_STRENGTH_RATIO - 1e-9 ? 1 : 0) +
      (input.aiLosingWar ? 1 : 0);
  const placement = !contender && sizes.aiRank <= Math.ceil(sizes.rankedCount / 2) ? 1 : 0;
  const swear = threat + placement > cost + ambition - (input.margin ?? 0);
  if (swear) return { swear, cost, ambition, threat, placement };
  const refusal: FealtyRefusalKind = contender ? "CONTENDER" : cost === 3 ? "CROWN" : threat === 0 ? "NO_THREAT" : "TOO_LITTLE_THREAT";
  return { swear, refusal, cost, ambition, threat, placement };
};

/** Why the AI won't swear fealty to the requester. */
export const fealtyRefusalLine = (aiName: string, kind: FealtyRefusalKind): string => {
  switch (kind) {
    case "CONTENDER": return `${aiName} still means to win this Contest itself and won't swear fealty to a rival realm.`;
    case "CROWN": return `${aiName} won't swear fealty: its oath would hand your realm Diplomatic Dominance.`;
    case "NO_THREAT": return `${aiName} has nothing to fear from your realm and won't help it toward Diplomatic Dominance.`;
    case "TOO_LITTLE_THREAT": return `${aiName} doesn't fear your realm enough to help it toward Diplomatic Dominance.`;
  }
};

/** Why an AI sworn into the liege's realm gives notice to leave it. */
export const fealtyLeaveLine = (aiName: string, kind: FealtyRefusalKind): string => {
  const head = `${aiName} started a 24h notice to break its oath of fealty with you:`;
  switch (kind) {
    case "CONTENDER": return `${head} your realm nears Diplomatic Dominance and ${aiName} still means to win this Contest itself.`;
    case "CROWN": return `${head} your realm holds enough land for Diplomatic Dominance and ${aiName} won't hand you the crown.`;
    case "NO_THREAT":
    case "TOO_LITTLE_THREAT": return `${head} it no longer fears your realm enough to help it toward Diplomatic Dominance.`;
  }
};

/** The AI's place on the leaderboard by tiles (ties share the better place) and how many Houses are ranked. */
export const leaderboardPlace = (tiles: ReadonlyArray<{ id: string; tiles: number }>, aiPlayerId: string): { aiRank: number; rankedCount: number } => {
  const own = tiles.find((entry) => entry.id === aiPlayerId)?.tiles ?? 0;
  return { aiRank: 1 + tiles.filter((entry) => entry.id !== aiPlayerId && entry.tiles > own).length, rankedCount: Math.max(1, tiles.length) };
};
