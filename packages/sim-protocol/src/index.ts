import { z } from "zod";
import { DurableCommandTypeSchema, type DurableCommandType } from "@border-empires/client-protocol";
import {
  ACCEPTANCE_RESOLUTION_COMMAND_TYPES as ACCEPTANCE_RESOLUTION_COMMAND_TYPES_UNTYPED,
  RECONNECT_COMMAND_TYPES as RECONNECT_COMMAND_TYPES_UNTYPED,
  RESTART_PARITY_COMMAND_TYPES as RESTART_PARITY_COMMAND_TYPES_UNTYPED
} from "./command-coverage-sets/command-coverage-sets.js";
import type {
  ScoreHistorySeries,
  SeasonGalaxyTierSnapshot,
  SeasonLifecycleStatus,
  SeasonStats,
  SeasonVictoryObjectiveSnapshot,
  SeasonWinnerSnapshot
} from "./season-state-types/season-state-types.js";

// DEV_QUEUE_*/WAYPOINT_* now live on DurableCommandTypeSchema itself (see
// @border-empires/client-protocol) now that the gateway forwards them like
// any other durable command -- no separate literals needed here.
const SimulationCommandTypeSchema = z.union([
  DurableCommandTypeSchema,
  z.literal("SYNC_ALLIANCE"),
  z.literal("SYNC_TRUCE"),
  // Gateway-issued: moves the coin a truce or alliance deal promised (runtime-diplomacy-settlement-command.ts).
  z.literal("SETTLE_DIPLOMACY_TERMS"),
  z.literal("CANCEL_RESOURCE_SUPPLY"),
  z.literal("WATCH_MUSTER"),
  z.literal("UNWATCH_MUSTER"),
  // Gateway-forwarded, never persisted: releases stranded frontier tiles in the chunk a player is viewing.
  z.literal("CHECK_STRANDED_REGION"),
  // Gateway-issued, never persisted: an AI envoy's short look at that House's border (ai-envoy.ts in shared).
  z.literal("AI_ENVOY_REVEAL")
]);

export const CommandEnvelopeSchema = z.object({
  commandId: z.string().min(1),
  sessionId: z.string().min(1),
  playerId: z.string().min(1),
  clientSeq: z.number().int().nonnegative(),
  issuedAt: z.number().int().nonnegative(),
  type: SimulationCommandTypeSchema,
  payloadJson: z.string()
});

export type CommandEnvelope = z.infer<typeof CommandEnvelopeSchema>;

export const DURABLE_COMMAND_TYPES = [...DurableCommandTypeSchema.options] as readonly DurableCommandType[];

export const RESTART_PARITY_COMMAND_TYPES = RESTART_PARITY_COMMAND_TYPES_UNTYPED as readonly DurableCommandType[];
export const ACCEPTANCE_RESOLUTION_COMMAND_TYPES = ACCEPTANCE_RESOLUTION_COMMAND_TYPES_UNTYPED as readonly DurableCommandType[];
export const RECONNECT_COMMAND_TYPES = RECONNECT_COMMAND_TYPES_UNTYPED as readonly DurableCommandType[];

export type StrategicResourceKey = "FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE";
export type FrontierCombatActionType = "ATTACK" | "EXPAND";
export type ManpowerBreakdownLine = {
  label: string;
  amount: number;
  note?: string;
};

export type ManpowerBreakdown = {
  cap: ManpowerBreakdownLine[];
  regen: ManpowerBreakdownLine[];
  /** Towns above Town tier and the biota they receive (frontier-resource-effects.ts), in allocation order (held longest first; client-town-biota-forecast.ts relies on it); omitted when none. */
  biotaTowns?: BiotaTownStatus[];
};

export type BiotaTownStatus = {
  tileKey: string;
  received: number;
  needed: number;
  /** Highest tier whose biota need is fully met (label only; output scales with received/needed, biota-town-output.ts). */
  manpowerTier: "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS";
  /** Slots of `received` covered by the town's own Vivaria (omitted when none). */
  local?: number;
  /** Short towns: the empire manpower cap a full supply would add (its Ancillary Depots and Allied Levies included). */
  missingCap?: number;
  /** Short towns: the Coin/min a full supply would add to the town's own Coin figure (focus and buildings included). */
  missingGoldPerMinute?: number;
};

export type FrontierCombatResultChange = {
  x: number;
  y: number;
  ownerId?: string;
  ownershipState?: "FRONTIER" | "SETTLED" | "BARBARIAN";
};

export type LockedFrontierCombatResult = {
  wardRechargesAt?: number;
  attackType: FrontierCombatActionType;
  attackerWon: boolean;
  winnerId?: string;
  defenderOwnerId?: string;
  origin: { x: number; y: number };
  target: { x: number; y: number };
  changes: FrontierCombatResultChange[];
  pointsDelta: number;
  manpowerDelta: number;
  pillagedGold: number;
  pillagedShare: number;
  pillagedStrategic: Partial<Record<StrategicResourceKey, number>>;
  atkEff: number;
  defEff: number;
  winChance: number;
  levelDelta: number;
  /** A human's battle between regiments, worked out at launch: both sides' strength at the start and after each round (regimentBattleCourse). */
  battleCourse?: Array<[attacker: number, defender: number]>;
};

export type LeaderboardOverallEntry = {
  id: string;
  name: string;
  tiles: number;
  incomePerMinute: number;
  techs: number;
  manpowerCap: number;
  /** Trained regiments outside forts (the ones its Coin pays for); absent with none, or while regiments are off. */
  regiments?: number;
  score: number; rank: number;
};

export type LeaderboardMetricEntry = {
  id: string;
  name: string;
  value: number;
  rank: number;
};

export * from "./season-state-types/season-state-types.js";

export type WorldStatusSnapshot = {
  leaderboard: {
    overall: LeaderboardOverallEntry[];
    selfOverall?: LeaderboardOverallEntry;
    selfByTiles?: LeaderboardMetricEntry;
    selfByIncome?: LeaderboardMetricEntry;
    selfByTechs?: LeaderboardMetricEntry;
    byTiles: LeaderboardMetricEntry[];
    byIncome: LeaderboardMetricEntry[];
    byTechs: LeaderboardMetricEntry[];
  };
  seasonVictory: SeasonVictoryObjectiveSnapshot[];
  seasonWinner?: SeasonWinnerSnapshot;
  acceptLatencyP95Ms?: number;
};

export type CurrentSeasonSummary = {
  season: string;
  seasonId: string;
  seasonSequence: number;
  status: SeasonLifecycleStatus;
  startedAt: number;
  endedAt?: number;
  worldSeed: number;
  /** See SimulationSeasonState.worldWidth/worldHeight; absent = unknown. */
  worldWidth?: number;
  worldHeight?: number;
  rulesetId: string;
  seasonWinner?: SeasonWinnerSnapshot;
  seasonGalaxyTiers?: SeasonGalaxyTierSnapshot[];
  seasonHouseCharges?: import("@border-empires/shared").SeasonHouseChargesSnapshot[];
  seasonAwards?: import("@border-empires/shared").SeasonAward[];
  leaderboard: WorldStatusSnapshot["leaderboard"];
  overall: LeaderboardOverallEntry[];
  byTiles: LeaderboardMetricEntry[];
  byIncome: LeaderboardMetricEntry[];
  byTechs: LeaderboardMetricEntry[];
  seasonVictory: SeasonVictoryObjectiveSnapshot[];
  onlinePlayers: number;
  /**
   * Active seasons only: whether a new House could land on a viable site now
   * (landing-site-probe.ts, cached about a minute). False makes the Sector
   * board show the sector as full. Absent = unknown.
   */
  landingSiteAvailable?: boolean;
  totalPlayers: number;
  townCount: number;
  /** LAND tiles in the world (the Diplomatic Dominance denominator); absent from summaries saved before it existed. */
  landTileCount?: number;
  /**
   * Each competitive player's Diplomatic Dominance tiles: controlled (SETTLED +
   * FRONTIER) tiles times its diplomatic weight, as the victory check counts
   * them. Absent from summaries saved before it existed.
   */
  dominanceTilesByPlayerId?: Record<string, number>;
  updatedAt: number;
  seasonStats?: SeasonStats;
  // Score-history samples for the current season (see score-history-sampler.ts).
  // Persisted with the summary and re-seeded into the sampler on boot, so do
  // not strip it as ephemeral. Once the season ends the authoritative copy
  // lives on seasonWinner.scoreHistory; never sent in GLOBAL_STATUS_UPDATE.
  scoreHistory?: ScoreHistorySeries[];
  defenseCampaignTargetSeasonId?: string;
  /**
   * Gateway-side only: the contest's Sector number, as the main gateway stored
   * it (apps/realtime-gateway/src/sector-numbering/). The simulation never sets it.
   */
  sectorNumber?: number;
};

export type SeasonArchiveRow = {
  seasonId: string;
  seasonSequence: number;
  endedAt: number;
  updatedAt: number;
  winner?: SeasonWinnerSnapshot;
  galaxyTiers?: SeasonGalaxyTierSnapshot[];
  houseCharges?: import("@border-empires/shared").SeasonHouseChargesSnapshot[];
  /** Never Gave Up / Comeback Kid; absent for seasons crowned before awards existed and for seasons with no crowned winner. */
  awards?: import("@border-empires/shared").SeasonAward[];
  mostTerritory: Array<{ playerId: string; playerName: string; value: number }>;
  mostPoints: Array<{ playerId: string; playerName: string; value: number }>;
  longestSurvivalMs: Array<{ playerId: string; playerName: string; value: number }>;
  replayEvents: Array<Record<string, unknown>>;
  defenseCampaignTargetSeasonId?: string;
  seasonStats?: SeasonStats;
  // Full final leaderboard and victory-path dials, so the client can reopen
  // the season-end recap after the next contest has started. Absent on rows
  // archived before these existed; the simulation backfills finalStandings
  // for the newest archive from season participation rows on read.
  finalStandings?: SeasonArchiveStanding[];
  seasonVictory?: SeasonVictoryObjectiveSnapshot[];
  /**
   * Gateway-side only: the contest's Sector number, as the main gateway stored
   * it (apps/realtime-gateway/src/sector-numbering/). The simulation never sets it.
   */
  sectorNumber?: number;
};

// GET /seasons/last-recap (gateway): the newest archive without its replay
// log, backing the client's reopenable "Last Contest Recap" overlay.
export type SeasonArchiveRecap = Omit<SeasonArchiveRow, "replayEvents">;
export type LastContestRecapResponse = { ok: true; recap: SeasonArchiveRecap | null } | { ok: false; error: string };

export type SeasonArchiveStanding = Pick<LeaderboardOverallEntry, "id" | "name" | "rank" | "score" | "tiles" | "incomePerMinute" | "techs">;

// One player's full-leaderboard snapshot (not top-N truncated, unlike
// SeasonArchiveRow's mostPoints/mostTerritory) at the end of a season they
// played -- backs career stats (seasons played, best rank) on the player
// profile. See season-participation-store.ts (apps/simulation).
export type SeasonParticipationRow = {
  seasonId: string;
  seasonSequence: number;
  playerId: string;
  playerName: string;
  rank: number;
  score: number;
  tiles: number;
  incomePerMinute: number;
  techs: number;
  endedAt: number;
  // Season-end ELO (apps/simulation/src/season-elo): rating going into and
  // coming out of this season, from the player's final rank vs. everyone
  // else's. Optional on the wire for rows written before ratings existed.
  ratingBefore?: number;
  ratingAfter?: number;
};

// Moved to simulation-event.ts (this file is already over the file-line cap).
export type { SimulationEvent, CombatBroadcastPayload, BattleWarGear } from "./simulation-event.js";

// Galactic meta-layer: victory-path -> planet specialization mapping (§3 of
// docs/galactic-campaign-design.md). Kept in its own module, same reason.
export type { GalaxySpecialization } from "./galaxy-specialization.js";
export { GALAXY_SPECIALIZATION_NAME, specializationForVictoryPath } from "./galaxy-specialization.js";

export type { PlayerSubscriptionDock, PlayerSubscriptionSnapshot, RememberedTileWire } from "./player-subscription-snapshot-types.js";

export type StartNextSeasonResponse = {
  ok: boolean;
  seasonId: string;
};

export const SIMULATION_PROTO_PATH = new URL("./simulation.proto", import.meta.url);

export * from "./snapshot-diagnostics/snapshot-diagnostics.js";
export * from "./subscription-snapshot-merge/subscription-snapshot-merge.js";
export * from "./admin-diagnostics-types.js";
export * from "./reconnect-passthrough-fields/reconnect-passthrough-fields.js";
export * from "./tile-overlay-fields/tile-overlay-fields.js";

export * from "./afc-combat-facts.js";

export * from "./relic-combat-facts.js";

export * from "./diplomacy-settlement-payload.js";

export * from "./command-sequence.js";
