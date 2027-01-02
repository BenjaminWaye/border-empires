import type { BattleCourse } from "../client-battle-banner/client-battle-course.js";
import { createInitialScorchMarkState } from "../client-scorch-marks/client-scorch-marks.js";
import { createInitialManpowerState } from "./client-state-manpower-defaults.js";
import type { CosmeticId, PlayerCosmeticSelection } from "@border-empires/shared";
import { NEXT_CONTEST_DEFAULT_THRESHOLD } from "../client-next-contest/client-next-contest.js";
import { createInitialResourceEconomyState } from "./client-state-resource-slots.js";
import { createInitialProgressionState } from "./client-state-progression-defaults.js";
import { createInitialTargetingState } from "./client-state-targeting-defaults.js";
import { CLIENT_CHANGELOG_STORAGE_KEY } from "../client-changelog/client-changelog.js";
import { createInitialUpkeepLastTick } from "./client-state-upkeep-defaults.js";
import { createInitialStrategicAnim } from "./client-state-strategic-anim-defaults.js";
import { createInitialSpaceViewState } from "./client-space-view-state-defaults.js";
import { createInitialAuthBusyState } from "./client-state-auth-busy-defaults.js";
import { createInitialJoinSeasonState } from "./client-state-join-season-defaults.js";
import type { IntegrityDropNotice } from "../client-integrity-drop/client-integrity-drop-cause.js";
import { createBridgeDebugInitialState } from "./client-state-bridge-debug.js";
import { RENDERER_PROMPT_STORAGE_KEY } from "../client-constants.js";
import { createInitialActivityDashboardState } from "./client-state-activity-dashboard-defaults.js";
import { cameraLocationInitialState, readUrlTileFocus } from "./client-camera-storage.js";
import { createInitialReachState } from "./client-reach-state-defaults.js";
import { createInitialLastContestRecapState } from "../client-last-contest-recap/client-last-contest-recap.js";
import { createInitialTileActionMenuState } from "./client-tile-action-menu-state-defaults.js";
import { createInitialAetherShieldState } from "../client-aether-tower-protection/client-aether-shield-state.js";
import { createInitialIslandNamesState } from "../client-map-name-labels/client-island-names-state.js"; import { createInitialAchievementsState } from "../client-achievements/client-achievements-state.js";
import { createInitialHouseChargesState } from "../client-house-charges/client-house-charges-state.js";
import { createInitialHouseChargeRevealState } from "../client-house-charges/client-house-charge-reveal.js";
import { createInitialScoutDroneState } from "../client-scout-drone/client-scout-drone-state.js";
import { createInitialSocialState } from "./client-state-social-defaults.js"; import { createInitialSiegeBombardmentState } from "./client-state-siege-bombardment-defaults.js"; import { createInitialMapFxQueueState } from "./client-state-map-fx-queue-defaults.js";
import { checkServerDeployingSession } from "../client-server-deploying-session/client-server-deploying-session.js";
import { DEVELOPMENT_PROCESS_LIMIT, EMPIRE_STORAGE_FLOOR, MUSTER_MAX_TILES, type BuildableStructureType, type ChosenStructureTier, type FrontierCombatSideBreakdown } from "@border-empires/shared";
import type { EconomyBreakdown } from "../client-economy-model.js";
import type { VictoryHoldAlert } from "../client-victory-alert/client-victory-alert.js";
import { createInitialAttackDispatchState } from "./client-state-attack-dispatch-defaults.js";
import type { MusterRateSample } from "../client-muster-prediction/client-muster-prediction.js";
import { createInitialBattleOverlayState } from "./client-state-battle-overlay-defaults.js";
import type { SovereignSiegeEngineStrikeHistoryRecord } from "../client-sovereign-siege-engine-strike-history/client-sovereign-siege-engine-strike-history.js";
import type {
  AllianceRequest,
  ActiveAetherBridgeView,
  ActiveAetherWallView,
  StrategicReplayEvent,
  DockPair,
  EmpireVisualStyle,
  FeedEntry,
  LeaderboardMetricEntry,
  LeaderboardOverallEntry,
  MissionState,
  PlayerRespawnNotice,
  RevealEmpireStatsView, ScoreHistorySeriesView,
  SeasonStatsView,
  SeasonVictoryObjectiveView,
  SeasonWinnerView,
  SurveySweepPing,
  Tile,
  TruceRequest,
  TileTimedProgress,
  OptimisticStructureKind, CaptureCombatSnapshot
} from "../client-types.js";
export type { ClientWaypoint } from "./client-waypoint-state.js";
import type { ClientWaypoint } from "./client-waypoint-state.js"; import type { ClientEventLogEntry } from "../client-event-log-html.js";

type QueuedOptimisticKind = OptimisticStructureKind;
// tier: the Fortify / Siege picker's explicit choice (structure-tier-choice.ts); absent = best tier the tech allows. fieldX/fieldY: a refinery's chosen field (client-refineries/).
type QueuedBuildPayload = { type: "BUILD_STRUCTURE"; x: number; y: number; structureType: string; tier?: ChosenStructureTier; fieldX?: number; fieldY?: number } | { type: "REMOVE_STRUCTURE"; x: number; y: number };

export { storageGet, storageRemove, storageSet } from "./client-storage.js";
import { storageGet } from "./client-storage.js";
import type { ScoutFindingHighlight } from "../client-scout-drone/client-scout-finding-highlight.js";
import type { OrderPreview } from "../client-muster-orders/client-muster-order-preview.js";
import type { ClientActionCurrent } from "./client-action-current.js";

export const createInitialState = () => ({
  me: "",
  meName: "",
  connection: "connecting" as "connecting" | "connected" | "initialized" | "disconnected",
  serverDeploying: checkServerDeployingSession(),
  authReady: false,
  authSessionReady: false,
  hasEverInitialized: false,
  // When the current outage started: 0 until the first socket teardown, then
  // re-anchored on each teardown of a healthy session (see
  // handleSocketTornDown). Lets the HUD tell "just dropped, probably a
  // backgrounded tab" apart from "down long enough to be worth interrupting
  // for", so a brief reconnect never flashes the full loading overlay — see
  // RECONNECT_OVERLAY_GRACE_MS in client-constants.ts. Deliberately NOT
  // cleared on INIT: the grace window has to cover the post-INIT resync too,
  // since INIT resets firstChunkAt to 0. A stale value once the map is back
  // is harmless — isMapLoadingOverlayActive ignores it entirely while the
  // session is initialized with chunks in hand.
  disconnectedSince: 0,
  ...createInitialAuthBusyState(),
  seasonFull: false, seasonFullNotifyAcknowledged: false, sectorWaitlistCount: -1, sectorWaitlistJoinFailed: false, authIsGuest: false, // SEASON_FULL rejection — see client-auth-ui.ts; seasonFullNotifyAcknowledged = on the next-Sector waitlist, sectorWaitlistCount -1 until loaded (client-sector-waitlist.ts); authIsGuest: signed in anonymously ("Play now"), set from Firebase's user.isAnonymous
  profileSetupRequired: false,
  gold: 0, level: 0,
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  modBreakdown: {
    attack: [{ label: "Base", mult: 1 }],
    defense: [{ label: "Base", mult: 1 }],
    income: [{ label: "Base", mult: 1 }],
    vision: [{ label: "Base", mult: 1 }]
  } as Record<"attack" | "defense" | "income" | "vision", Array<{ label: string; mult: number }>>,
  expandedModKey: null as "attack" | "defense" | "income" | "vision" | null,
  incomePerMinute: 0,
  strategicResources: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 } as Record<"FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE", number>,
  storageCap: { ...EMPIRE_STORAGE_FLOOR },
  strategicProductionPerMinute: { FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 } as Record<"FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE", number>,
  ...createInitialResourceEconomyState(),
  eventLog: [] as ClientEventLogEntry[], // §20: durable event log, most-recent-last
  eventLogFeedSeenIds: undefined as Set<string> | undefined, // ids already echoed into the Activity Feed; undefined until first sync (avoids backfilling history as new)
  economyBreakdown: undefined as EconomyBreakdown | undefined,
  upkeepPerMinute: { food: 0, titanium: 0, umbrite: 0, crystal: 0, gold: 0 },
  upkeepLastTick: createInitialUpkeepLastTick(),
  goldAnimUntil: 0, goldAnimDir: 0 as -1 | 0 | 1,
  defensibilityAnimUntil: 0,
  defensibilityAnimDir: 0 as -1 | 0 | 1,
  strategicAnim: createInitialStrategicAnim(),
  stamina: 0,
  ...createInitialManpowerState(),
  availableTechPicks: 0,
  developmentProcessLimit: DEVELOPMENT_PROCESS_LIMIT,
  activeDevelopmentProcessCount: 0,
  musterFlagLimit: MUSTER_MAX_TILES, // real value (with tech/domain/wonder bonuses) arrives via PLAYER_UPDATE/INIT
  defensibilityPct: 100,
  settledT: 1,
  settledE: 4,
  ownedT: undefined as number | undefined, // owned land tiles (PLAYER_UPDATE T): what Integrity's shape is judged against
  integrityDropNotice: undefined as IntegrityDropNotice | undefined, // last Integrity drop explained (client-integrity-drop/)
  awaitingFreshPlayerUntil: 0, // after INIT, food/Integrity chips show "…" until a full PLAYER_UPDATE or this time (client-player-freshness/)
  // Opens straight on a deep-linked tile (e.g. an attack alert email's "Go to tile" link — see readUrlTileFocus() in client-camera-storage.ts).
  selected: readUrlTileFocus() ?? undefined as { x: number; y: number } | undefined,
  tileDetailRequestedAt: new Map<string, number>(),
  // tileKey -> ms timestamp when a full-detail TILE_DELTA arrived. Used to
  // skip REQUEST_TILE_DETAIL re-sends when we already have a recent answer.
  // Paired with tileDetailRequestedAt to dedupe in-flight requests as well.
  tileDetailReceivedAt: new Map<string, number>(),
  // tileKey -> ms timestamp when an owned settled town was first observed
  // missing owner-economy fields (Production/Support/Upkeep). Used to drive
  // per-row "loading for Xs" indicators on the tile detail panel until the
  // gateway responds with a refreshed tile-detail payload.
  tileTownPartialSince: new Map<string, number>(),
  hover: undefined as { x: number; y: number } | undefined,
  homeTile: undefined as { x: number; y: number } | undefined,
  localhostDevAetherWall: false,
  tiles: new Map<string, Tile>(),
  tilesRevision: 0, tilesRevisionChangedKeys: new Set<string>(), tilesRevisionOverflowed: false, // see recordTileRevisionChange
  ...cameraLocationInitialState(),
  ...createInitialProgressionState(),
  revealCapacity: 1,
  activeRevealTargets: [] as string[],
  abilityCooldowns: {} as Partial<
    Record<
      | "aether_bridge"
      | "aether_wall"
      | "aether_lance"
      | "retort_recasting"
      | "siphon"
      | "reveal_empire"
      | "reveal_empire_stats"
      | "survey_sweep"
      | "create_mountain"
      | "remove_mountain"
      | "imperial_exchange_levy"
      | "sovereign_siege_engine_strike"
      | "stormfront"
      | "aegis_lock"
      | "aether_emp"
      | "city_overclock"
      | "astral_dock_launch",
      number
    >
  >,
  revealTargetId: "" as string,
  revealedEmpireStatsByPlayer: new Map<string, RevealEmpireStatsView>(),
  ...createInitialSocialState(),
  playerNames: new Map<string, string>(),
  playerColors: new Map<string, string>(),
  dukePlayers: new Set<string>(), // Duke title (owns a galaxy Planet) -- see client-duke-title.ts.
  suggestedColors: ["#38b000", "#f59e0b", "#3b82f6", "#ef4444", "#8b5cf6", "#ec4899"] as string[],
  playerVisualStyles: new Map<string, EmpireVisualStyle>(),
  // Account cosmetics (client-cosmetics.ts): non-default looks by player, and what this account owns.
  playerCosmetics: new Map<string, PlayerCosmeticSelection>(),
  ownedCosmetics: [] as CosmeticId[],
  cosmeticsRequested: false,
  playerShieldUntil: new Map<string, number>(),
  serverSupportedMessageTypes: new Set<string>(),
  incomingAttacksByTile: new Map<
    string,
    { attackerName: string; resolvesAt: number; attackerId?: string; fromX?: number; fromY?: number; transitEndsAt?: number; winChance?: number; course?: BattleCourse; factors?: Array<{ label: string; mult: number }> }
  >(),
  incomingAllianceRequests: [] as AllianceRequest[],
  outgoingAllianceRequests: [] as AllianceRequest[],
  incomingTruceRequests: [] as TruceRequest[],
  outgoingTruceRequests: [] as TruceRequest[],
  notifiedIncomingDiplomacyRequestIds: new Set<string>(),
  notifiedDiplomacyIdsLoadedFor: "",
  activeAetherBridges: [] as ActiveAetherBridgeView[],
  activeAetherWalls: [] as ActiveAetherWallView[],
  aetherLanceFxQueue: [] as Array<{ x: number; y: number; queuedAt: number }>,
  surveySweepFxQueue: [] as Array<{ x: number; y: number; queuedAt: number }>,
  surveySweepPings: [] as SurveySweepPing[],
  siphonFxQueue: [] as Array<{ x: number; y: number; queuedAt: number }>,
  retortRecastFxQueue: [] as Array<{ x: number; y: number; targetResource: "FARM" | "UMBRITE" | "TITANIUM" | "GEMS"; queuedAt: number }>,
  revealEmpireFxQueue: [] as Array<{ x: number; y: number; queuedAt: number }>,
  revealEmpireStatsFxQueue: [] as Array<{ x: number; y: number; queuedAt: number }>,
  bombardFxQueue: [] as Array<{ x: number; y: number; queuedAt: number; tiles: Array<{ dx: number; dy: number; outcome: "hit" | "miss" }> }>, ...createInitialSiegeBombardmentState(), ...createInitialScorchMarkState(),
  // Worldbreaker Shot: the engine charging and firing (at the engine), then the shell landing (at the target).
  sovereignSiegeEngineChargeFxQueue: [] as Array<{ x: number; y: number; queuedAt: number }>,
  sovereignSiegeEngineStrikeFxQueue: [] as Array<{ x: number; y: number; queuedAt: number }>,
  // Drives the global camera-shake trigger (client-map-3d-camera-shake-fx.ts) —
  // pushed once per newly-seen SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT broadcast, for
  // every connected client (not just the caster/target), never replayed from
  // 12h history so it only ever fires live, once, at the moment of the strike.
  sovereignSiegeEngineStrikeShakeQueue: [] as Array<{ strikeId: string; queuedAt: number }>,
  // strikeId dedup set shared by the live broadcast handler and the 12h
  // history backfill, so a strike already seen live isn't replayed as a
  // toast/popup/shake when history is fetched on reconnect.
  sovereignSiegeEngineStrikeSeenIds: new Set<string>(),
  // Most-recent-first, capped list backing the Activity Feed's world-events
  // history section — populated both live and from the 12h history fetch.
  sovereignSiegeEngineStrikeAnnouncements: [] as SovereignSiegeEngineStrikeHistoryRecord[],
  ...createInitialMapFxQueueState(), // levy/aegis/astral-dock/unsettle FX queues, AFC delivery, town tier-upgrade growth
  activeRevealEmpireStatsPopup: undefined as RevealEmpireStatsView | undefined,
  strategicReplayEvents: [] as StrategicReplayEvent[],
  replayActive: false,
  replayPlaying: false,
  replaySpeed: 8 as 2 | 8 | 30,
  replayIndex: 0,
  replayAppliedIndex: 0,
  replayLastTickAt: 0,
  replayOwnershipByTile: new Map<string, { ownerId?: string; ownershipState?: "FRONTIER" | "SETTLED" | "BARBARIAN" }>(),
  feed: [] as FeedEntry[], onboardingHighlightTiles: [] as Array<{ x: number; y: number }>,
  scoutFindingHighlight: undefined as ScoutFindingHighlight | undefined,
  orderPreview: undefined as OrderPreview | undefined, // rings for a flag's orders (client-muster-order-preview.ts)
  feedUnreadCount: 0,
  spawnFeedShownSeasonId: "" as string,
  feedAttentionUntil: 0,
  persistentAlertLocators: [] as Array<{
    id: string;
    kind: "town_ungarrisoned" | "town_unfed" | "muster_active" | "hostile_muster" | "waypoint_manpower_paused";
    x: number;
    y: number;
    screenX: number;
    screenY: number;
    radius: number;
  }>,
  capture: undefined as { startAt: number; resolvesAt: number; target: { x: number; y: number }; origin?: { x: number; y: number }; actionType?: "EXPAND" | "ATTACK"; silent?: boolean; fromMusterAdvance?: boolean; combatSnapshot?: CaptureCombatSnapshot } | undefined, // origin/actionType feed the attacker-side battle overlay; see client-siege-tracking.ts
  // Set to the startAt of the capture the player dismissed via the
  // capture-overlay's "Dismiss" button, so the big progress banner stays
  // hidden for that specific claim without cancelling it. Compared against
  // state.capture.startAt so a brand-new claim (different startAt) always
  // reopens the banner even on the same tile. See client-capture-effects.ts.
  dismissedCaptureStartAt: undefined as number | undefined,
  // See client-state-battle-overlay-defaults.ts: activeBattles, skirmishSeenAt, squadGearByOwner.
  ...createInitialBattleOverlayState(),
  // Keyed by target tile key: a muster flag's ADVANCE-mode auto-fire attack in
  // flight (never occupies `capture`, a single slot for this client's own manually-dispatched action; see client-siege-tracking.ts). transitEndsAt/musterOriginX/Y: its mechanical travel-time delay, when the server sent it. isExpand: true for a MARCH-mode neutral-tile claim, not a fight — the skirmish overlay skips it unless it crosses the sea (troop carrier).
  outgoingMusterAttacksByTile: new Map<string, { originX: number; originY: number; targetX: number; targetY: number; resolvesAt: number; transitEndsAt?: number; musterOriginX?: number; musterOriginY?: number; isExpand?: boolean; winChance?: number }>(),
  // See client-state-attack-dispatch-defaults.ts: muster transits, deferred attacks, chosen attack effort.
  ...createInitialAttackDispatchState(),
  pendingCombatReveal: undefined as
    | {
        targetKey: string;
        title: string;
        detail: string;
        tone: "success" | "warn";
        manpowerLoss?: number;
        revealed: boolean;
        result?: Record<string, unknown>;
      }
    | undefined,
  revealedPredictedCombatByKey: new Map<string, { title: string; detail: string }>(),
  settleProgressByTile: new Map<string, TileTimedProgress>(),
  latestSettleTargetKey: "",
  optimisticTileSnapshots: new Map<string, Tile | undefined>(),
  captureAlert: undefined as { title: string; detail: string; fromFeed?: boolean; until: number; tone: "error" | "warn"; manpowerLoss?: number; focusX?: number; focusY?: number; actionLabel?: string; openPanel?: "charges" | "integrity"; timeout?: boolean } | undefined,
  /** Never drawn as a card; the battle screen reads a fight's result here: every win, and a loss its map marker reports. */
  offCardAlert: undefined as { title: string; detail: string; until: number; tone: "success" | "warn"; manpowerLoss?: number; focusX?: number; focusY?: number } | undefined,
  settlementRepairDiagnosticKey: "" as string,
  leaderboard: {
    overall: [] as LeaderboardOverallEntry[],
    selfOverall: undefined as LeaderboardOverallEntry | undefined,
    selfByTiles: undefined as LeaderboardMetricEntry | undefined,
    selfByIncome: undefined as LeaderboardMetricEntry | undefined,
    selfByTechs: undefined as LeaderboardMetricEntry | undefined,
    byTiles: [] as LeaderboardMetricEntry[],
    byIncome: [] as LeaderboardMetricEntry[],
    byTechs: [] as LeaderboardMetricEntry[]
  },
  seasonVictory: [] as SeasonVictoryObjectiveView[],
  seasonWinner: undefined as SeasonWinnerView | undefined,
  // Season-end screen: shown once a winner is crowned (season ended). The player
  // can dismiss it with "Look Around"; reset on SEASON_ROLLOVER.
  seasonEndDismissed: false,
  lastContestRecap: createInitialLastContestRecapState(),
  seasonEndStarting: false,
  // Why the last START_NEW_SEASON was refused, shown on the season-end screen (client-next-contest.ts).
  seasonStartError: undefined as string | undefined,
  seasonStats: undefined as SeasonStatsView | undefined, seasonScoreHistory: [] as ScoreHistorySeriesView[],
  seasonStartVoteCount: 0, seasonStartVoted: false, seasonStartVoteThreshold: NEXT_CONTEST_DEFAULT_THRESHOLD, // Houses committed to the next Sector Contest: client-next-contest.ts
  missions: [] as MissionState[],
  activePanel: null as "tech" | "domains" | "economy" | "defensibility" | "leaderboard" | "feed" | "manpower" | "development" | "towns" | "charges" | "settings" | null,
  ...createInitialSpaceViewState(),
  showWeakDefensibility: false,
  ...createInitialReachState(),
  ...createInitialAetherShieldState(), ...createInitialIslandNamesState(), ...createInitialAchievementsState(), // ISLAND_NAMES push; achievements + LONGEST_ROAD (client-achievements/), see client-map-name-labels/
  ...createInitialHouseChargesState(), // HOUSE_CHARGES push, see client-house-charges/
  ...createInitialHouseChargeRevealState(), // season-end reveal, see client-house-charges/client-house-charge-reveal.ts
  ...createInitialScoutDroneState(), // SCOUT_DRONE push, see client-scout-drone/
  victoryHoldAlert: undefined as VictoryHoldAlert | undefined, victoryHoldAlertCollapsed: false, acknowledgedVictoryHoldAlertKeys: new Set<string>(), // never fully hides while a hold is active — see client-victory-alert.ts
  respawnNotice: undefined as PlayerRespawnNotice | undefined,
  respawnOverlayOpen: false,
  ...createInitialJoinSeasonState(), // join card, countdown, lobby roster, sector list: see client-state-join-season-defaults.ts
  lastSeenRespawnNoticeId: "",
  structureInfoKey: "" as string, crystalAbilityInfoKey: "" as string,
  economyFocus: "ALL" as "ALL" | "GOLD" | "FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE",
  unreadAttackAlerts: 0,
  techSection: "available" as "available" | "owned", // Manifest panel tab, see client-manifest-tabs.ts
  techTreeExpanded: false,
  techUiSelectedId: "" as string,
  techDetailOpen: false,
  domainDetailOpen: false,
  settingsSubPage: null as "account" | "gameplay" | "notifications" | "diagnostics" | "admin" | "credits" | null,
  pendingTechUnlockId: "" as string,
  pendingDomainUnlockId: "" as string,
  pendingDisplayNameChange: "" as string,
  pendingColorChange: "" as string,
  techChoicesSig: "" as string,
  techTreeScrollLeft: 0,
  techTreeScrollTop: 0,
  techTreeZoom: 1,
  actionQueue: [] as Array<{ x: number; y: number; retries?: number; fromWaypoint?: boolean }>,
  pendingMusterAttacks: [] as Array<{
    targetX: number;
    targetY: number;
    fromX: number;
    fromY: number;
    musterTileKey: string;
    musterRequestedAt?: number;
    // When this entry was first parked. dropStuckPendingMusterAttack's own
    // timeout only fires when a brand-new flag was just requested
    // (musterRequestedAt set) — an entry parked against an already-existing
    // flag has no such field and, if that flag later disappears (cleared,
    // captured away, or otherwise lost) or amount/required simply never
    // converge, previously had no expiry at all and could sit forever with
    // no feedback. This backstops that gap in processPendingMusterAttacks.
    queuedAt?: number; launchOdds?: number; askingOdds?: boolean;
    // The commitment this entry last asked its flag to expand to hold
    // (fitPendingMusterFlagCapacity), so the request goes out once, not per tick.
    capFitRequestedFor?: number;
    // The flag's last fill progress (pendingMusterAttackStalled's stall clock).
    progressAt?: number;
    progressAmount?: number;
  }>,
  waypoint: [] as ClientWaypoint[],
  frontierLateAckUntilByTarget: new Map<string, number>(),
  developmentQueue: [] as Array<
    | { kind: "SETTLE"; x: number; y: number; tileKey: string; label: string }
    | {
        kind: "BUILD";
        x: number;
        y: number;
        tileKey: string;
        label: string;
        payload: QueuedBuildPayload;
        optimisticKind: QueuedOptimisticKind;
      }
  >,
  autoSettlementQueue: [] as Array<{ x: number; y: number }>,
  skippedAutoSettlementTileKeys: new Set<string>(),
  autoSettlementQueueVisibleUntilByTile: new Map<string, number>(),
  lastDevelopmentAttempt: undefined as
    | { kind: "SETTLE"; x: number; y: number; tileKey: string; label: string }
    | {
        kind: "BUILD";
        x: number;
        y: number;
        tileKey: string;
        label: string;
        payload: QueuedBuildPayload;
        optimisticKind: QueuedOptimisticKind;
      }
    | undefined,
  queuedDevelopmentDispatchPending: false,
  queuedTargetKeys: new Set<string>(),
  nextCommandClientSeq: 1,
  actionInFlight: false,
  actionAcceptedAck: false,
  combatStartAck: false,
  actionAcceptTimeoutHandledAt: 0,
  actionStartedAt: 0,
  actionTargetKey: "",
  actionCurrent: undefined as ClientActionCurrent | undefined,
  attackPreview: undefined as
    | {
        fromKey: string;
        toKey: string;
        valid: boolean;
        reason?: string;
        winChance?: number;
        manpowerMin?: number;
        atkEff?: number;
        defEff?: number;
        defenseEffPct?: number;
        attacker?: FrontierCombatSideBreakdown;
        defender?: FrontierCombatSideBreakdown;
        receivedAt: number;
      }
    | undefined,
  attackPreviewCacheByKey: new Map<
    string,
    {
      fromKey: string;
      toKey: string;
      valid: boolean;
      reason?: string;
      winChance?: number;
      manpowerMin?: number;
      atkEff?: number;
      defEff?: number;
      defenseEffPct?: number;
      attacker?: FrontierCombatSideBreakdown;
      defender?: FrontierCombatSideBreakdown;
      receivedAt: number;
    }
  >(),
  attackPreviewPendingKey: "",
  attackPreviewPendingRequestId: "",
  attackPreviewPendingStartedAt: 0,
  attackPreviewRequestSeq: 0,
  attackPreviewLatestRequestIdByKey: new Map<string, string>(),
  lastAttackPreviewAt: 0,
  dragPreviewKeys: new Set<string>(),
  boxSelectStart: undefined as { gx: number; gy: number } | undefined,
  boxSelectCurrent: undefined as { gx: number; gy: number } | undefined,
  fogDisabled: false,
  // Bounded ring buffer of recently-received WS messages keyed for the
  // "Download debug log" button on the town overview pane. Captures the
  // last MAX_RECENT_TILE_MESSAGES tile-touching messages so a stuck
  // spinner can be diagnosed offline.
  recentTileMessages: [] as Array<{
    ts: number;
    type: string;
    x?: number;
    y?: number;
    tileCount?: number;
    raw?: unknown;
    // Set false only for CHUNK_FULL/CHUNK_BATCH messages the client received
    // but discarded (stale chunk generation) rather than applying to
    // state.tiles — omitted (implicitly applied) for every other message
    // type, which don't go through that generation check.
    applied?: boolean;
  }>,
  mapRevealEligible: false,
  mapRevealEnabled: false, photoModeActive: false, // photoModeActive: Settings > Gameplay's photo-mode toggle / Ctrl+P (client-photo-mode.ts), not persisted, resets on login like mapRevealEnabled -- kept on this line since client-state.ts is already over the file-line cap and must not grow
  lastSubCx: Number.NaN,
  lastSubCy: Number.NaN,
  lastSubRadius: Number.NaN,
  lastSubAt: 0,
  lastChunkSnapshotGeneration: 0,
  dockPairs: [] as DockPair[],
  dockRouteCache: new Map<string, Array<{ x: number; y: number }>>(),
  discoveredDockTiles: new Set<string>(),
  discoveredTiles: new Set<string>(),
  discoveryTipQueue: [] as import("../client-discovery-tips/client-discovery-tips.js").DiscoveryTipId[], // see client-discovery-tips.ts
  autoSettleTargets: new Set<string>(),
  townRingGarrisons: new Map<string, import("../client-town-ring-garrison/client-town-ring-garrison.js").TownRingGarrison>(), // bounded there
  autoBuildTargets: new Map<string, BuildableStructureType>(),
  autoBuildOrphanedSince: new Map<string, number>(), // keys ⊆ autoBuildTargets, pruned each tick (client-process-auto-builds.ts)
  frontierSyncWaitUntilByTarget: new Map<string, number>(),
  // How many times processActionQueue has deferred a target while waiting for
  // its confirmed (non-optimistic) origin to resolve. Separate from the
  // per-entry `retries` field (which tracks failed dispatch attempts) so a
  // bounded cap can fall back to the optimistic origin without perturbing
  // dispatch-retry bookkeeping. Cleared whenever the target is dispatched or
  // dropped from the queue.
  confirmedOriginWaitAttemptsByTarget: new Map<string, number>(),
  // Last observed sample per muster tile key, used by predictedMusterAmount
  // (client-muster-prediction.ts) to interpolate displayed muster progress
  // between sparse server-pushed tile deltas. Re-anchored on every delta.
  musterAmountRateByTile: new Map<string, MusterRateSample>(),
  hasOwnedTileInCache: false,
  tileActionMenu: createInitialTileActionMenuState(),
  ...createInitialTargetingState(),
  warMusicHoldUntil: 0, // ms-until war music holds past the last combat signal — see client-war-music-signal.ts
  ...createInitialActivityDashboardState(),
  changelog: {
    open: false,
    seenAt: Number(storageGet(CLIENT_CHANGELOG_STORAGE_KEY)) || 0,
    scrollTop: 0
  },
  rendererPrompt: {
    dismissed: storageGet(RENDERER_PROMPT_STORAGE_KEY) === "1"
  },
  ...createBridgeDebugInitialState(),
  mapLoadStartedAt: Date.now(),
  firstChunkAt: 0,
  chunkFullCount: 0
});
export type ClientState = ReturnType<typeof createInitialState>;
