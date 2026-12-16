import type { GatewayCommandStore } from "../command-store/command-store.js";
import type { PlayerCosmeticSelection } from "@border-empires/shared";
import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";
import type { SeasonVictoryObjectiveView, SeasonWinnerView, WorldStyle } from "@border-empires/shared";
import { buildGatewayInitPayload } from "../init-payload/init-payload.js";
import { playerCosmeticsForInit, type ShownCosmeticLookup } from "../init-cosmetics/init-cosmetics.js";
import type { SeasonLobbyUpdatePayload } from "../season-lobby-broadcast/season-lobby-broadcast.js";
import type { LegacySnapshotBootstrap } from "../../../simulation/src/legacy-snapshot-bootstrap/legacy-snapshot-bootstrap.js";
import type { PlayerProfileOverrides } from "../player-profile-overrides.js";
import type { SimulationSeedProfile } from "../seed-fallback.js";
import type { SocialState } from "../social-state/social-state.js";
import { supportedClientMessageTypes } from "../supported-client-messages/supported-client-messages.js";
import { withTimeout } from "../promise-timeout.js";
import { toPendingGatewayCommands } from "./pending-command-recovery.js";
import { timeoutFallbackNextClientSeq } from "./timeout-client-seq-fallback.js";

export const INIT_RECOVERY_TIMEOUT_MS = 1_500;

export type PendingGatewayCommand = {
  commandId: string;
  clientSeq: number;
  type: string;
  status: "QUEUED" | "ACCEPTED";
  queuedAt: number;
  acceptedAt?: number;
  payload?: {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
  };
};

export const buildInitMessage = (
  playerIdentity: { playerId: string; playerName: string; isGuest?: boolean },
  commandStore: GatewayCommandStore,
  initialState?: PlayerSubscriptionSnapshot,
  seedProfile: SimulationSeedProfile = "default",
  snapshotBootstrap?: LegacySnapshotBootstrap,
  profileOverrides?: PlayerProfileOverrides,
  socialState?: SocialState,
  canToggleFog = false,
  needsSeasonJoin = false,
  seasonPending = false,
  seasonPendingScheduledStartAt?: number,
  seasonPendingRoster?: SeasonLobbyUpdatePayload,
  dukeAuthUids?: ReadonlySet<string>,
  // Account cosmetics: an account's shown look (account-cosmetics-service.ts),
  // sent only for players in this world or its lobby (init-cosmetics.ts).
  shownCosmeticFor?: ShownCosmeticLookup,
  // Honest join screen (GDD §6): when the running contest started, for the
  // day and late-join manpower bonus; singleContest = hosted, no next contest.
  joinScreen?: { seasonStartedAt?: number; singleContest?: boolean },
  // Told when a recovery read timed out or failed and INIT used its fallback.
  onRecoveryReadFailed?: (read: "nextClientSeqForPlayer" | "listUnresolvedForPlayer", reason: unknown) => void
): Promise<{
  type: "INIT";
  // process.env.BUILD_SHA is injected via `fly deploy --env BUILD_SHA=…` in
  // deploy-{staging,prod}-all.mjs. Surfaced on INIT so the client's bridge
  // debug card can show client-vs-server SHA side by side; an undefined env
  // (local dev, ad-hoc fly machine start without re-deploy) falls through as
  // an empty string which the client displays as "dev".
  serverBuildSha: string;
  runtimeIdentity: {
    sourceType: "legacy-snapshot" | "seed-profile";
    seasonId: string;
    worldSeed: number;
    fingerprint: string;
    snapshotLabel?: string;
    seedProfile?: string;
    playerCount: number;
    seededTileCount: number;
  };
  player: Record<string, unknown>;
  config: { width: number; height: number; season: { seasonId: string; worldSeed: number; mapStyle?: WorldStyle; worldgenVersion?: number } };
  recovery: { nextClientSeq: number; pendingCommands: PendingGatewayCommand[] };
  supportedMessageTypes: string[];
  techChoices: string[];
  techCatalog: unknown[];
  domainChoices: string[];
  domainCatalog: unknown[];
  resourceTradeOffers?: readonly import("@border-empires/shared").ResourceTradeOffer[];
  allianceRequests: unknown[];
  allianceFealty: Record<string, unknown>;
  outgoingAllianceRequests: unknown[];
  activeAllianceBreaks: unknown[];
  recentAllianceBreaks: unknown[];
  truceRequests: unknown[];
  outgoingTruceRequests: unknown[];
  activeTruces: unknown[];
  truceBreaksThisSeason: unknown[];
  leaderboard: Record<string, unknown>;
  playerStyles: Array<{ id: string; name: string; tileColor: string; duke?: boolean }>;
  playerCosmetics?: Record<string, PlayerCosmeticSelection>;
  missions: [];
  domainIds: string[];
  seasonVictory: SeasonVictoryObjectiveView[];
  seasonWinner?: SeasonWinnerView;
  mapMeta: {
    dockCount: number;
    dockPairCount: number;
    clusterCount: number;
    townCount: number;
    dockPairs: Array<{ ax: number; ay: number; bx: number; by: number }>;
  };
  seasonStartVoteCount?: number;
  seasonStartVoted?: boolean;
  initialState?: PlayerSubscriptionSnapshot;
  needsSeasonJoin?: boolean;
  seasonPending?: boolean;
  seasonPendingScheduledStartAt?: number;
  seasonStartedAt?: number;
  singleContest?: boolean;
  seasonLobbyWaitingCount?: number;
  seasonLobbyMaxPlayers?: number;
  seasonLobbyRoster?: SeasonLobbyUpdatePayload["roster"];
}> =>
  Promise.allSettled([
    withTimeout(commandStore.nextClientSeqForPlayer(playerIdentity.playerId), INIT_RECOVERY_TIMEOUT_MS, "nextClientSeqForPlayer"),
    withTimeout(commandStore.listUnresolvedForPlayer(playerIdentity.playerId), INIT_RECOVERY_TIMEOUT_MS, "listUnresolvedForPlayer")
  ]).then(
    ([nextClientSeqResult, unresolvedCommandsResult]) => {
      if (nextClientSeqResult.status === "rejected") onRecoveryReadFailed?.("nextClientSeqForPlayer", nextClientSeqResult.reason);
      if (unresolvedCommandsResult.status === "rejected") {
        onRecoveryReadFailed?.("listUnresolvedForPlayer", unresolvedCommandsResult.reason);
      }
      const nextClientSeq =
        nextClientSeqResult.status === "fulfilled" ? nextClientSeqResult.value : timeoutFallbackNextClientSeq(Date.now());
      const pendingCommands =
        unresolvedCommandsResult.status === "fulfilled" ? toPendingGatewayCommands(unresolvedCommandsResult.value) : [];
      const bootstrap = buildGatewayInitPayload(playerIdentity, initialState, seedProfile, snapshotBootstrap, dukeAuthUids);
      if (
        bootstrap.runtimeIdentity.seasonId !== bootstrap.config.season.seasonId ||
        bootstrap.runtimeIdentity.worldSeed !== bootstrap.config.season.worldSeed
      ) {
        throw new Error("gateway bootstrap runtime identity does not match config season metadata");
      }
      if (
        bootstrap.runtimeIdentity.sourceType === "seed-profile" &&
        bootstrap.runtimeIdentity.seedProfile !== seedProfile
      ) {
        throw new Error("gateway bootstrap runtime identity seed profile mismatch");
      }
      const override = profileOverrides?.get(playerIdentity.playerId);
      if (override?.name) bootstrap.player.name = override.name;
      if (override?.tileColor) bootstrap.player.tileColor = override.tileColor;
      if (typeof override?.profileComplete === "boolean") {
        Object.assign(bootstrap.player, { profileNeedsSetup: !override.profileComplete });
      } else if (bootstrap.runtimeIdentity.sourceType === "seed-profile") {
        Object.assign(bootstrap.player, { profileNeedsSetup: true });
      }
      // A guest is given a name and colour at login instead of the setup step.
      if (playerIdentity.isGuest === true) Object.assign(bootstrap.player, { profileNeedsSetup: false });
      for (const style of bootstrap.playerStyles) {
        const styleOverride = profileOverrides?.get(style.id);
        if (styleOverride?.name) style.name = styleOverride.name;
        if (styleOverride?.tileColor) style.tileColor = styleOverride.tileColor;
      }
      for (const entry of bootstrap.leaderboard.overall) {
        const styleOverride = profileOverrides?.get(entry.id);
        if (styleOverride?.name) entry.name = styleOverride.name;
      }
      if (bootstrap.leaderboard.selfOverall) {
        const selfOverride = profileOverrides?.get(bootstrap.leaderboard.selfOverall.id);
        if (selfOverride?.name) bootstrap.leaderboard.selfOverall.name = selfOverride.name;
      }
      for (const list of [bootstrap.leaderboard.byTiles, bootstrap.leaderboard.byIncome, bootstrap.leaderboard.byTechs]) {
        for (const entry of list) {
          const styleOverride = profileOverrides?.get(entry.id);
          if (styleOverride?.name) entry.name = styleOverride.name;
        }
      }
      if (bootstrap.leaderboard.selfByTiles) {
        const selfOverride = profileOverrides?.get(bootstrap.leaderboard.selfByTiles.id);
        if (selfOverride?.name) bootstrap.leaderboard.selfByTiles.name = selfOverride.name;
      }
      if (bootstrap.leaderboard.selfByIncome) {
        const selfOverride = profileOverrides?.get(bootstrap.leaderboard.selfByIncome.id);
        if (selfOverride?.name) bootstrap.leaderboard.selfByIncome.name = selfOverride.name;
      }
      if (bootstrap.leaderboard.selfByTechs) {
        const selfOverride = profileOverrides?.get(bootstrap.leaderboard.selfByTechs.id);
        if (selfOverride?.name) bootstrap.leaderboard.selfByTechs.name = selfOverride.name;
      }
      for (const objective of bootstrap.seasonVictory) {
        if (!objective.leaderPlayerId) continue;
        const objectiveOverride = profileOverrides?.get(objective.leaderPlayerId);
        if (objectiveOverride?.name) objective.leaderName = objectiveOverride.name;
      }
      const socialSnapshot = socialState?.snapshotForPlayer(playerIdentity.playerId);
      const shownCosmetics = playerCosmeticsForInit(shownCosmeticFor, [
        playerIdentity.playerId,
        ...bootstrap.playerStyles.map((style) => style.id),
        ...(seasonPendingRoster?.roster.map((entry) => entry.playerId) ?? [])
      ]);
      return {
      type: "INIT",
      serverBuildSha: process.env.BUILD_SHA ?? "",
      runtimeIdentity: bootstrap.runtimeIdentity,
      player: {
        ...bootstrap.player,
        canToggleFog,
        allies: socialSnapshot?.allies ?? []
      },
      config: bootstrap.config,
      supportedMessageTypes: [...supportedClientMessageTypes],
      techChoices: bootstrap.techChoices,
      techCatalog: bootstrap.techCatalog,
      domainChoices: bootstrap.domainChoices,
      domainCatalog: bootstrap.domainCatalog,
      ...(socialSnapshot?.resourceTradeOffers ? {resourceTradeOffers:socialSnapshot.resourceTradeOffers} : {}),
      allianceRequests: socialSnapshot?.incomingAllianceRequests ?? [],
      allianceFealty: socialSnapshot?.allianceFealty ?? {},
      outgoingAllianceRequests: socialSnapshot?.outgoingAllianceRequests ?? [],
      activeAllianceBreaks: socialSnapshot?.activeAllianceBreaks ?? [],
      recentAllianceBreaks: socialSnapshot?.recentAllianceBreaks ?? [],
      truceRequests: socialSnapshot?.incomingTruceRequests ?? [],
      // Lets the client count down an offer's expiresAt on the server's clock (client-server-clock.ts).
      serverNow: Date.now(),
      outgoingTruceRequests: socialSnapshot?.outgoingTruceRequests ?? [],
      activeTruces: socialSnapshot?.activeTruces ?? [],
      truceBreaksThisSeason: socialSnapshot?.truceBreaksThisSeason ?? [],
      leaderboard: bootstrap.leaderboard,
      playerStyles: bootstrap.playerStyles,
      ...(shownCosmetics ? { playerCosmetics: shownCosmetics } : {}),
      missions: bootstrap.missions,
      domainIds: bootstrap.domainIds,
      seasonVictory: bootstrap.seasonVictory,
      ...(bootstrap.seasonWinner ? { seasonWinner: bootstrap.seasonWinner } : {}),
      mapMeta: bootstrap.mapMeta,
      ...(initialState ? { initialState } : {}),
      ...(needsSeasonJoin ? { needsSeasonJoin: true } : {}),
      ...(needsSeasonJoin && typeof joinScreen?.seasonStartedAt === "number" ? { seasonStartedAt: joinScreen.seasonStartedAt } : {}),
      ...(joinScreen?.singleContest ? { singleContest: true } : {}),
      ...(seasonPending
        ? { seasonPending: true, ...(typeof seasonPendingScheduledStartAt === "number" ? { seasonPendingScheduledStartAt } : {}) }
        : {}),
      ...(seasonPendingRoster
        ? { seasonLobbyWaitingCount: seasonPendingRoster.waitingCount, seasonLobbyMaxPlayers: seasonPendingRoster.maxPlayers, seasonLobbyRoster: seasonPendingRoster.roster }
        : {}),
      recovery: {
        nextClientSeq,
        pendingCommands
      }
      };
    }
  );
