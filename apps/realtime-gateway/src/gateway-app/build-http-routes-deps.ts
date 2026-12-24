import type { ScorchMarkStore } from "../scorch-marks/scorch-mark-store.js";
import type { AllianceFealty } from "@border-empires/shared";
import type { HouseSafetyStore } from "../house-safety/house-safety-store.js";
// Builds the dependency object handed to `registerGatewayHttpRoutes`. Lifted
// out of gateway-app.ts (which is already over the file-line gate's 500-line
// budget and may not grow) so gateway-app.ts only needs to assemble a context
// object and call this function, instead of inlining the whole ~45-line
// literal at the call site. Also wires up the bug report alerter/routes for
// the same reason (see bug-report-routes.ts).
import { hostedStatusFromFunnel } from "../http-routes/register-hosted-status-route.js";
import { readHostedCrowning } from "../hosted-crowning/hosted-crowning.js";
import type { FastifyInstance } from "fastify";
import type { CurrentSeasonSummary, SeasonArchiveRow } from "@border-empires/sim-protocol";
import type { SectorNumbering } from "../sector-numbering/sector-numbering.js";
import type { HostedGalaxyCreditWiring } from "../hosted-galaxy-credit/wire-hosted-galaxy-credit.js";
import type { GatewayAttackDebug, GatewayAttackTrace, RegisterGatewayHttpRoutesDeps } from "../http-routes/http-routes.js";
import { DEFAULT_ADMIN_GITHUB_REPO, type AdminGithubAuthConfig } from "../admin-auth/admin-auth.js";
import { fetchSimTileVisibility, type TileVisibilityQuery } from "../http-routes/register-admin-tile-visibility-route.js";
import { createFirebaseTokenVerifier } from "../auth-identity/firebase-token-verifier.js";
import type { ResolvedGatewayAuthBinding } from "../gateway-auth-binding-resolution/gateway-auth-binding-resolution.js";
import type { GatewayPlayerProfileStore } from "../player-profile-store/player-profile-store.js";
import type { PlayerGrowthBaselineStore } from "../player-growth-baseline-store/player-growth-baseline-store.js";
import type { RallyLinkStore } from "../rally-link-store/rally-link-store.js";
import type { PublicProfileLinkStore } from "../public-house-profile/public-profile-link-store.js";
import { publicProfileAccountState } from "../public-house-profile/public-house-profile-routes.js";
import type { SectorWaitlistStore } from "../sector-waitlist-store/sector-waitlist-store.js";
import { resolveMaxSeasonPlayersForGateway } from "../season-lobby-broadcast/season-lobby-broadcast.js";
import type { PlayerFunnelStore } from "../player-funnel-store/player-funnel-store.js";
import { resolveEmailAppUrl, type EmailAlertConfig } from "../email-alerts/email-alerts.js";
import { createEmailUnsubscribeSigner, resolveEmailUnsubscribeSecret } from "../email-unsubscribe/email-unsubscribe-token.js";
import type { PlayerFunnelTracker } from "../player-funnel-tracker/player-funnel-tracker.js";
import type { GalaxyPlanetStore } from "../galaxy-planet-store/galaxy-planet-store.js";
import type { GalaxyEconomyStore } from "../galaxy-economy-store/galaxy-economy-store.js";
import type { GalaxySenateStore } from "../galaxy-senate-store/galaxy-senate-store.js";
import type { GalaxyDefenseCampaignStore } from "../galaxy-defense-campaign-store/galaxy-defense-campaign-store.js";
import type { GalaxyFleetStore } from "../galaxy-fleet-store/galaxy-fleet-store.js";
import type { GalaxyBattleLogStore } from "../galaxy-battle-log-store/galaxy-battle-log-store.js";
import type { GalaxyExplorationStore } from "../galaxy-exploration-store/galaxy-exploration-store.js";
import type { GalaxyDukeService } from "../galaxy-duke-service/galaxy-duke-service.js";
import type { GatewayAuthBindingStore } from "../auth-binding-store/auth-binding-store.js";
import type { SovereignSiegeEngineStrikeStore } from "../sovereign-siege-engine-strike-store/sovereign-siege-engine-strike-store.js";
import type { SocialStoreSnapshot } from "../social-store/social-store.js";
import type { SimulationSeedProfile } from "../seed-fallback.js";
import type { createSimulationClient } from "../sim-client/sim-client.js";
import type { loadLegacySnapshotBootstrap } from "../../../simulation/src/legacy-snapshot-bootstrap/legacy-snapshot-bootstrap.js";
import type { BugReportInput } from "../slack-alerts/slack-alerts.js";
import { supportedClientMessageTypes } from "../supported-client-messages/supported-client-messages.js";
import { hydrateAdminPlayerRowDisplayNames, hydrateCurrentSeasonSummaryDisplayNames, hydrateSeasonArchiveDisplayNames } from "../hq-summary-hydration/hq-summary-hydration.js";
import { setBugReportAlerter, registerBugReportRoutes } from "../http-routes/bug-report-routes.js";
import type { RecentGatewayEventLog } from "./recent-gateway-events.js";
import { createPlayerReportGithubIssue, type PlayerReportGithubIssueConfig } from "../github-issues/player-report-github-issue.js";
import { toPublicSocialView, type PublicSocialActiveTruce, type PublicSocialTruceBreak } from "../social-routes/social-routes.js";

type SimulationClient = ReturnType<typeof createSimulationClient>;

export type BuildGatewayHttpRoutesDepsContext = {
  startupStartedAt: number;
  simulationAddress?: string;
  simulationSeedProfile: SimulationSeedProfile;
  simulationHealth: {
    connected: boolean;
    lastReadyAt: number | undefined;
    lastError: string | undefined;
    backlogPendingCount?: number | undefined;
    backlogDegraded?: boolean | undefined;
  };
  snapshotDir?: string;
  legacySnapshotBootstrap?: ReturnType<typeof loadLegacySnapshotBootstrap>;
  playerSyncDiagnosticSnapshot?: RegisterGatewayHttpRoutesDeps["playerSyncDiagnosticSnapshot"];
  recentGatewayEventLog: RecentGatewayEventLog;
  buildAttackDebug: () => GatewayAttackDebug;
  buildAttackTraces: () => GatewayAttackTrace[];
  gatewayMetrics: {
    renderPrometheus: () => string;
    observeActivityApiPayloadBytes: (bytes: number) => void;
    incrementAdminIdTokenRejectedTotal: () => void;
  };
  // GET /api/activity's social-state half; omitted only in tests that don't wire social state.
  getSocialSnapshot?: () => SocialStoreSnapshot;
  simMetricsUrl?: string;
  simulationClient: SimulationClient;
  accountCosmetics?: RegisterGatewayHttpRoutesDeps["accountCosmetics"];
  profileStore: GatewayPlayerProfileStore;
  growthBaselineStore: PlayerGrowthBaselineStore;
  playOrigin?: string;
  resolveHttpBearerIdentity: (authorizationHeader: string | undefined) => Promise<ResolvedGatewayAuthBinding | undefined>;
  rallyLinkStore: RallyLinkStore;
  sectorWaitlistStore?: SectorWaitlistStore;
  publicProfileLinkStore?: PublicProfileLinkStore;
  galaxyPlanetStore: GalaxyPlanetStore;
  galaxyEconomyStore: GalaxyEconomyStore;
  galaxySenateStore: GalaxySenateStore;
  galaxyDefenseCampaignStore?: GalaxyDefenseCampaignStore;
  galaxyFleetStore?: GalaxyFleetStore;
  galaxyBattleLogStore?: GalaxyBattleLogStore;
  galaxyExplorationStore?: GalaxyExplorationStore;
  galaxyDukeService?: GalaxyDukeService;
  authBindingStore: GatewayAuthBindingStore;
  // Same config the email alert service signs unsubscribe links with, so the
  // /email/unsubscribe route verifies them with the identical secret.
  emailAlertConfig?: EmailAlertConfig | undefined;
  playerReportGithubIssues?: PlayerReportGithubIssueConfig;
  invalidateProfileCache?: (playerId: string) => void;
  disconnectDeletedPlayer?: (playerId: string) => void;
  sovereignSiegeEngineStrikeStore: SovereignSiegeEngineStrikeStore;
  scorchMarkStore: ScorchMarkStore;
  /** Adds open hosted sectors' crownings to the galaxy's archives, and the route that receives them (hosted-galaxy-credit/). */
  hostedGalaxy?: HostedGalaxyCreditWiring;
  /** Sector numbers (main gateway only, sector-numbering/): on the galaxy's seasons and the Sector board. */
  sectorNumbering?: SectorNumbering | undefined;
  /** House-thread blocks and reports, for GET /admin/house-reports. */
  houseSafety?: HouseSafetyStore | undefined;
  // Static admin token (ADMIN_API_TOKEN) and the one admin identity
  // (ADMIN_EMAIL). The email enables Google sign-in on the read-only admin
  // endpoints (admin-firebase-auth.ts). `hostedSectorId` is set on a hosted
  // sector's server, which runs a single contest.
  admin?: { apiToken?: string | undefined; email?: string | undefined; singleContest?: boolean; hostedSectorId?: string | undefined };
  adminGithubAuth?: AdminGithubAuthConfig;
  alertPlayerBugReport?: (report: BugReportInput) => void;
  alertPlayerSuggestion?: (report: BugReportInput) => void;
  alertSeasonStarted?: (seasonId: string, force: boolean) => void;
  onSeasonStarted?: () => void;
  simDiagnostics?: () => unknown[];
  snapshotForPlayer: (playerId: string) => { allies: string[]; activeTruces: PublicSocialActiveTruce[]; truceBreaksThisSeason: PublicSocialTruceBreak[]; allianceFealty?: Record<string, AllianceFealty> };
  playerFunnel?: { store: PlayerFunnelStore; tracker: PlayerFunnelTracker };
};

const withSummaryNumber = (ctx: BuildGatewayHttpRoutesDepsContext, get: () => Promise<CurrentSeasonSummary>) =>
  ctx.sectorNumbering ? ctx.sectorNumbering.withSummaryNumber(get) : get;
const withArchiveNumbers = (ctx: BuildGatewayHttpRoutesDepsContext, list: () => Promise<SeasonArchiveRow[]>) =>
  ctx.sectorNumbering ? ctx.sectorNumbering.withArchiveNumbers(list) : list;
// The board still answers when the number can't be read (withSummaryNumber logs why): it is shown without one.
const boardSectorNumber = async (ctx: BuildGatewayHttpRoutesDepsContext, summary: CurrentSeasonSummary): Promise<number | undefined> =>
  ctx.sectorNumbering ? (await ctx.sectorNumbering.withSummaryNumber(async () => summary)()).sectorNumber : undefined;

// Only mounts /email/unsubscribe when a signing secret is available -- with
// no secret the email service sends no unsubscribe links either.
const emailUnsubscribeRouteDeps = (ctx: BuildGatewayHttpRoutesDepsContext): Pick<RegisterGatewayHttpRoutesDeps, "emailUnsubscribe"> => {
  const secret = resolveEmailUnsubscribeSecret(ctx.emailAlertConfig ?? {});
  if (!secret) return {};
  return {
    emailUnsubscribe: {
      signer: createEmailUnsubscribeSigner(secret),
      appUrl: resolveEmailAppUrl(ctx.emailAlertConfig?.appUrl),
      profileStore: ctx.profileStore,
      ...(ctx.invalidateProfileCache ? { invalidateProfileCache: ctx.invalidateProfileCache } : {})
    }
  };
};

const hostedCrowningReader = (ctx: BuildGatewayHttpRoutesDepsContext): { readCrowning?: () => ReturnType<typeof readHostedCrowning> } => {
  const sectorId = ctx.admin?.hostedSectorId;
  if (!sectorId) return {};
  return {
    readCrowning: () => readHostedCrowning({
      sectorId,
      getCurrentSeasonSummary: () => ctx.simulationClient.getCurrentSeasonSummary(),
      authUidForPlayer: async (playerId) => (await ctx.authBindingStore.getByPlayerId(playerId))?.uid
    })
  };
};

export const buildGatewayHttpRoutesDeps = (app: FastifyInstance, ctx: BuildGatewayHttpRoutesDepsContext): RegisterGatewayHttpRoutesDeps => {
  // House names live in this gateway's profile store; the simulation's archives carry the names played under.
  const withDisplayNames = (list: () => Promise<SeasonArchiveRow[]>) => async (): Promise<SeasonArchiveRow[]> =>
    hydrateSeasonArchiveDisplayNames(await list(), ctx.profileStore);
  const simulationArchives = () => ctx.simulationClient.listSeasonArchives();
  if (ctx.alertPlayerBugReport && ctx.alertPlayerSuggestion) {
    const { alertPlayerBugReport, alertPlayerSuggestion } = ctx;
    const github = ctx.playerReportGithubIssues;
    const issueDeps = github
      ? { ...github, log: app.log, ...(ctx.emailAlertConfig?.appLabel ? { appLabel: ctx.emailAlertConfig.appLabel } : {}) }
      : undefined;
    setBugReportAlerter({
      recentEvents: () => ctx.recentGatewayEventLog.all,
      retainedEvents: () => [...ctx.recentGatewayEventLog.notable, ...ctx.recentGatewayEventLog.leadUp],
      ...(ctx.simDiagnostics ? { simDiagnostics: ctx.simDiagnostics } : {}),
      alertPlayerBugReport: (report) => {
        alertPlayerBugReport(report);
        if (issueDeps) void createPlayerReportGithubIssue("bug", report, issueDeps);
      },
      alertPlayerSuggestion: (report) => {
        alertPlayerSuggestion(report);
        if (issueDeps) void createPlayerReportGithubIssue("suggestion", report, issueDeps);
      }
    });
  }
  registerBugReportRoutes(app);
  return {
    ...(ctx.disconnectDeletedPlayer ? { disconnectDeletedPlayer: ctx.disconnectDeletedPlayer } : {}),
    startupStartedAt: ctx.startupStartedAt,
    simulationAddress: ctx.simulationAddress ?? "127.0.0.1:50051",
    simulationSeedProfile: ctx.simulationSeedProfile,
    health: () => ({
      ok: ctx.simulationHealth.connected,
      simulation: {
        connected: ctx.simulationHealth.connected,
        ...(typeof ctx.simulationHealth.lastReadyAt === "number" ? { lastReadyAt: ctx.simulationHealth.lastReadyAt } : {}),
        ...(ctx.simulationHealth.lastError ? { lastError: ctx.simulationHealth.lastError } : {}),
        ...(typeof ctx.simulationHealth.backlogPendingCount === "number" ? { backlogPendingCount: ctx.simulationHealth.backlogPendingCount } : {}),
        ...(ctx.simulationHealth.backlogDegraded ? { backlogDegraded: true } : {})
      }
    }),
    ...(ctx.snapshotDir ? { snapshotDir: ctx.snapshotDir } : {}),
    ...(ctx.legacySnapshotBootstrap ? { runtimeIdentity: ctx.legacySnapshotBootstrap.runtimeIdentity } : {}),
    supportedMessageTypes: [...supportedClientMessageTypes],
    recentEvents: () => [...ctx.recentGatewayEventLog.all],
    attackDebug: ctx.buildAttackDebug,
    attackTraces: ctx.buildAttackTraces,
    ...(ctx.playerSyncDiagnosticSnapshot ? { playerSyncDiagnosticSnapshot: ctx.playerSyncDiagnosticSnapshot } : {}),
    metrics: () => ctx.gatewayMetrics.renderPrometheus(),
    ...(ctx.simMetricsUrl
      ? {
          getSimMetrics: async () => {
            const res = await fetch(ctx.simMetricsUrl!, { signal: AbortSignal.timeout(3000) });
            if (!res.ok) throw new Error(`sim metrics HTTP ${res.status}`);
            return res.text();
          },
          getSimTileVisibility: (query: TileVisibilityQuery) => fetchSimTileVisibility(ctx.simMetricsUrl!, query)
        }
      : {}),
    getCurrentSeasonSummary: withSummaryNumber(ctx, async () =>
      hydrateCurrentSeasonSummaryDisplayNames(await ctx.simulationClient.getCurrentSeasonSummary(), ctx.profileStore)),
    getCurrentSeasonStatus: () => ctx.simulationClient.getCurrentSeasonSummary().then((s) => s.status),
    listSeasonArchives: withDisplayNames(simulationArchives),
    // The galaxy routes read the same archives plus credited hosted sectors, all with current House names.
    ...(ctx.houseSafety ? { houseSafety: ctx.houseSafety } : {}),
    ...(ctx.hostedGalaxy ? { listGalaxyArchives: withArchiveNumbers(ctx, withDisplayNames(ctx.hostedGalaxy.withHostedCrownings(simulationArchives))) } : {}),
    ...(ctx.hostedGalaxy?.route ? { hostedGalaxyCredit: { ...ctx.hostedGalaxy.route, onEvent: (event: string, details: Record<string, unknown>) => app.log.warn({ hostedGalaxyCredit: event, ...details }, event) } } : {}),
    getSeasonParticipationForPlayer: (playerId: string) => ctx.simulationClient.getSeasonParticipationForPlayer(playerId),
    getSocialSnapshotForPlayer: (playerId: string) => toPublicSocialView(ctx.snapshotForPlayer(playerId)),
    getAdminPlayers: async () => hydrateAdminPlayerRowDisplayNames(await ctx.simulationClient.getAdminPlayers(), ctx.profileStore,
      (err) => app.log.warn({ err }, "admin players name lookup failed; showing sim names")),
    ...(ctx.simulationClient.fetchTileDetail ? { fetchTileDetail: ctx.simulationClient.fetchTileDetail.bind(ctx.simulationClient) } : {}),
    getRecentCommands: (limit?: number) => ctx.simulationClient.getRecentCommands(limit),
    getAiDecisionDiagnostics: async (playerId?: string) => {
      const result = await ctx.simulationClient.getAiDecisionDiagnostics(playerId);
      return result.diagnostics ?? [];
    },
    startNextSeason: async (force?: boolean) => {
      // A hosted sector is paid for one contest; its server is deleted afterwards.
      if (ctx.admin?.singleContest) throw new Error("a hosted sector runs a single Sector Contest");
      const result = await ctx.simulationClient.startNextSeason(force);
      ctx.alertSeasonStarted?.(result.seasonId, force === true);
      ctx.onSeasonStarted?.();
      return result;
    },
    seedBarbarians: (count?: number) => ctx.simulationClient.seedBarbarians(count),
    ...(ctx.accountCosmetics ? { accountCosmetics: ctx.accountCosmetics } : {}),
    // The web shop's signed grants (main gateway only: a hosted sector's server has no credit key).
    ...(ctx.accountCosmetics && ctx.hostedGalaxy?.cosmeticGrantVerifier && ctx.hostedGalaxy.cosmeticOwnershipVerifier
      ? {
          hostedCosmeticGrant: {
            verify: ctx.hostedGalaxy.cosmeticGrantVerifier,
            verifyOwnership: ctx.hostedGalaxy.cosmeticOwnershipVerifier,
            cosmetics: ctx.accountCosmetics,
            playerIdFor: async (authUid: string) => (await ctx.authBindingStore.getByUid(authUid))?.playerId,
            onEvent: (event: string, details: Record<string, unknown>) => app.log.warn({ hostedCosmeticGrant: event, ...details }, event)
          }
        }
      : {}),
    ...(ctx.playOrigin ? { playOrigin: ctx.playOrigin } : {}),
    authenticateBearer: ctx.resolveHttpBearerIdentity,
    rallyLinkStore: ctx.rallyLinkStore,
    ...(ctx.publicProfileLinkStore
      ? {
          publicHouseProfile: {
            store: ctx.publicProfileLinkStore,
            authenticateBearer: ctx.resolveHttpBearerIdentity,
            accountState: (playerId: string) => publicProfileAccountState(ctx.authBindingStore, playerId),
            getDisplayName: async (playerId: string) => (await ctx.profileStore.get(playerId))?.name,
            ...(ctx.accountCosmetics ? { getTitle: ctx.accountCosmetics.titleOf } : {}),
            getSeasonParticipationForPlayer: (playerId: string) => ctx.simulationClient.getSeasonParticipationForPlayer(playerId),
            listSeasonArchives: () => ctx.simulationClient.listSeasonArchives()
          }
        }
      : {}),
    ...(ctx.sectorWaitlistStore
      ? {
          sectorWaitlist: {
            store: ctx.sectorWaitlistStore,
            authenticateBearer: ctx.resolveHttpBearerIdentity,
            getCurrentSeason: () => ctx.simulationClient.getCurrentSeasonSummary().then(({ seasonId, status }) => ({ seasonId, status })),
            onJoined: (playerId: string, seasonId: string, waitingCount: number) =>
              app.log.info({ playerId, seasonId, waitingCount }, "sector waitlist joined")
          },
          sectorBoard: {
            store: ctx.sectorWaitlistStore,
            // Hydrated with the profile store's chosen names (hydrateCurrentSeasonSummaryDisplayNames):
            // the sim's leaderboard carries only the anonymized "Empire XXXXXX" name for humans, and
            // these standings reach the Sector Map card and the daily Discord sector summary.
            // Names are cosmetic, so a failed lookup keeps the sim's names instead of failing the board.
            getOccupancy: () =>
              ctx.simulationClient
                .getCurrentSeasonSummary()
                .then((summary) =>
                  hydrateCurrentSeasonSummaryDisplayNames(summary, ctx.profileStore).catch((err: unknown) => {
                    app.log.warn({ err }, "sector board: display-name lookup failed, using simulation names");
                    return summary;
                  })
                )
                .then(async (summary) => ({ summary, sectorNumber: await boardSectorNumber(ctx, summary) }))
                .then(({ summary: { seasonId, status, overall, landingSiteAvailable, startedAt }, sectorNumber }) => ({
                  seasonId,
                  ...(sectorNumber !== undefined ? { sectorNumber } : {}),
                  status,
                  playerIds: overall.map((entry) => entry.id),
                  startedAt,
                  standings: overall.map(({ rank, name, score }) => ({ rank, name, score })),
                  leaderTiles: overall.reduce((most, entry) => Math.max(most, entry.tiles), 0),
                  ...(typeof landingSiteAvailable === "boolean" ? { landingSiteAvailable } : {})
                })),
            maxHouses: resolveMaxSeasonPlayersForGateway
          }
        }
      : {}),
    preparePlayer: (playerId: string, options: { isGuest: boolean }) => ctx.simulationClient.preparePlayer(playerId, undefined, options),
    subscribePlayer: (playerId: string) =>
      ctx.simulationClient.subscribePlayer(
        playerId,
        JSON.stringify({ mode: "bootstrap-only", emitBootstrapEvent: false, trigger: "gateway_rally_link" })
      ),
    ...(ctx.simDiagnostics ? { simDiagnostics: ctx.simDiagnostics } : {}),
    ...(ctx.admin?.apiToken ? { adminApiToken: ctx.admin.apiToken } : {}),
    ...(ctx.admin?.email
      ? {
          adminFirebaseAuth: {
            verifyIdToken: createFirebaseTokenVerifier({ projectId: process.env.GATEWAY_FIREBASE_PROJECT_ID ?? process.env.FIREBASE_PROJECT_ID }),
            adminEmail: ctx.admin.email,
            onReject: () => ctx.gatewayMetrics.incrementAdminIdTokenRejectedTotal()
          }
        }
      : {}),
    adminGithubAuth: ctx.adminGithubAuth ?? DEFAULT_ADMIN_GITHUB_REPO,
    galaxyPlanetStore: ctx.galaxyPlanetStore,
    galaxyEconomyStore: ctx.galaxyEconomyStore,
    galaxySenateStore: ctx.galaxySenateStore,
    ...(ctx.galaxyDefenseCampaignStore ? { galaxyDefenseCampaignStore: ctx.galaxyDefenseCampaignStore } : {}),
    ...(ctx.galaxyFleetStore ? { galaxyFleetStore: ctx.galaxyFleetStore } : {}),
    ...(ctx.galaxyBattleLogStore ? { galaxyBattleLogStore: ctx.galaxyBattleLogStore } : {}),
    ...(ctx.galaxyExplorationStore ? { galaxyExplorationStore: ctx.galaxyExplorationStore } : {}),
    ...(ctx.galaxyDukeService ? { galaxyDukeService: ctx.galaxyDukeService } : {}),
    authBindingStore: ctx.authBindingStore,
    ...emailUnsubscribeRouteDeps(ctx),
    sovereignSiegeEngineStrikeStore: ctx.sovereignSiegeEngineStrikeStore,
    scorchMarkStore: ctx.scorchMarkStore,
    // On a hosted sector the hosting service asks when a human last came (idle closure).
    // ...and, for the galaxy credit of an open sector, who won (hosted-crowning/).
    ...(ctx.playerFunnel && ctx.admin?.singleContest
      ? { hostedStatus: { ...hostedStatusFromFunnel(ctx.playerFunnel.store), ...hostedCrowningReader(ctx) } }
      : {}),
    ...(ctx.playerFunnel
      ? {
          playerInsights: {
            store: ctx.playerFunnel.store,
            tracker: ctx.playerFunnel.tracker,
            getPlayerName: async (playerId: string) => (await ctx.profileStore.get(playerId))?.name
          }
        }
      : {}),
    ...(ctx.getSocialSnapshot
      ? {
          activityApi: {
            getActivityDashboardSnapshot: () => ctx.simulationClient.getActivityDashboard(),
            getSocialSnapshot: ctx.getSocialSnapshot,
            // Must go through hydrateCurrentSeasonSummaryDisplayNames, same as
            // getCurrentSeasonSummary above — the sim's own leaderboard.overall
            // only ever carries the anonymized "Empire XXXXXX" fallback name
            // (world-status-snapshot.ts has no idea about a player's chosen
            // display name, which lives only in the gateway's profileStore).
            // Calling ctx.simulationClient.getCurrentSeasonSummary() directly
            // here, as before, meant every named human player showed their
            // anonymized name on GET /api/activity regardless of what they'd
            // actually set.
            getPowerScore: async () =>
              (await hydrateCurrentSeasonSummaryDisplayNames(await ctx.simulationClient.getCurrentSeasonSummary(), ctx.profileStore))
                .overall,
            growthBaselineStore: ctx.growthBaselineStore,
            observeActivityApiPayloadBytes: ctx.gatewayMetrics.observeActivityApiPayloadBytes,
            // The daily story's Worldbreaker Shot headline (daily-story-worldbreaker.ts).
            listWorldbreakerStrikesSince: (sinceMs: number) => ctx.sovereignSiegeEngineStrikeStore.listSince(sinceMs)
          }
        }
      : {})
  };
};
