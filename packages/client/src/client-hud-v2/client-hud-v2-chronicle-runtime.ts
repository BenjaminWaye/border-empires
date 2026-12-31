// Chronicle screen runtime: draws the open tab, switches tabs, marks what was
// read as seen (activity watermark, release notes) and takes over the legacy
// activity dashboard, which never opens while the new HUD is on.

import { crestFor } from "../client-house-crest/client-house-crest.js";
import { regimentsLine } from "./client-hud-v2-regiments.js";
import { awayNewsSince, latestWelcomeBack, welcomeBackKey } from "../client-welcome-back/client-welcome-back.js";
import { acknowledgeActivitySeen, requestPersonalActivity, requestWorldPulse } from "../client-activity-dashboard/client-activity-dashboard-network.js";
import { activityPlayerNameLookup } from "../client-activity-dashboard/client-activity-dashboard-format.js";
import { activityDashboardUnreadCount } from "../client-activity-dashboard/client-activity-dashboard.js";
import { latestClientChangelogTimestamp, markClientChangelogSeen, unseenClientChangelogEntries } from "../client-changelog/client-changelog.js";
import { storageGet, storageSet } from "../client-state/client-storage.js";
import { CHRONICLE_DRAWER_SELECTOR, focusCamera, screen, screenCentre, writeHtml, type HudV2Deps } from "./client-hud-v2-context.js";
import { chronicleHeadHtml, chronicleHtml } from "./client-hud-v2-chronicle.js";
import { commissionableManifestCost } from "./client-hud-v2-manifest.js";
import { createChronicleSession, VISIT_AWAY_AFTER_MS } from "./client-hud-v2-chronicle-session.js";
import { chronicleProgressForState, chronicleRankMove } from "./client-hud-v2-chronicle-progress.js";
import { chronicleTabForDashboardView, chronicleTabsHtml, worldTabHtml, type ChronicleTab } from "./client-hud-v2-chronicle-tabs.js";
import { toggledUpdate, updateKey, updatesTabHtml } from "./client-hud-v2-chronicle-updates.js";
import { aheadTabHtml } from "./client-hud-v2-chronicle-ahead.js";
import { aheadChargesHtml } from "./client-hud-v2-chronicle-charges.js";
import { houseChargesWithLiveNames } from "../client-house-charges/client-house-charges-live-names.js";
import { visitForecast, type VisitForecast } from "../client-visit-forecast/client-visit-forecast.js";
import { visitAgenda, type AgendaItem } from "../client-visit-agenda/client-visit-agenda.js";
import { foundTowns, type FoundTowns } from "../client-town-list/client-found-towns.js";
import { agendaInputForState } from "../client-visit-agenda/client-visit-agenda-state.js";
import { plotPlacedBuildType } from "../client-tile-action-logic/client-town-tile-support-gate.js";
import { tileMenuGatedActions } from "../client-tile-menu-view/client-tile-menu-view.js";
import { forecastInputForState } from "../client-visit-forecast/client-visit-forecast-state.js";
import { myTowns } from "./client-hud-v2-town-runtime.js";
import { chronicleSurveyClick } from "./client-hud-v2-chronicle-surveys.js";
import { chronicleScoutFindClick } from "./client-hud-v2-chronicle-scout-chips.js";
import { chronicleHeadlineClick } from "./client-hud-v2-chronicle-headline-figures.js";
import { openMarches } from "./client-hud-v2-chronicle-open-marches.js";
import { chronicleRowLabel, showChronicleOnMap } from "./client-hud-v2-chronicle-show.js";
import { syncChronicleViewer } from "./client-hud-v2-chronicle-viewer.js";
import { nearestKnownDeposit } from "../client-hud/client-hud-economy-panel.js";
import { occupationSurveyController } from "../client-occupation-survey.js";
import type { Tile } from "../client-types.js";

// The newest release note the Chronicle has been opened past. Opening the Chronicle answers the button's badge:
// it read 117 after the player had read Yours, because unseen release notes only cleared on the Updates tab
// (playtest 2026-11-18). The Updates tab keeps its own count until it is opened.
/** When the player last came to the game: Chronicle losses after it happened while they were playing, not away. */
const chronicleSession = createChronicleSession({ document: typeof document === "undefined" ? undefined : document });

const visitSession = createChronicleSession({ document: typeof document === "undefined" ? undefined : document, awayAfterMs: VISIT_AWAY_AFTER_MS });

/** When this visit began, for the goodbye card: a few minutes away don't start a new one. */
export const visitStartedAt = (): number => visitSession.startedAt();

const CHRONICLE_BADGE_SEEN_KEY = "border-empires-chronicle-badge-seen-v1";
let badgeSeenAt: number | undefined;
const chronicleBadgeSeenAt = (): number => (badgeSeenAt ??= Number(storageGet(CHRONICLE_BADGE_SEEN_KEY)) || 0);

/** Test-only: forget the remembered badge watermark. */
export const resetChronicleBadgeSeenForTests = (): void => { badgeSeenAt = undefined; };

/** What the Chronicle button's badge counts: unread activity plus release notes newer than the last Chronicle open. */
export const chronicleBadgeCount = (state: HudV2Deps["state"]): number =>
  activityDashboardUnreadCount(state) + unseenClientChangelogEntries(Math.max(state.changelog.seenAt, chronicleBadgeSeenAt())).length;

const markChronicleBadgeSeen = (): void => {
  const latest = latestClientChangelogTimestamp();
  if (chronicleBadgeSeenAt() >= latest) return;
  badgeSeenAt = latest;
  storageSet(CHRONICLE_BADGE_SEEN_KEY, String(latest));
};

/** Draws the open tab, then brings the Show bar's count and arrows up to date with the list as it now stands. */
export const renderChronicle = (deps: HudV2Deps): void => {
  renderChronicleTab(deps);
  syncChronicleViewer();
};

const renderChronicleTab = (deps: HudV2Deps): void => {
  const { state } = deps;
  const dash = state.activityDashboard;
  const tab = screen.chronicleTab;
  markChronicleBadgeSeen();
  if (tab !== "updates") {
    screen.chronicleUpdatesBaseline = undefined;
    screen.chronicleOpenUpdate = undefined;
  } else screen.chronicleUpdatesBaseline ??= state.changelog.seenAt;
  const tabs = chronicleTabsHtml({
    tab,
    unreadActivity: activityDashboardUnreadCount(state),
    // While Updates is open its own badge would drop to 0 as soon as it is marked seen; keep the pinned count.
    unseenUpdates: unseenClientChangelogEntries(screen.chronicleUpdatesBaseline ?? state.changelog.seenAt).length
  });
  if (tab === "yours") {
    writeHtml("v2c-drawer", chronicleHtml({
      me: state.me,
      timeline: dash.timeline,
      loading: dash.loading,
      error: dash.error,
      rivalFilter: screen.chronicleRival,
      selectedId: screen.chronicleSelectedId,
      nameOf: activityPlayerNameLookup(state),
      colorOf: (id) => deps.ownerColor(id),
      crestOf: (id) => crestFor(state, id),
      techName: (id) => state.techCatalog.find((t) => t.id === id)?.name,
      nowMs: Date.now(),
      openTruceOffers: [...state.incomingTruceRequests, ...state.outgoingTruceRequests],
      awaySince: screen.chronicleAwaySince,
      awayUntil: chronicleSession.startedAt(),
      respawn: state.respawnNotice,
      welcomeBack: latestWelcomeBack(welcomeBackKey(state)),
      regiments: regimentsLine(state),
      openMarches: screen.chronicleAwaySince === undefined ? [] : openMarches(state.tiles, state.me, chronicleSession.startedAt(), awayNewsSince(screen.chronicleAwaySince, latestWelcomeBack(welcomeBackKey(state)))),
      manifest: { gold: state.gold, cost: commissionableManifestCost(state.techCatalog, new Set(state.techIds ?? []), new Set(state.techChoices ?? [])) },
      progress: chronicleProgressForState(state),
      rankMove: chronicleRankMove(state),
      surveys: occupationSurveyController.chronicleReports(state.techIds ?? [], (resource) => nearestKnownDeposit(state, resource === "GEMS" ? "CRYSTAL" : resource) !== undefined)
    }, tabs));
    if (dash.timeline) acknowledgeActivitySeen(state, state.bridgeDebugSeasonId, deps);
    return;
  }
  if (tab === "ahead") {
    const nowMs = Date.now();
    const ahead = aheadForecast(deps, nowMs);
    const charges = aheadChargesHtml(houseChargesWithLiveNames(state.houseCharges, state.playerNames), nowMs);
    writeHtml("v2c-drawer", `${chronicleHeadHtml(tabs)}${aheadTabHtml(ahead.forecast, ahead.agenda, charges, ahead.found)}`);
    return;
  }
  const body = tab === "world"
    ? worldTabHtml({ pulse: dash.worldPulse, loading: dash.worldPulseLoading, error: dash.worldPulseError, standings: { overall: state.leaderboard.overall, me: state.me } })
    : updatesTabHtml(screen.chronicleUpdatesBaseline ?? state.changelog.seenAt, screen.chronicleOpenUpdate);
  writeHtml("v2c-drawer", `${chronicleHeadHtml(tabs)}${body}`);
  if (tab === "updates" && unseenClientChangelogEntries(state.changelog.seenAt).length > 0) {
    markClientChangelogSeen(state, latestClientChangelogTimestamp(), storageSet);
  }
};

/**
 * Whether the town's own build rows offer a plot building now: the menu as the player sees it (tileMenuGatedActions,
 * so AFC recovery and the other construction gates count), whose rows are gated on a plot that takes them and on
 * the free slots after queued builds.
 */
export const townOffersPlotBuild = (deps: HudV2Deps, town: Tile): boolean => {
  const menuActionsForSingleTile = deps.actionFlow.menuActionsForSingleTile;
  if (!menuActionsForSingleTile) return false;
  return tileMenuGatedActions(town, { menuActionsForSingleTile, state: deps.state }).some((action) => !action.disabled && plotPlacedBuildType(action) !== undefined);
};

/** The forecast scans every tile for work in progress, so it is rebuilt at most this often while the tab is open. */
const AHEAD_MAX_AGE_MS = 5_000;
let aheadCache: { at: number; forecast: VisitForecast; agenda: AgendaItem[]; found: FoundTowns } | undefined;

const aheadForecast = (deps: HudV2Deps, nowMs: number): { forecast: VisitForecast; agenda: AgendaItem[]; found: FoundTowns } => {
  if (!aheadCache || nowMs - aheadCache.at >= AHEAD_MAX_AGE_MS || nowMs < aheadCache.at) {
    const towns = myTowns(deps, nowMs);
    aheadCache = { at: nowMs, forecast: visitForecast(forecastInputForState(deps.state, towns, nowMs)), agenda: visitAgenda(agendaInputForState(deps.state, towns, nowMs, (town) => townOffersPlotBuild(deps, town))), found: foundTowns(deps.state) };
  }
  return aheadCache;
};

/** Fetches what a tab shows the first time it is opened (the activity timeline refetches on every open). */
export const loadChronicleTab = (deps: HudV2Deps, tab: ChronicleTab): void => {
  // Opening the Chronicle or a tab rebuilds Ahead, so a decision just acted on is not still listed.
  aheadCache = undefined;
  if (tab === "yours") requestPersonalActivity(deps.state, deps);
  else if (tab === "world" && !deps.state.activityDashboard.worldPulse) requestWorldPulse(deps.state, deps);
};

/** Tab and release-note clicks inside the Chronicle; true when handled. */
export const chronicleTabClick = (deps: HudV2Deps, target: Element): boolean => {
  if (chronicleSurveyClick(deps, target)) return true;
  if (chronicleHeadlineClick(deps, target, () => renderChronicle(deps))) {
    syncChronicleViewer();
    return true;
  }
  if (chronicleScoutFindClick(deps, target, () => renderChronicle(deps))) return true;
  const ahead = target.closest<HTMLElement>("[data-v2-ahead-focus]");
  if (ahead) {
    const x = Number(ahead.dataset.x);
    const y = Number(ahead.dataset.y);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      // An agenda row is a decision: open the tile's own menu, where the action is.
      const tile = ahead.hasAttribute("data-v2-ahead-select") ? deps.state.tiles.get(`${deps.wrapX(x)},${deps.wrapY(y)}`) : undefined;
      if (tile) {
        // On a phone the tile sheet then replaces the Chronicle sheet (client-hud-v2-compact-screens.css): frame for it.
        focusCamera(deps, x, y, { ignoreBottomCovers: [CHRONICLE_DRAWER_SELECTOR] });
        const centre = screenCentre();
        deps.actionFlow.openSingleTileActionMenu(tile, centre.x, centre.y);
      } else {
        // A forecast's Show, or a decision on a tile not loaded yet: show the place, as the timeline's Show does.
        showChronicleOnMap(deps, [{ x, y }], chronicleRowLabel(ahead));
      }
      deps.renderHud();
    }
    return true;
  }
  const update = target.closest<HTMLElement>("[data-v2-update]")?.dataset.v2Update;
  if (update) {
    const baseline = screen.chronicleUpdatesBaseline ?? deps.state.changelog.seenAt;
    const newest = unseenClientChangelogEntries(baseline)[0];
    const newestUnread = newest ? updateKey(newest) : undefined;
    screen.chronicleOpenUpdate = toggledUpdate(screen.chronicleOpenUpdate, newestUnread, update);
    renderChronicle(deps);
    return true;
  }
  const tab = target.closest<HTMLElement>("[data-v2-chronicle-tab]")?.dataset.v2ChronicleTab;
  if (tab !== "yours" && tab !== "ahead" && tab !== "world" && tab !== "updates") return false;
  aheadCache = undefined;
  screen.chronicleTab = tab;
  loadChronicleTab(deps, tab);
  renderChronicle(deps);
  return true;
};

/**
 * The legacy dashboard opens itself on login (new activity, else unseen release notes) and from its old
 * buttons. Under the new HUD that becomes the Chronicle on the same tab; returns the tab to open, or undefined.
 * It never interrupts a screen that is already open: every timeline refetch (each Chronicle open, a reconnect)
 * re-runs that auto-open logic, which would otherwise flip an open Chronicle to Updates or replace the Manifest.
 */
export const takeOverLegacyDashboard = (state: HudV2Deps["state"], openScreenId: string | null): ChronicleTab | undefined => {
  if (!state.activityDashboard.open) return undefined;
  state.activityDashboard.open = false;
  // A fallen House hears that first, with Redeploy: the Chronicle opened over it (playtest 2026-12-31, pt-grandparent).
  return openScreenId || state.houseLandless === true ? undefined : chronicleTabForDashboardView(state.activityDashboard.activeView);
};
