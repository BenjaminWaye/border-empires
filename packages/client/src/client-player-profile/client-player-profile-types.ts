import type { AllianceFealty } from "@border-empires/shared";
import type { SectorCampaign } from "../client-galaxy-view/galaxy-sector-label.js";

// Season-scoped record of a truce a player broke -- see gateway's
// truceBreaksByPlayerId (social-state.ts). Backs the profile "oathbreaker"
// badge/list; lasts the whole season, unlike the 24h new-truce lockout.
// Split out of client-types.ts, which is already over the repo's 500-line
// file-size gate and may not grow further.
export type TruceBreakView = {
  targetPlayerId: string;
  targetPlayerName: string;
  brokenAt: number;
};

// Mirrors GalaxyPublicPlanetView/GalaxyOutpostView from the gateway's
// galaxy-routes.ts (GET /hq/galaxy/by-player/:playerId) -- only the fields
// the profile card actually renders. sectorNumber/campaign optional for the
// same not-yet-redeployed-gateway reason as client-galaxy-view's mirrors.
export type GalaxyHoldingsPlanetView = {
  seasonSequence: number;
  sectorNumber?: number;
  campaign?: SectorCampaign;
  objectiveName: string;
  specialization: string;
  planetName: string | null;
};

export type GalaxyHoldingsOutpostView = {
  seasonSequence: number;
  sectorNumber?: number;
  campaign?: SectorCampaign;
  specialization: string;
};

// Career trophy case: how many times this account has won each victory
// condition, historically (survives Defense Campaign ownership transfers,
// unlike the `planets` list above which shows current ownership only).
export type GalaxyTrophyView = {
  objectiveId: string;
  objectiveName: string;
  count: number;
};

export type GalaxyHoldingsView = {
  planets: GalaxyHoldingsPlanetView[];
  outposts: GalaxyHoldingsOutpostView[];
  trophyCase?: GalaxyTrophyView[];
};

// Subset of CareerStatsView from the gateway's career-routes.ts
// (GET /hq/career/by-player/:playerId) that the profile card renders --
// the route's own `seasons` breakdown isn't shown here yet.
export type CareerStatsView = {
  seasonsPlayed: number;
  bestRank: number | null;
  peakScore: number | null;
  peakTiles: number | null;
  /** Season-end ELO after the latest rated season; null before any. */
  rating: number | null;
  lastRatingDelta: number | null;
  peakRating: number | null;
};

export type SocialActiveTruceView = {
  otherPlayerId: string;
  otherPlayerName: string;
  endsAt: number;
};

// Mirrors PublicSocialView from the gateway's social-routes.ts
// (GET /hq/social/by-player/:playerId) -- current-season only, unlike
// CareerStatsView above, since alliances/truces don't carry across seasons.
// allies is IDs only; the profile card resolves names the same way it
// already does for the profiled player's own name, via playerNameForOwner.
export type SocialPublicView = {
  allies: string[];
  /** Each bond's recorded liege, keyed by the other House; absent from a gateway older than 2026-11-29. */
  allianceFealty?: Record<string, AllianceFealty>;
  activeTruces: SocialActiveTruceView[];
  truceBreaksThisSeason: TruceBreakView[];
};
