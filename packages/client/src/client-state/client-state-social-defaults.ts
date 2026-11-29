import type { AllianceFealty } from "@border-empires/shared";
import type {
  ActiveAllianceBreakView,
  ActiveTruceView,
  RecentAllianceBreakView
} from "../client-types.js";
import type { CareerStatsView, GalaxyHoldingsView, SocialPublicView, TruceBreakView } from "../client-player-profile/client-player-profile-types.js";
import type { HouseChargeCardView } from "../client-house-charges/client-house-charge-cards.js";
import { createInitialHouseThreadState } from "../client-house-threads/client-house-thread-state.js";

/**
 * Alliance/truce/profile client state, extracted out of client-state.ts
 * (already at the file-line cap) so new fields don't grow that file.
 * truceBreaksThisSeason is own-player-only for now -- the server's
 * SocialSnapshot is per-viewer, so other players' truce-break history isn't
 * available yet (see client-player-profile.ts).
 */
export const createInitialSocialState = () => ({
  allies: [] as string[],
  // Each ally's recorded fealty, keyed by ally id (gateway allianceFealty; client-fealty-recorded.ts).
  allianceFealty: {} as Record<string, AllianceFealty>,
  activeAllianceBreaks: [] as ActiveAllianceBreakView[],
  recentAllianceBreaks: [] as RecentAllianceBreakView[],
  activeTruces: [] as ActiveTruceView[],
  truceBreaksThisSeason: [] as TruceBreakView[],
  // Players whose territory this client has seen this season -- the only
  // empires the Diplomacy list shows as met. See client-met-players.ts.
  metPlayerIds: new Set<string>(),
  metPlayersScannedRevision: -1,
  // "<me>|<seasonId>" whose saved met set is loaded, and the set size last saved (-1: not yet).
  metPlayersLoadedFor: "",
  metPlayersSavedCount: -1,
  // Set by a tile's Diplomacy action; the v2 HUD opens that empire's deal on its next frame and clears it.
  requestedDiplomacyTargetId: undefined as string | undefined,
  activePlayerProfileId: undefined as string | undefined,
  // Minimap's Diplomacy overlay: tints other empires' land by stance. See client-diplomacy-overlay.ts.
  showDiplomacyOverlay: false,
  // Minimap's Resources lens: hides territory and paints resource tiles in their colour. See client-resource-lens.ts.
  showResourceOverlay: false,
  // "loading" while a GET /hq/galaxy/by-player/:playerId fetch is in flight;
  // absent key means not yet fetched for that player this session.
  galaxyHoldingsByPlayerId: new Map<string, GalaxyHoldingsView | "loading">(),
  // Same lifecycle/caching semantics as galaxyHoldingsByPlayerId above, for
  // GET /hq/career/by-player/:playerId.
  careerStatsByPlayerId: new Map<string, CareerStatsView | "loading">(),
  // Same lifecycle/caching semantics, for GET /hq/house-charges/cards/by-player/:playerId.
  houseChargeCardsByPlayerId: new Map<string, HouseChargeCardView[] | "loading">(),
  // Same lifecycle/caching semantics as galaxyHoldingsByPlayerId above, for
  // GET /hq/social/by-player/:playerId (current-season allies/truces).
  socialViewByPlayerId: new Map<string, SocialPublicView | "loading">(),
  // Per-House message threads: unread counts, activity and opened threads (client-house-threads/).
  ...createInitialHouseThreadState()
});
