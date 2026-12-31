// Screen router for the new HUD. Manifest, AFC upgrades, Diplomacy and Ranks
// share one full-screen frame over the darkened map; Chronicle is a drawer
// over the live map; town and battle have their own runtimes. Opening one
// hides the map HUD (CSS, keyed off body classes set in the context module).

import { houseDirection } from "../client-ai-envoy/client-ai-envoy-contact.js";
import { crestFor } from "../client-house-crest/client-house-crest.js";
import { profileCrestClick, profileCrestFields } from "./client-hud-v2-profile-crest.js";
import { profileCourtFields } from "./client-hud-v2-profile-court.js";
import { counterOfferScreenInput } from "../client-alliance/client-alliance-counter-offer.js";
import { diplomacyTradeDepsFor, openDiplomacyTradeScreen } from "../client-diplomacy-trade/client-diplomacy-trade.js";
import { battleClick, battleEscape, renderBattle } from "./client-hud-v2-battle-runtime.js";
import { chronicleTabClick, loadChronicleTab, renderChronicle } from "./client-hud-v2-chronicle-runtime.js";
import { chronicleViewerClick, syncChronicleViewer } from "./client-hud-v2-chronicle-viewer.js";
import { backToChronicle, CHRONICLE_SHOWING_BAR_HTML, chronicleRowShowClick, isShowingChronicleRow } from "./client-hud-v2-chronicle-show.js";
import {
  clearScreen,
  focusCamera,
  forgetWritten,
  FRAME_SKELETON,
  screen,
  setScreen,
  writeHtml,
  type HudV2Deps,
  type HudV2ScreenId
} from "./client-hud-v2-context.js";
import { dealPactClick, dealPactHtml } from "./client-hud-v2-diplomacy-pact.js";
import { dealContactIds, dealFactsText, dealSkeletonHtml, diplomacyListHtml, diplomacyResponseMessage, empireStance, unmetDealHtml } from "./client-hud-v2-diplomacy.js";
import { coinShortText } from "./client-hud-v2-next-step.js";
import { sweepTower } from "./client-hud-v2-sweep-pointer.js";
import { manufactoryPointer } from "./client-hud-v2-manufactory-pointer.js";
import { SCREEN_HINTS } from "./client-hud-v2-hints.js";
import { MANIFEST_JUMP_HTML, MANIFEST_LEGEND_HTML, manifestDetailHtml, manifestHeadRightHtml, manifestTreeHtml, ownedWithPending } from "./client-hud-v2-manifest.js";
import { clientManifestSlotNeeds } from "../client-manifest-detail/client-manifest-slot-needs.js";
import { manifestClick, revealManifestSelection } from "./client-hud-v2-manifest-click.js";
import { forgetSeenEmpireTile, hasSeenEmpireTile, nearestSeenEmpireTile } from "../client-empire-map-focus/client-empire-map-focus.js";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { empireCoinIncome } from "../client-coin-income/client-coin-income.js";
import { warOpponentIds } from "../client-alliance/client-war-status.js";
import { crestClosesProfile, profileHtml, type ProfileRelation } from "./client-hud-v2-profile.js";
import { insurgentsProfileHtml, isInsurgentsProfileId } from "./client-hud-v2-insurgents-profile.js";
import { pendingTechCommissionId } from "../client-tech-commission/client-tech-commission.js";
import { ranksBannerHtml, ranksBodyHtml } from "./client-hud-v2-ranks.js";
import { closeTownScreen, renderTownScreen } from "./client-hud-v2-town-runtime.js";
import { cancelTownPlotPick } from "./client-hud-v2-town-plot-pick.js";
import { townClick } from "./client-hud-v2-town-click.js";
import { renderTownsScreen, townsClick } from "./client-hud-v2-towns-runtime.js";
import { regimentsClick, renderRegimentsScreen } from "./client-hud-v2-regiments.js";
import { refreshMetPlayerIds } from "../client-alliance/client-met-players.js";
import { houseChargesWithLiveNames } from "../client-house-charges/client-house-charges-live-names.js";
import { allyStatusLabel } from "../client-fealty/client-fealty.js";
import { recordedFealtyLookupFor, standingOathFor } from "../client-fealty/client-fealty-recorded.js";
import { fealtyAcceptSent, fealtyAcceptState, secondLiegeNote, secondLiegeTapArms } from "../client-fealty/client-second-liege.js";
import { ownPublicProfileShareView } from "../client-public-house/client-public-house-share.js";
import { getGuestSave } from "../client-guest-save/client-guest-save.js";
import { houseActivityOf } from "../client-house-threads/client-house-thread-state.js";
import { houseThreadClick, leaveHouseThread, renderHouseThread, syncHouseThreads } from "../client-house-threads/client-house-thread-runtime.js";

const TITLES: Partial<Record<HudV2ScreenId, string>> = { manifest: "Manifest", afc: "AFC Upgrades", diplomacy: "Diplomacy", ranks: "The Duke's Seat", towns: "Towns", regiments: "Regiments" };

/** Which body is in the frame now, so the diplomacy deal (hosting foreign DOM) is never rewritten under itself. */
let bodyMode = "";
/** Where the Diplomacy list was scrolled when a deal opened, restored on the way back (playtest: it jumped to the top after every deal). */
let diplomacyListScrollTop = 0;

const nameOf = (deps: HudV2Deps, id: string): string => deps.state.playerNames.get(id) ?? "";

/** Screens a profile can be opened from and returns to when closed. */
const PROFILE_RETURNS: ReadonlySet<HudV2ScreenId> = new Set<HudV2ScreenId>(["manifest", "afc", "diplomacy", "ranks", "chronicle"]);
let profileReturn: HudV2ScreenId | undefined;
/** The deal a profile was opened from (its header's Profile link), reopened when the profile closes. */
let profileReturnDeal: string | undefined;

export const openScreen = (deps: HudV2Deps, id: HudV2ScreenId, options: { diplomacyTarget?: string } = {}): void => {
  if (screen.id === "town") deps.actionFlow.hideTileActionMenu();
  const from = screen.id;
  const fromDeal = screen.diplomacyTargetId;
  if (screen.id && screen.id !== id) closeScreen(deps, { toMap: true });
  if (id === "profile") profileReturn = deps.state.activePlayerProfileId !== deps.state.me && from && PROFILE_RETURNS.has(from) ? from : undefined;
  if (id === "profile") profileReturnDeal = profileReturn === "diplomacy" ? fromDeal : undefined;
  if (id === "chronicle") {
    setScreen("chronicle", `<aside class="v2c-drawer" id="v2c-drawer" aria-label="Chronicle"></aside>${CHRONICLE_SHOWING_BAR_HTML}`);
    screen.chronicleUpdatesBaseline = undefined;
    screen.chronicleOpenUpdate = undefined;
    screen.chronicleAwaySince = deps.state.activitySeen.lastActivitySeenAt;
    loadChronicleTab(deps, screen.chronicleTab);
  } else {
    setScreen(id, FRAME_SKELETON);
    bodyMode = "";
    writeHtml("v2s-title", TITLES[id] ?? "");
    writeHtml("v2s-hint", SCREEN_HINTS[id] ?? "");
  }
  if (id === "afc") {
    deps.state.activePanel = "domains";
  } else if (deps.state.activePanel) {
    deps.state.activePanel = null;
  }
  if (id === "diplomacy") screen.diplomacyTargetId = options.diplomacyTarget;
  renderScreen(deps);
  deps.renderHud();
};

/** Closes the open screen. A profile goes back to the screen it was opened from unless `toMap`. */
export const closeScreen = (deps: HudV2Deps, options: { toMap?: boolean } = {}): void => {
  const id = screen.id;
  if (!id) return;
  if (id === "town") {
    closeTownScreen();
    deps.actionFlow.hideTileActionMenu();
    return;
  }
  if (id === "battle") {
    battleEscape();
    return;
  }
  if (id === "afc" && deps.state.activePanel === "domains") deps.state.activePanel = null;
  // A row shown from the Chronicle: its ring goes with it.
  if (id === "chronicle") backToChronicle(deps.state);
  const back = id === "profile" && deps.state.activePlayerProfileId !== deps.state.me && !options.toMap ? profileReturn : undefined;
  const backDeal = back === "diplomacy" ? profileReturnDeal : undefined;
  if (id === "profile") {
    deps.state.activePlayerProfileId = undefined;
    profileReturn = undefined;
    profileReturnDeal = undefined;
  }
  document.querySelector(".diplomacy-trade-overlay")?.remove();
  screen.diplomacyTargetId = undefined;
  bodyMode = "";
  clearScreen();
  if (back) openScreen(deps, back, backDeal ? { diplomacyTarget: backDeal } : {});
  else deps.renderHud();
};

/** Your crest toggles your profile like a bubble toggles its screen. Straight to the map, not back to the screen (e.g. Manifest) the profile was opened over. */
export const closeProfileFromCrest = (deps: HudV2Deps): boolean => {
  if (!crestClosesProfile(deps.state.activePlayerProfileId, deps.state.me, screen.id)) return false;
  closeScreen(deps, { toMap: true });
  return true;
};

/** Shared tile links request a tech detail; desktop HUD v2 owns its destination. */
export const openRequestedTechDetail = (deps: HudV2Deps): void => {
  const { state } = deps;
  if (state.activePanel !== "tech" || !state.techDetailOpen || !state.techUiSelectedId) return;
  screen.manifestSelectedId = state.techUiSelectedId;
  const tech = state.techCatalog.find(entry => entry.id === state.techUiSelectedId);
  if (tech?.branch) screen.manifestClosedLanes.delete(tech.branch);
  state.techDetailOpen = false;
  openScreen(deps, "manifest");
  revealManifestSelection();
};

/** The tree is rebuilt only when what it shows changes, not on every HUD tick. */
let manifestKey = "";

const renderManifest = (deps: HudV2Deps): void => {
  const nextCost = deps.state.techCatalog.find((t) => !deps.state.techIds.includes(t.id))?.requirements.gold ?? 0;
  const pendingId = pendingTechCommissionId(deps.state, Date.now());
  const netPerMinute = empireCoinIncome(deps.state).netPerMinute;
  const manufactory = manufactoryPointer(), tower = sweepTower(deps.state);
  const key = [coinShortText(deps.state.gold, nextCost, netPerMinute), manufactory ? `${manufactory.x},${manufactory.y}` : "", tower ? `${tower.x},${tower.y}` : "", pendingId, deps.state.pendingTechUnlockInDoubt, deps.state.techIds.join(","), deps.state.techChoices.join(","), deps.state.techCatalog.filter((t) => t.requirements.canResearch).length, deps.state.techCatalog.length, screen.manifestSelectedId, [...screen.manifestClosedLanes].join(","), deps.state.gold >= nextCost, nextCost, bodyMode, JSON.stringify(deps.state.resourceSlots.supply), JSON.stringify(deps.state.resourceSlots.demand), deps.state.domainIds.join(",")].join("|");
  if (key === manifestKey) return;
  manifestKey = key;
  const owned = ownedWithPending(deps.state.techIds, deps.state.pendingTechUnlockInDoubt ? "" : pendingId);
  const techs = deps.state.techCatalog;
  const afcTier = Math.max(0, ...techs.filter((t) => owned.has(t.id)).map((t) => t.tier));
  const input = { techs, owned, selectedId: screen.manifestSelectedId, closedLanes: screen.manifestClosedLanes, gold: deps.state.gold, afcTier, choices: new Set(deps.state.techChoices), pendingId, netPerMinute, manufactory, sweepTower: tower, slotNeedsFor: clientManifestSlotNeeds(deps.state) };
  writeHtml("v2s-head-right", manifestHeadRightHtml(input));
  const opening = bodyMode !== "manifest";
  if (opening) {
    writeHtml("v2s-body", `${MANIFEST_JUMP_HTML}<div class="v2m-scroll" id="v2m-scroll" data-v2-scroll="manifest"></div>${MANIFEST_LEGEND_HTML}<div class="v2m-detail" id="v2m-detail"></div>`);
    bodyMode = "manifest";
    forgetWritten("v2m-scroll", "v2m-detail");
  }
  writeHtml("v2m-scroll", manifestTreeHtml(input));
  writeHtml("v2m-detail", manifestDetailHtml(input));
  if (opening) revealManifestSelection();
};

const renderRanks = (deps: HudV2Deps): void => {
  const lb = deps.state.leaderboard;
  const input = {
    me: deps.state.me,
    objectives: deps.state.seasonVictory,
    winner: deps.state.seasonWinner,
    overall: lb.overall,
    selfOverall: lb.selfOverall,
    nameOf: (id: string) => nameOf(deps, id),
    colorOf: (id: string) => deps.ownerColor(id),
    crestOf: (id: string) => crestFor(deps.state, id),
    oathWith: standingOathFor(deps.state),
    longestRoad: deps.state.liveLongestRoad
  };
  writeHtml("v2s-head-right", ranksBannerHtml(input));
  bodyMode = "ranks";
  writeHtml("v2s-body", ranksBodyHtml(input));
};

const renderDiplomacy = (deps: HudV2Deps): void => {
  const { state } = deps;
  const target = screen.diplomacyTargetId;
  writeHtml("v2s-head-right", "");
  if (!target) {
    const fromDeal = bodyMode.startsWith("deal:");
    bodyMode = "list";
    leaveHouseThread();
    writeHtml("v2s-body", diplomacyListHtml({
      me: state.me,
      resourceOffers: state.resourceTradeOffers,
      resourceAgreements: state.resourceTradeAgreements,
      metPlayerIds: refreshMetPlayerIds(state),
      allies: state.allies,
      activeTruces: state.activeTruces,
      incomingAlliance: state.incomingAllianceRequests,
      incomingTruce: state.incomingTruceRequests,
      outgoingAlliance: state.outgoingAllianceRequests,
      outgoingTruce: state.outgoingTruceRequests,
      leaderboard: state.leaderboard.overall,
      warPlayerIds: warOpponentIds(state, Date.now()),
      nameOf: (id) => nameOf(deps, id),
      fealtyWith: recordedFealtyLookupFor(state),
      liegeNoteFor: (r) => secondLiegeNote(state, r, (id) => nameOf(deps, id)),
      fealtyAcceptStateOf: (id) => fealtyAcceptState(id, Date.now()),
      colorOf: (id) => deps.ownerColor(id),
      crestOf: (id) => crestFor(state, id),
      activityOf: (id) => houseActivityOf(state, id),
      unreadOf: (id) => state.houseThreads.unread.get(id) ?? 0,
      nowMs: Date.now()
    }));
    syncHouseThreads(state, deps.sendGameMessage, Date.now(), true);
    const list = fromDeal ? document.querySelector<HTMLElement>("[data-v2-scroll='diplomacy']") : null;
    if (list) list.scrollTop = diplomacyListScrollTop;
    return;
  }
  // Deals need contact: every way in (list, Rivals, profile, tile menu) lands here, so an unmet House offers nothing.
  if (!hasDealContact(state, target)) {
    if (bodyMode !== `unmet:${target}`) document.querySelector(".diplomacy-trade-overlay")?.remove();
    bodyMode = `unmet:${target}`;
    writeHtml("v2s-body", unmetDealHtml(nameOf(deps, target) || "Empire", dealFacts(deps, target, "Not met"), target));
    return;
  }
  if (bodyMode !== `deal:${target}`) {
    writeHtml("v2s-body", dealSkeletonHtml(nameOf(deps, target) || "Empire", dealFacts(deps, target), target));
    bodyMode = `deal:${target}`;
    forgetWritten("v2d-pact");
    hostTradeView(deps, target);
  }
  const fealty = recordedFealtyLookupFor(state)(target);
  const allyLabel = { allyLabel: allyStatusLabel(fealty) };
  writeHtml("v2d-pact", dealPactHtml({ targetId: target, allies: state.allies, activeTruces: state.activeTruces, activeAllianceBreaks: state.activeAllianceBreaks, nowMs: Date.now(), ...allyLabel }));
  renderHouseThread(deps, target);
};

const rememberDiplomacyListScroll = (): void => {
  const list = document.querySelector<HTMLElement>("[data-v2-scroll='diplomacy']");
  if (list) diplomacyListScrollTop = list.scrollTop;
};

/** Whether a deal can be offered to this empire (client-hud-v2-diplomacy.ts dealContactIds). */
const hasDealContact = (state: HudV2Deps["state"], id: string): boolean =>
  dealContactIds({ me: state.me, metPlayerIds: refreshMetPlayerIds(state), allies: state.allies, activeTruces: state.activeTruces, warPlayerIds: warOpponentIds(state, Date.now()), resourceOffers: state.resourceTradeOffers, resourceAgreements: state.resourceTradeAgreements }).has(id);

/** The relation and both tile counts, for the deal's top line (the trade view shows goods, not standing). */
const dealFacts = (deps: HudV2Deps, target: string, relation?: string): string => {
  const { state } = deps;
  const tilesOf = (id: string): number | undefined =>
    (state.leaderboard.overall.find((e) => e.id === id) ?? (id === state.me ? state.leaderboard.selfOverall : undefined))?.tiles;
  const stance = empireStance(target, { allies: state.allies, activeTruces: state.activeTruces, nowMs: Date.now(), warPlayerIds: warOpponentIds(state, Date.now()), fealtyWith: recordedFealtyLookupFor(state) });
  const theirs = tilesOf(target), mine = tilesOf(state.me);
  return dealFactsText(relation ?? (stance.kind === "met" ? "" : stance.label), theirs, mine);
};

/** Opens the existing trade view and moves it into the deal's middle column; closing it returns to the list. */
const hostTradeView = (deps: HudV2Deps, targetId: string, input?: Parameters<typeof openDiplomacyTradeScreen>[0]): void => {
  const { state } = deps;
  const offer = input ?? { targetName: nameOf(deps, targetId), targetPlayerId: targetId, kind: state.resourceTradeHoldings ? "trade" as const : "truce" as const, durationHours: 24 as const };
  // The deal view closes on send, back to the list, where the offer shows under Sent / "offer sent"; no card.
  const send = (payload: unknown, notSignedInMessage: string): boolean => deps.sendGameMessage(payload, notSignedInMessage);
  openDiplomacyTradeScreen(offer, diplomacyTradeDepsFor(state, send));
  const host = document.getElementById("v2s-dip-host");
  const overlay = document.querySelector<HTMLElement>(".diplomacy-trade-overlay");
  if (!host || !overlay) return;
  host.appendChild(overlay);
  new MutationObserver((_, observer) => {
    if (host.querySelector(".diplomacy-trade-overlay")) return;
    observer.disconnect();
    if (screen.id === "diplomacy" && screen.diplomacyTargetId === targetId) {
      screen.diplomacyTargetId = undefined;
      renderScreen(deps);
    }
  }).observe(host, { childList: true });
};


const profileRelation = (state: HudV2Deps["state"], id: string): ProfileRelation => {
  if (id === state.me) return { kind: "self" };
  if (state.allies.includes(id)) return { kind: "ally", label: allyStatusLabel(recordedFealtyLookupFor(state)(id)) };
  const truce = state.activeTruces.find((t) => t.otherPlayerId === id && t.endsAt > Date.now());
  if (truce) return { kind: "truce", endsAt: truce.endsAt };
  return warOpponentIds(state, Date.now()).has(id) ? { kind: "war" } : { kind: "none" };
};

const renderProfile = (deps: HudV2Deps): void => {
  const { state } = deps;
  const id = state.activePlayerProfileId;
  if (!id) return;
  const self = id === state.me;
  if (self) profileReturn = undefined;
  writeHtml("v2s-back-label", profileReturn ? TITLES[profileReturn] ?? "Chronicle" : "Map");
  if (isInsurgentsProfileId(id)) {
    // Not a House: explain who they are instead of an empty profile.
    writeHtml("v2s-title", "Insurgents");
    writeHtml("v2s-hint", "");
    bodyMode = "profile";
    writeHtml("v2s-body", insurgentsProfileHtml({ id, mapFocus: hasSeenEmpireTile({ tiles: state.tiles, discoveredTiles: state.discoveredTiles, ownerId: id, revision: state.tilesRevision, chunkCount: state.chunkFullCount }) ? "seen" : "unseen" }));
    return;
  }
  const social = state.socialViewByPlayerId.get(id);
  const name = nameOf(deps, id) || "Empire";
  writeHtml("v2s-title", self ? "Your Empire" : "Profile");
  writeHtml("v2s-hint", self ? SCREEN_HINTS.profile ?? "" : "");
  bodyMode = "profile";
  writeHtml("v2s-body", profileHtml({
    id,
    name,
    color: deps.ownerColor(id),
    ...profileCrestFields(state, id, self), ...profileCourtFields(state, self),
    relation: profileRelation(state, id),
    ...(self || hasDealContact(state, id) ? {} : { notMet: true }),
    entry: state.leaderboard.overall.find((e) => e.id === id),
    career: state.careerStatsByPlayerId.get(id),
    chargeCards: state.houseChargeCardsByPlayerId.get(id),
    holdings: state.galaxyHoldingsByPlayerId.get(id),
    pacts: self ? { allies: state.allies, activeTruces: state.activeTruces, ...(state.allianceFealty ? { allianceFealty: { ...state.allianceFealty } } : {}) } : social,
    truceBreaks: self ? state.truceBreaksThisSeason : social === "loading" || social === undefined ? social : social.truceBreaksThisSeason,
    nameOf: (other) => nameOf(deps, other) || undefined,
    nowMs: Date.now(),
    ...(self ? {} : { mapFocus: hasSeenEmpireTile({ tiles: state.tiles, discoveredTiles: state.discoveredTiles, ownerId: id, revision: state.tilesRevision, chunkCount: state.chunkFullCount }) ? "seen" : "unseen", direction: houseDirection(id) }),
    ...(self ? { combat: { attack: state.modBreakdown.attack ?? [], defense: state.modBreakdown.defense ?? [] }, houseCharges: houseChargesWithLiveNames(state.houseCharges, state.playerNames) ?? null, ...(state.achievements ? { achievements: state.achievements } : {}), ownNetCoinPerMinute: empireCoinIncome(state).netPerMinute, share: state.authIsGuest && getGuestSave() ? "guest" : ownPublicProfileShareView() } : {})
  }));
};

/** Panels opened from the always-visible bar or orb, which sit above an open screen instead of being closed by it. */
const SCREEN_SAFE_PANELS: ReadonlySet<string> = new Set(["settings", "manpower", "economy", "defensibility", "charges"]);

/** Renders the open screen; called on the HUD's timer and after clicks. */
export const renderScreen = (deps: HudV2Deps): void => {
  // Legacy flows (a commission, a request) can reopen their side panel; the open screen replaces it.
  if (screen.id && screen.id !== "afc" && screen.id !== "town" && deps.state.activePanel && !SCREEN_SAFE_PANELS.has(deps.state.activePanel)) {
    deps.state.activePanel = null;
    deps.renderHud();
  }
  switch (screen.id) {
    case "manifest": return renderManifest(deps);
    case "ranks": return renderRanks(deps);
    case "towns":
      bodyMode = "towns";
      return renderTownsScreen(deps);
    case "regiments": return renderRegimentsScreen(deps);
    case "diplomacy": return renderDiplomacy(deps);
    case "chronicle": return renderChronicle(deps);
    case "town": return renderTownScreen(deps);
    case "battle": return renderBattle(deps);
    case "profile": return renderProfile(deps);
    case "afc":
      if (deps.state.activePanel !== "domains") closeScreen(deps);
      return;
    default:
      return;
  }
};

const respondToRequest = (deps: HudV2Deps, kind: "alliance" | "truce", verb: "ACCEPT" | "REJECT" | "CANCEL", requestId: string): void => {
  const sent = deps.sendGameMessage(diplomacyResponseMessage(kind, verb, requestId), kind === "alliance" ? "Finish sign-in before responding to alliance requests." : "Finish sign-in before responding to truces.");
  if (sent && kind === "alliance" && verb === "ACCEPT") { fealtyAcceptSent(requestId, Date.now()); renderScreen(deps); }
};

/** Clicks inside an open screen; true when handled. */
export const screenClick = (deps: HudV2Deps, target: Element): boolean => {
  if (!screen.id) return false;
  if (screen.id === "battle" && battleClick(deps, target)) return true;
  if (target.closest("[data-v2-close]")) {
    closeScreen(deps);
    return true;
  }
  if (profileCrestClick(deps.renderHud, target)) return true;
  if (target.closest("[data-v2-open-charges]")) {
    if (deps.state.activePanel !== "charges") deps.setActivePanel("charges");
    deps.renderHud();
    return true;
  }
  const diplomacyWith = target.closest<HTMLElement>("[data-v2-profile-diplomacy]")?.dataset.v2ProfileDiplomacy;
  if (diplomacyWith) {
    openScreen(deps, "diplomacy", { diplomacyTarget: diplomacyWith });
    return true;
  }
  const showOnMap = target.closest<HTMLElement>("[data-v2-profile-show-map]")?.dataset.v2ProfileShowMap;
  if (showOnMap) {
    const { state } = deps;
    const tile = nearestSeenEmpireTile({ tiles: state.tiles, discoveredTiles: state.discoveredTiles, ownerId: showOnMap, from: { x: state.camX, y: state.camY }, worldWidth: WORLD_WIDTH, worldHeight: WORLD_HEIGHT });
    if (tile) {
      closeScreen(deps, { toMap: true });
      focusCamera(deps, tile.x, tile.y);
    } else forgetSeenEmpireTile(); // stale "seen" label: rescan so the re-render shows "Land not on your map yet"
    deps.renderHud();
    return true;
  }
  if (manifestClick(deps, target, () => renderScreen(deps), () => closeScreen(deps, { toMap: true }))) return true;
  if (dealPactClick(deps, target)) return true;
  if (houseThreadClick(deps, target, screen.id === "diplomacy" ? screen.diplomacyTargetId : undefined)) return true;
  const open = target.closest<HTMLElement>("[data-v2-dip-open]");
  if (open) {
    rememberDiplomacyListScroll();
    screen.diplomacyTargetId = open.dataset.v2DipOpen;
    renderScreen(deps);
    return true;
  }
  if (target.closest("[data-v2-dip-back]")) {
    const overlay = document.querySelector(".diplomacy-trade-overlay");
    // The trade view's removal returns to the list (hostTradeView); an unmet House's read-only deal has none.
    if (overlay) overlay.remove();
    else { screen.diplomacyTargetId = undefined; renderScreen(deps); }
    return true;
  }
  const accept = target.closest<HTMLElement>("[data-v2-dip-accept]");
  const reject = target.closest<HTMLElement>("[data-v2-dip-reject]");
  const cancel = target.closest<HTMLElement>("[data-v2-dip-cancel]");
  const respond = accept ?? reject ?? cancel;
  if (respond) {
    const kind = (respond.dataset.v2DipAccept ?? respond.dataset.v2DipReject ?? respond.dataset.v2DipCancel) === "alliance" ? "alliance" : "truce";
    if (accept && kind === "alliance" && secondLiegeTapArms(deps.state, respond.dataset.requestId ?? "", Date.now())) { renderScreen(deps); return true; }
    respondToRequest(deps, kind, accept ? "ACCEPT" : reject ? "REJECT" : "CANCEL", respond.dataset.requestId ?? "");
    return true;
  }
  const counter = target.closest<HTMLElement>("[data-v2-dip-counter]");
  if (counter) {
    const kind = counter.dataset.v2DipCounter === "alliance" ? "alliance" : "truce";
    const input = counterOfferScreenInput(kind, counter.dataset.requestId ?? "", {
      playerNameForOwner: (id) => (id ? deps.state.playerNames.get(id) : undefined),
      state: deps.state
    });
    if (!input) return true;
    // No profile link on a counter: the round trip would reopen it as a plain new offer, not a counter.
    rememberDiplomacyListScroll();
    screen.diplomacyTargetId = input.targetPlayerId;
    writeHtml("v2s-body", dealSkeletonHtml(input.targetName, input.targetPlayerId ? dealFacts(deps, input.targetPlayerId) : ""));
    bodyMode = `deal:${input.targetPlayerId}`;
    forgetWritten("v2d-pact");
    hostTradeView(deps, input.targetPlayerId, input);
    renderScreen(deps);
    return true;
  }
  if (screen.id === "regiments" && regimentsClick(deps, target, () => closeScreen(deps, { toMap: true }))) return true;
  if (screen.id === "towns" && townsClick(deps, target, () => closeScreen(deps, { toMap: true }))) return true;
  const chronicle = { press: (stop: HTMLElement) => { screenClick(deps, stop); }, back: () => backToChronicle(deps.state), close: () => closeScreen(deps) };
  if (screen.id === "chronicle" && chronicleViewerClick(target, chronicle)) {
    deps.requestViewRefresh();
    return true;
  }
  if (chronicleTabClick(deps, target)) {
    syncChronicleViewer();
    return true;
  }
  const filter = target.closest<HTMLElement>("[data-v2-chronicle-filter]");
  if (filter) {
    screen.chronicleRival = filter.dataset.v2ChronicleFilter ?? "";
    renderScreen(deps);
    return true;
  }
  if (chronicleRowShowClick(deps, target, () => renderScreen(deps))) {
    syncChronicleViewer();
    return true;
  }
  if (screen.id === "town") return townClick(deps, target, closeScreen);
  return false;
};

/** Esc while a screen is open; true when it handled the key. Foreign dialogs (effort sheet, trade view) handle their own. */
export const screenEscape = (deps: HudV2Deps): boolean => {
  if (!screen.id) return false;
  if (document.querySelector(".effort-confirm-overlay, .break-pact-overlay") || cancelTownPlotPick(deps)) return true;
  if (screen.id === "diplomacy" && screen.diplomacyTargetId) {
    if (!document.querySelector(".diplomacy-trade-overlay")) {
      screen.diplomacyTargetId = undefined;
      renderScreen(deps);
    }
    return true;
  }
  // Looking at a Chronicle row on the map: a tile sheet opened there closes first, then Esc / back returns to the
  // list, and only then closes the Chronicle.
  if (screen.id === "chronicle" && isShowingChronicleRow()) {
    if (document.querySelector("#hud-v2-tile:not([hidden])")) deps.actionFlow.hideTileActionMenu();
    else backToChronicle(deps.state);
    deps.requestViewRefresh();
    deps.renderHud();
    return true;
  }
  closeScreen(deps);
  return true;
};
