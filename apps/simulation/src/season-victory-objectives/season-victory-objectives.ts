import type { SimulationRuntime } from "../runtime/runtime.js";
import { diplomaticDominanceWeight } from "../season-summary/season-summary-dominance-sizes.js";
import { economicHegemonyIncomeShareFor, type ResourceType, type SeasonVictoryPathId } from "@border-empires/shared";
import {
  SEASON_VICTORY_DIPLOMATIC_CONTROL_SHARE,
  SEASON_VICTORY_ECONOMY_INCOME_SHARE,
  SEASON_VICTORY_MARITIME_DOCK_SHARE,
  SEASON_VICTORY_MARITIME_MIN_DOCKS,
  SEASON_VICTORY_RESOURCE_MONOPOLY_SHARE,
  SEASON_VICTORY_TOWN_CONTROL_SHARE,
  VICTORY_PRESSURE_DEFS,
  createVictoryResourceTally,
  economicHegemonyProgress,
  economicHegemonyShareLabel,
  economicHegemonyStanding,
  economicHegemonyThresholdLabel,
  totalEconomicIncomePerMinute,
  diplomaticDominanceProgressLabel,
  diplomaticDominanceThresholdLabel,
  maritimeSupremacyProgressLabel,
  maritimeSupremacyThresholdLabel,
  resourceMonopolyConditionMet,
  resourceMonopolyLeader,
  resourceMonopolyProgressLabel,
  resourceMonopolyThresholdLabel,
  tallyVictoryResourceTile
} from "@border-empires/game-domain";
import type { LeaderboardOverallEntry, SeasonVictoryObjectiveSnapshot } from "@border-empires/sim-protocol";
import { objectiveSelfProgress, objectiveSelfProgressLabel } from "./season-victory-self-progress.js";
import { MAX_SEASON_VICTORY_CONTENDERS, withContenders } from "./season-victory-contenders.js";
import { diplomaticDominanceLeader } from "./diplomatic-dominance-leader.js";
import { revealResourceCategoryForTech } from "../tech-domain-bridge/tech-domain-bridge.js";

type RuntimeState = ReturnType<SimulationRuntime["exportState"]>;
type WorldTile = RuntimeState["tiles"][number];

export type VictoryMetrics = {
  towns: number;
  settledTiles: number;
  controlledTiles: number;
  diplomaticWeight?: number;
  dockTiles: number;
  incomePerMinute: number;
  name: string;
};

export const allianceBlocForPlayer = (
  playerId: string,
  playerAlliesById: ReadonlyMap<string, ReadonlySet<string>>,
  competitivePlayerIds: ReadonlySet<string>
): Set<string> => {
  const bloc = new Set<string>([playerId]);
  const queue = [playerId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const allyId of playerAlliesById.get(current) ?? []) {
      if (!competitivePlayerIds.has(allyId) || bloc.has(allyId)) continue;
      if (!(playerAlliesById.get(allyId)?.has(current) ?? false)) continue;
      bloc.add(allyId);
      queue.push(allyId);
    }
  }
  return bloc;
};

const economicHegemonyDef = VICTORY_PRESSURE_DEFS.find((def) => def.id === "ECONOMIC_HEGEMONY")!;

// Progress fractions (§3's Outpost/Stipend tiering) are always clamped to
// 0..1 — a leader who has already cleared a threshold reports 1, never a
// value that overshoots it.
export const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

// Derives the Economic Hegemony objective purely from the leaderboard's live
// incomePerMinute figures — no tile scan required. This is the single source
// of truth: both the full computeSeasonVictory() pass (5-min cadence) and the
// per-tick global-status broadcast (see simulation-service.ts) call this same
// function so the leaderboard's "Overall" income and the Economic Hegemony
// pressure card never disagree for the same player. The leader wins by holding
// SEASON_VICTORY_ECONOMY_INCOME_SHARE of every competitive player's gross income.
export const buildEconomicHegemonyObjective = (
  leaderboardOverall: LeaderboardOverallEntry[],
  domainIdsFor: (playerId: string) => Iterable<string> | undefined = () => undefined
): SeasonVictoryObjectiveSnapshot => {
  const standing = economicHegemonyStanding(leaderboardOverall, (playerId) =>
    economicHegemonyRequiredShareFor(playerId, domainIdsFor)
  );
  const { leaderPlayerId, leaderIncomePerMinute: leaderValue, totalIncomePerMinute, conditionMet } = standing;
  const objective: SeasonVictoryObjectiveSnapshot = {
    id: "ECONOMIC_HEGEMONY",
    name: economicHegemonyDef.name,
    description: economicHegemonyDef.description,
    leaderName: standing.leaderName,
    progressLabel: economicHegemonyShareLabel(leaderValue, totalIncomePerMinute),
    thresholdLabel: economicHegemonyThresholdLabel(standing.requiredShare),
    holdDurationSeconds: economicHegemonyDef.holdDurationSeconds,
    statusLabel: conditionMet ? "Threshold met" : leaderValue > 0 ? "Pressure building" : "No contender",
    conditionMet,
    progress: standing.progress
  };
  if (leaderPlayerId) objective.leaderPlayerId = leaderPlayerId;
  // Runners-up are on the leader's scale: their own share of world income over the share they need.
  const contenders = leaderPlayerId && leaderValue > 0
    ? standing.ranked
      .slice(1, 1 + MAX_SEASON_VICTORY_CONTENDERS)
      .filter((entry) => entry.incomePerMinute > 0)
      .map((entry) => ({
        playerId: entry.id,
        name: entry.name,
        progress: economicHegemonyProgress(entry.incomePerMinute, totalIncomePerMinute, economicHegemonyRequiredShareFor(entry.id, domainIdsFor), leaderValue)
      }))
    : [];
  if (contenders.length > 0) objective.contenders = contenders;
  return objective;
};

/** Share of world income `playerId` needs: Metropolitan Concession lowers it for its holder. */
export const economicHegemonyRequiredShareFor = (
  playerId: string | undefined,
  domainIdsFor: (playerId: string) => Iterable<string> | undefined
): number =>
  playerId
    ? economicHegemonyIncomeShareFor(domainIdsFor(playerId), SEASON_VICTORY_ECONOMY_INCOME_SHARE)
    : SEASON_VICTORY_ECONOMY_INCOME_SHARE;

// Formats a live self-progress label for Economic Hegemony from a player's own
// incomePerMinute and the world total — same format as buildEconomicHegemonyObjective's
// progressLabel, so the two always agree.
export const economicHegemonySelfProgressLabel = (incomePerMinute: number, totalIncomePerMinute: number): string =>
  economicHegemonyShareLabel(incomePerMinute, totalIncomePerMinute);

// The cached summary is recomputed about every 5 minutes, and not at all once a winner is
// crowned. Clients restart their countdown from each broadcast, so send the true remaining
// time, and no hold at all once the season is decided. Call once per broadcast tick.
export const seasonVictoryWithCurrentHolds = (
  objectives: readonly SeasonVictoryObjectiveSnapshot[],
  now: number,
  seasonDecided: boolean
): SeasonVictoryObjectiveSnapshot[] =>
  objectives.map((objective) => {
    if (seasonDecided) {
      const decided = { ...objective };
      delete decided.holdRemainingSeconds;
      delete decided.holdEndsAt;
      return decided;
    }
    return typeof objective.holdEndsAt === "number"
      ? { ...objective, holdRemainingSeconds: Math.max(0, Math.ceil((objective.holdEndsAt - now) / 1_000)) }
      : objective;
  });

// The live objective is rebuilt from the leaderboard and knows nothing about holds; those come
// from updateSeasonVictoryTrackers via the cached summary. Keep the hold only while the same
// leader still meets the condition, since the tracker restarts it for anyone else.
const withTrackedHold = (
  live: SeasonVictoryObjectiveSnapshot,
  cached: SeasonVictoryObjectiveSnapshot
): SeasonVictoryObjectiveSnapshot =>
  live.conditionMet && live.leaderPlayerId === cached.leaderPlayerId && typeof cached.holdRemainingSeconds === "number"
    ? { ...live, holdRemainingSeconds: cached.holdRemainingSeconds, statusLabel: cached.statusLabel }
    : live;

// Refreshes the ECONOMIC_HEGEMONY entry of an otherwise-cached seasonVictory array with
// the already-computed live objective, and refreshes/overrides that one player's
// self-progress label to match. Callers must compute `liveEconomicHegemony` via
// buildEconomicHegemonyObjective() ONCE per broadcast tick (it sorts the leaderboard) and
// pass the same instance in for every subscribed player — do not call it per player here.
// See performGlobalStatusBroadcast in simulation-service.ts.
export const seasonVictoryForBroadcast = (
  cachedObjectives: SeasonVictoryObjectiveSnapshot[],
  cachedSelfProgressLabels: Map<SeasonVictoryPathId, string> | undefined,
  liveEconomicHegemony: SeasonVictoryObjectiveSnapshot,
  playerId: string,
  playerEconomy: { incomePerMinute: number; worldIncomePerMinute: number } | undefined,
  cachedSelfProgressValues?: Map<SeasonVictoryPathId, number>
): SeasonVictoryObjectiveSnapshot[] => {
  const objectives = cachedObjectives.map((objective) =>
    objective.id === "ECONOMIC_HEGEMONY" ? withTrackedHold(liveEconomicHegemony, objective) : objective
  );
  const selfProgressLabels =
    liveEconomicHegemony.leaderPlayerId !== playerId && playerEconomy
      ? new Map(cachedSelfProgressLabels).set(
        "ECONOMIC_HEGEMONY",
        economicHegemonySelfProgressLabel(playerEconomy.incomePerMinute, playerEconomy.worldIncomePerMinute)
      )
      : cachedSelfProgressLabels;
  return mergeSelfProgress(objectives, selfProgressLabels, cachedSelfProgressValues);
};

type SeasonVictoryContext = {
  competitivePlayerIds: Set<string>;
  playerAlliesById: Map<string, ReadonlySet<string>>;
  /** Allies each player swore fealty to (DomainPlayer.lieges): who tops a realm. */
  playerLiegesById: Map<string, ReadonlySet<string>>;
  metricsByPlayerId: Map<string, VictoryMetrics>;
  totalResourceCounts: Record<ResourceType, number>;
  ownedResourceCountsByPlayerId: Map<string, Record<ResourceType, number>>;
  townTarget: number;
  maritimeDockTarget: number;
  diplomaticControlTarget: number;
};

// Single O(n_tiles) pass shared by every objective + every player's self-progress
// label below — callers must not re-scan tiles per player (see computeSeasonVictory).
const buildSeasonVictoryContext = (
  worldTiles: WorldTile[],
  leaderboardOverall: LeaderboardOverallEntry[],
  players: RuntimeState["players"]
): SeasonVictoryContext => {
  const competitivePlayerIds = new Set(leaderboardOverall.map((entry) => entry.id));
  const playerAlliesById = new Map<string, ReadonlySet<string>>();
  const playerLiegesById = new Map<string, ReadonlySet<string>>();
  const techIdsByPlayerId = new Map<string, readonly string[]>();
  for (const player of players) {
    if (!competitivePlayerIds.has(player.id)) continue;
    playerAlliesById.set(player.id, new Set(player.allies ?? []));
    playerLiegesById.set(player.id, new Set(player.lieges ?? []));
    techIdsByPlayerId.set(player.id, player.techIds ?? []);
  }
  const townCountByPlayerId = new Map<string, number>();
  const settledCountByPlayerId = new Map<string, number>();
  const controlledCountByPlayerId = new Map<string, number>();
  const dockCountByPlayerId = new Map<string, number>();
  const metricsByPlayerId = new Map<string, VictoryMetrics>();
  const diplomaticWeightByPlayerId = new Map(players.map(player => [player.id, diplomaticDominanceWeight(player.domainIds)]));
  const resourceTally = createVictoryResourceTally();

  for (const tile of worldTiles) {
    if (tile.ownerId && tile.ownershipState === "SETTLED" && tile.townType && competitivePlayerIds.has(tile.ownerId)) {
      townCountByPlayerId.set(tile.ownerId, (townCountByPlayerId.get(tile.ownerId) ?? 0) + 1);
    }
    if (
      tile.ownerId &&
      (tile.ownershipState === "SETTLED" || tile.ownershipState === "FRONTIER") &&
      competitivePlayerIds.has(tile.ownerId)
    ) {
      controlledCountByPlayerId.set(tile.ownerId, (controlledCountByPlayerId.get(tile.ownerId) ?? 0) + 1);
    }
    if (tile.ownerId && tile.ownershipState === "SETTLED" && competitivePlayerIds.has(tile.ownerId)) {
      settledCountByPlayerId.set(tile.ownerId, (settledCountByPlayerId.get(tile.ownerId) ?? 0) + 1);
      if (tile.dockId) dockCountByPlayerId.set(tile.ownerId, (dockCountByPlayerId.get(tile.ownerId) ?? 0) + 1);
    }
    // Settled + revealed only (see tallyVictoryResourceTile); techIdsByPlayerId
    // only holds competitive players, so other owners count toward totals only.
    const ownerTechIds = tile.ownerId ? techIdsByPlayerId.get(tile.ownerId) : undefined;
    tallyVictoryResourceTile(resourceTally, tile, ownerTechIds, revealResourceCategoryForTech);
  }

  for (const entry of leaderboardOverall) {
    metricsByPlayerId.set(entry.id, {
      diplomaticWeight: diplomaticWeightByPlayerId.get(entry.id) ?? 1,
      towns: townCountByPlayerId.get(entry.id) ?? 0,
      settledTiles: settledCountByPlayerId.get(entry.id) ?? 0,
      controlledTiles: controlledCountByPlayerId.get(entry.id) ?? 0,
      dockTiles: dockCountByPlayerId.get(entry.id) ?? 0,
      incomePerMinute: entry.incomePerMinute,
      name: entry.name
    });
  }

  const totalTownCount = Math.max(1, worldTiles.filter((tile) => Boolean(tile.townJson || tile.townType || tile.townName)).length);
  const townTarget = Math.max(1, Math.ceil(totalTownCount * SEASON_VICTORY_TOWN_CONTROL_SHARE));
  const totalLandTiles = Math.max(1, worldTiles.filter((tile) => tile.terrain === "LAND").length);
  const totalDocks = Math.max(1, worldTiles.filter((tile) => Boolean(tile.dockId)).length);
  const maritimeDockTarget = Math.max(SEASON_VICTORY_MARITIME_MIN_DOCKS, Math.ceil(totalDocks * SEASON_VICTORY_MARITIME_DOCK_SHARE));
  const diplomaticControlTarget = Math.max(1, Math.ceil(totalLandTiles * SEASON_VICTORY_DIPLOMATIC_CONTROL_SHARE));

  return {
    competitivePlayerIds,
    playerAlliesById,
    playerLiegesById,
    metricsByPlayerId,
    totalResourceCounts: resourceTally.totalResourceCounts,
    ownedResourceCountsByPlayerId: resourceTally.ownedResourceCountsByPlayerId,
    townTarget,
    maritimeDockTarget,
    diplomaticControlTarget
  };
};

type SeasonVictoryComputation = {
  objectives: SeasonVictoryObjectiveSnapshot[];
  /** Every competitive player's own progress on every objective they don't lead. */
  selfProgressLabelsByPlayerId: Map<string, Map<SeasonVictoryPathId, string>>;
  /** Numeric companion to selfProgressLabelsByPlayerId (0..1 fractions), for
   *  every objective a player doesn't lead. A player's progress on an
   *  objective they DO lead is `objectives.find(o => o.id === ...).progress`
   *  instead — this map only covers the non-leader case, same as the labels
   *  map above. Used by the galactic meta-layer's Outpost/Stipend tiering. */
  selfProgressByPlayerId: Map<string, Map<SeasonVictoryPathId, number>>;
  /** Towns Town Control needs; the broadcast re-labels it from live town counts (season-victory-live-towns.ts). */
  townTarget: number;
};

// Computes base objectives AND every player's self-progress label from one
// buildSeasonVictoryContext() tile scan. Do not add a second scan elsewhere
// to get per-player labels — merge from selfProgressLabelsByPlayerId instead.
export const computeSeasonVictory = (
  worldTiles: WorldTile[],
  leaderboardOverall: LeaderboardOverallEntry[],
  players: RuntimeState["players"]
): SeasonVictoryComputation => {
  const ctx = buildSeasonVictoryContext(worldTiles, leaderboardOverall, players);
  const worldIncomePerMinute = totalEconomicIncomePerMinute(leaderboardOverall);
  const domainIdsByPlayerId = new Map(players.map((player) => [player.id, player.domainIds] as const));
  const domainIdsFor = (playerId: string): Iterable<string> | undefined => domainIdsByPlayerId.get(playerId);

  const economicLeaderIncomePerMinute = leaderboardOverall.reduce((best, entry) => Math.max(best, entry.incomePerMinute), 0);

  const objectives = VICTORY_PRESSURE_DEFS.map((def) => {
    if (def.id === "ECONOMIC_HEGEMONY") return buildEconomicHegemonyObjective(leaderboardOverall, domainIdsFor);

    let leaderPlayerId: string | undefined;
    let leaderName = "No leader";
    let leaderValue = 0;
    let progressLabel = "";
    let thresholdLabel = "";
    let conditionMet = false;
    let progress = 0;

    if (def.id === "TOWN_CONTROL") {
      const ranked = [...ctx.metricsByPlayerId.entries()].sort((a, b) => (b[1].towns - a[1].towns) || a[0].localeCompare(b[0]));
      leaderPlayerId = ranked[0]?.[0];
      leaderValue = ranked[0]?.[1].towns ?? 0;
      leaderName = ranked[0]?.[1].name ?? "No leader";
      progressLabel = `${leaderValue}/${ctx.townTarget} towns`;
      thresholdLabel = `Need ${ctx.townTarget} towns`;
      conditionMet = Boolean(leaderPlayerId && leaderValue >= ctx.townTarget);
      progress = clamp01(leaderValue / ctx.townTarget); // townTarget is always >= 1 (Math.max floor in buildSeasonVictoryContext)
    } else if (def.id === "RESOURCE_MONOPOLY") {
      const monopoly = resourceMonopolyLeader(ctx.ownedResourceCountsByPlayerId, ctx.totalResourceCounts);
      leaderPlayerId = monopoly.leaderPlayerId;
      leaderValue = monopoly.bestOwned;
      leaderName = leaderPlayerId ? (ctx.metricsByPlayerId.get(leaderPlayerId)?.name ?? leaderPlayerId) : "No leader";
      progressLabel = resourceMonopolyProgressLabel(monopoly);
      thresholdLabel = resourceMonopolyThresholdLabel(SEASON_VICTORY_RESOURCE_MONOPOLY_SHARE);
      conditionMet = resourceMonopolyConditionMet(monopoly, SEASON_VICTORY_RESOURCE_MONOPOLY_SHARE);
      progress = clamp01(
        SEASON_VICTORY_RESOURCE_MONOPOLY_SHARE > 0 ? monopoly.bestShare / SEASON_VICTORY_RESOURCE_MONOPOLY_SHARE : 0
      );
    } else if (def.id === "MARITIME_SUPREMACY") {
      const ranked = [...ctx.metricsByPlayerId.entries()].sort((a, b) => (b[1].dockTiles - a[1].dockTiles) || a[0].localeCompare(b[0]));
      leaderPlayerId = ranked[0]?.[0];
      leaderValue = ranked[0]?.[1].dockTiles ?? 0;
      leaderName = ranked[0]?.[1].name ?? "No leader";
      progressLabel = maritimeSupremacyProgressLabel(leaderValue, ctx.maritimeDockTarget);
      thresholdLabel = maritimeSupremacyThresholdLabel(SEASON_VICTORY_MARITIME_DOCK_SHARE, ctx.maritimeDockTarget);
      conditionMet = Boolean(leaderPlayerId && leaderValue >= ctx.maritimeDockTarget);
      progress = clamp01(leaderValue / ctx.maritimeDockTarget); // always >= SEASON_VICTORY_MARITIME_MIN_DOCKS (Math.max floor)
    } else {
      const diplomatic = diplomaticDominanceLeader(ctx.metricsByPlayerId, ctx.playerAlliesById, ctx.playerLiegesById, ctx.competitivePlayerIds);
      leaderPlayerId = diplomatic.leaderPlayerId;
      leaderValue = diplomatic.blocControlledTiles;
      leaderName = leaderPlayerId ? (ctx.metricsByPlayerId.get(leaderPlayerId)?.name ?? leaderPlayerId) : "No leader";
      progressLabel = diplomaticDominanceProgressLabel({
        blocControlledTiles: diplomatic.blocControlledTiles,
        targetTiles: ctx.diplomaticControlTarget,
        leaderControlledTiles: diplomatic.leaderControlledTiles,
        blocMemberCount: diplomatic.blocMemberCount
      });
      thresholdLabel = diplomaticDominanceThresholdLabel(SEASON_VICTORY_DIPLOMATIC_CONTROL_SHARE, ctx.diplomaticControlTarget);
      conditionMet = Boolean(leaderPlayerId && diplomatic.blocControlledTiles >= ctx.diplomaticControlTarget);
      progress = clamp01(diplomatic.blocControlledTiles / ctx.diplomaticControlTarget); // always >= 1 (Math.max floor)
    }

    const objective: SeasonVictoryObjectiveSnapshot = {
      id: def.id,
      name: def.name,
      description: def.description,
      leaderName,
      progressLabel,
      thresholdLabel,
      holdDurationSeconds: def.holdDurationSeconds,
      statusLabel: conditionMet ? "Threshold met" : leaderValue > 0 ? "Pressure building" : "No contender",
      conditionMet,
      progress
    };
    if (leaderPlayerId) objective.leaderPlayerId = leaderPlayerId;
    return objective;
  });

  const selfProgressLabelsByPlayerId = new Map<string, Map<SeasonVictoryPathId, string>>();
  const selfProgressByPlayerId = new Map<string, Map<SeasonVictoryPathId, number>>();
  for (const pid of ctx.competitivePlayerIds) {
    const labels = new Map<SeasonVictoryPathId, string>();
    const progresses = new Map<SeasonVictoryPathId, number>();
    for (const objective of objectives) {
      if (objective.leaderPlayerId === pid) continue;
      const label = objectiveSelfProgressLabel(
        objective.id,
        pid,
        ctx.metricsByPlayerId,
        ctx.townTarget,
        ctx.maritimeDockTarget,
        ctx.diplomaticControlTarget,
        ctx.totalResourceCounts,
        ctx.ownedResourceCountsByPlayerId,
        ctx.playerAlliesById,
        ctx.competitivePlayerIds,
        worldIncomePerMinute
      );
      if (label) labels.set(objective.id, label);
      progresses.set(
        objective.id,
        objectiveSelfProgress(
          objective.id,
          pid,
          ctx.metricsByPlayerId,
          ctx.townTarget,
          ctx.maritimeDockTarget,
          ctx.diplomaticControlTarget,
          ctx.totalResourceCounts,
          ctx.ownedResourceCountsByPlayerId,
          ctx.playerAlliesById,
          ctx.competitivePlayerIds,
          { worldIncomePerMinute, requiredShare: economicHegemonyRequiredShareFor(pid, domainIdsFor), leaderIncomePerMinute: economicLeaderIncomePerMinute }
        )
      );
    }
    if (labels.size > 0) selfProgressLabelsByPlayerId.set(pid, labels);
    if (progresses.size > 0) selfProgressByPlayerId.set(pid, progresses);
  }

  const nameOf = (playerId: string): string => ctx.metricsByPlayerId.get(playerId)?.name ?? playerId;
  return { objectives: withContenders(objectives, selfProgressByPlayerId, nameOf), selfProgressLabelsByPlayerId, selfProgressByPlayerId, townTarget: ctx.townTarget };
};

// `values` is the numeric 0..1 companion (computeSeasonVictory's selfProgressByPlayerId);
// it rides as `selfProgress` so the client's Ranks race can place the player's crest.
export const mergeSelfProgress = (
  objectives: SeasonVictoryObjectiveSnapshot[],
  labels: Map<SeasonVictoryPathId, string> | undefined,
  values?: Map<SeasonVictoryPathId, number>
): SeasonVictoryObjectiveSnapshot[] =>
  labels || values
    ? objectives.map((o) => {
        const selfProgressLabel = labels?.get(o.id);
        const value = values?.get(o.id);
        const selfProgress = typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : undefined;
        if (!selfProgressLabel && selfProgress === undefined) return o;
        return { ...o, ...(selfProgressLabel ? { selfProgressLabel } : {}), ...(selfProgress !== undefined ? { selfProgress } : {}) };
      })
    : objectives;
