import { applyAfcStateMessage } from "../client-afc-upgrades/client-afc-state.js";
import { describeDiplomacyTermsForRecipient } from "@border-empires/shared";

import { storageGet, storageSet } from "../client-state/client-state.js";
import { offeredTruceEndsAt } from "../client-diplomacy-trade/client-treaty-requests.js";
import { socialRemainingLabel } from "../client-panel-html/client-panel-html.js";
import type { ClientState } from "../client-state/client-state.js";
import type { ActiveAllianceBreakView, ActiveTruceView, AllianceRequest, RecentAllianceBreakView, TruceRequest } from "../client-types.js";
import { incomingAllianceHeadline, type FealtyStanding } from "../client-fealty/client-fealty.js";
import { allianceAnswerCounterpart, fealtyAnnouncement, fealtyAnswerTitle } from "../client-fealty/client-fealty-announcement.js";
import { allianceFealtyFromMessage, recordedFealtyLookupFor, recordedFealtyStanding } from "../client-fealty/client-fealty-recorded.js";
import { showDealMarker, type DealAnchorState } from "../client-action-markers/client-deal-marker.js";

type DiplomacyNotificationState = Pick<ClientState, "me" | "notifiedIncomingDiplomacyRequestIds" | "notifiedDiplomacyIdsLoadedFor">;

// An offer reads with the side the gateway recorded when it was sent (client-fealty-recorded.ts).
const offerStanding = (state: Partial<Pick<ClientState, "me">>, request: AllianceRequest): FealtyStanding | undefined =>
  recordedFealtyStanding(request.fealty, state.me ?? "", request.fromPlayerId);

// Diplomacy no longer takes over the map with the capture popup: offers wait
// in the offer dock (client-diplomacy-offer-dock) and everything that already
// happened goes to the Activity feed and the Chronicle timeline. The one
// exception is a rival breaking a truce with you: you can be attacked now.
type DiplomacyNotificationDeps = {
  pushFeed: (message: string, type: "alliance", severity: "info" | "success" | "warn" | "error") => void;
  showCaptureAlert: (title: string, detail: string, tone: "info" | "success" | "error" | "warn") => void;
};

const senderName = (request: { fromName?: string; fromPlayerId: string }): string =>
  request.fromName?.trim() || request.fromPlayerId.slice(0, 8);

// " (Milo pays 50 coin; you pay 20 coin)" when the offer carries terms.
const termsSuffix = (request: AllianceRequest | TruceRequest): string => {
  const terms = describeDiplomacyTermsForRecipient(request.terms, senderName(request));
  return terms ? ` (${terms})` : "";
};

const allianceDetail = (request: AllianceRequest, standing?: FealtyStanding): string =>
  `${senderName(request)} ${incomingAllianceHeadline(standing)}${termsSuffix(request)}.`;

// A new truce runs from the offer (offeredTruceEndsAt), so the line says what is left now: "a 12h
// truce" read wrong when an unseen offer was replayed at login hours later (playtest run 5).
const truceDetail = (request: TruceRequest, nowMs: number): string => {
  if (request.extendsTruce) return `${senderName(request)} offered to extend your truce by ${request.durationHours}h${termsSuffix(request)}.`;
  const endsAt = offeredTruceEndsAt(request);
  const left = endsAt === undefined ? "" : ` · ${socialRemainingLabel(endsAt, nowMs)} left`;
  return `${senderName(request)} offered a truce${left}${termsSuffix(request)}.`;
};

const STORAGE_KEY = (playerId: string): string => `be:diplomacy:notified:${playerId}`;
const MAX_STORED = 500;

const ensureLoaded = (state: DiplomacyNotificationState): void => {
  if (state.notifiedDiplomacyIdsLoadedFor === state.me || !state.me) return;
  state.notifiedDiplomacyIdsLoadedFor = state.me;
  state.notifiedIncomingDiplomacyRequestIds.clear();
  try {
    const raw = storageGet(STORAGE_KEY(state.me));
    const parsed: unknown = JSON.parse(raw ?? "[]");
    const stored = Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
    for (const id of stored) state.notifiedIncomingDiplomacyRequestIds.add(id);
  } catch {
    storageSet(STORAGE_KEY(state.me), "[]");
  }
};

const persistIds = (state: DiplomacyNotificationState): void => {
  if (!state.me) return;
  const entries = [...state.notifiedIncomingDiplomacyRequestIds];
  storageSet(STORAGE_KEY(state.me), JSON.stringify(entries.length > MAX_STORED ? entries.slice(-MAX_STORED) : entries));
};

export const markUnseenRequest = (state: DiplomacyNotificationState, kind: "alliance" | "truce" | "alliance-break" | "truce-ending", requestId: string): boolean => {
  ensureLoaded(state);
  const key = `${kind}:${requestId}`;
  if (state.notifiedIncomingDiplomacyRequestIds.has(key)) return false;
  state.notifiedIncomingDiplomacyRequestIds.add(key);
  persistIds(state);
  return true;
};

const allianceBreakDetail = (state: DiplomacyNotificationState, notice: ActiveAllianceBreakView): string =>
  notice.createdByPlayerId === state.me
    ? `You started a 24h notice to break your oath of fealty with ${notice.otherPlayerName}.`
    : `${notice.otherPlayerName} started a 24h notice to break your oath of fealty.`;

const completedAllianceBreakDetail = (notice: RecentAllianceBreakView): string =>
  `Your oath of fealty with ${notice.otherPlayerName} is now broken.`;

export const notifyIncomingAllianceRequest = (
  state: DiplomacyNotificationState,
  request: AllianceRequest | undefined,
  deps: DiplomacyNotificationDeps
): void => {
  if (!request?.id || !markUnseenRequest(state, "alliance", request.id)) return;
  deps.pushFeed(allianceDetail(request, offerStanding(state, request)), "alliance", "info");
};

export const notifyIncomingTruceRequest = (
  state: DiplomacyNotificationState,
  request: TruceRequest | undefined,
  deps: DiplomacyNotificationDeps
): void => {
  if (!request?.id || !markUnseenRequest(state, "truce", request.id)) return;
  deps.pushFeed(truceDetail(request, Date.now()), "alliance", "info");
};

type TruceUpdateNotificationState = Pick<
  ClientState,
  "activeTruces" | "truceBreaksThisSeason" | "incomingTruceRequests" | "outgoingTruceRequests"
> & DealAnchorState;

// Applies a TRUCE_UPDATE socket message's fields and surfaces its announcement,
// extracted out of client-network.ts (already over the repo's 500-line
// file-size gate and may not grow further).
export const applyTruceUpdateMessage = (
  state: TruceUpdateNotificationState & Partial<Pick<ClientState, "forcedTruceCooldownUntil" | "me" | "allies">>,
  msg: Record<string, unknown>,
  deps: DiplomacyNotificationDeps
): void => {
  applyAfcStateMessage(state, msg);
  const previousTruces = state.activeTruces;
  const previousLatestBreakAt = latestBreakAt(state.truceBreaksThisSeason);
  state.activeTruces = (msg.activeTruces as any[]) ?? state.activeTruces;
  state.truceBreaksThisSeason = (msg.truceBreaksThisSeason as any[]) ?? state.truceBreaksThisSeason;
  const answeredIncoming = answeredOutgoingOffer(state.incomingTruceRequests, msg.incomingTruceRequests);
  const counterpart = answeredOfferCounterpart(state.outgoingTruceRequests, msg.outgoingTruceRequests, state.incomingTruceRequests, msg.incomingTruceRequests);
  state.incomingTruceRequests = (msg.incomingTruceRequests as any[]) ?? state.incomingTruceRequests;
  const answeredOutgoing = answeredOutgoingOffer(state.outgoingTruceRequests, msg.outgoingTruceRequests);
  state.outgoingTruceRequests = (msg.outgoingTruceRequests as any[]) ?? state.outgoingTruceRequests;
  const announcement = msg.announcement as string | undefined;
  if (!announcement) {
    // The gateway's maintenance sweep drops an expired truce without an
    // announcement; a break or a new truce always carries one. The feed is
    // admin-only, so the ending is also marked on the map like an agreed deal
    // (Run 7 PR 11): on their land, else on yours naming them. No popup.
    if (!msg.activeTruces) return;
    for (const ended of endedTruces(previousTruces, state.activeTruces)) {
      deps.pushFeed(`Your truce with ${ended.otherPlayerName} has ended.`, "alliance", "info");
      markTruceEnded(state, ended);
    }
    return;
  }
  const normalizedAnnouncement = announcement.toLocaleLowerCase();
  const declined = normalizedAnnouncement.includes("declined");
  const broken = normalizedAnnouncement.includes("broke the truce");
  // "Maren withdrew the truce offer." (the server took it back) is bad news, not a success.
  const withdrawn = normalizedAnnouncement.includes("withdr");
  // "Milo couldn't complete the truce: …" (an AI's yes that failed): the offer may still be pending while it refunds.
  const failed = normalizedAnnouncement.includes("couldn't complete the truce");
  const tone = declined || broken || withdrawn || failed ? "warn" : "success";
  deps.pushFeed(announcement, "alliance", tone);
  // An announcement can arrive with an ending (the withdrawn extension offer's line, #3364); a break has its popup.
  if (!broken && msg.activeTruces) for (const ended of endedTruces(previousTruces, state.activeTruces)) markTruceEnded(state, ended);
  // Only the victim's copy interrupts. The breaker's own update adds to their
  // truceBreaksThisSeason; the text alone can't tell them apart, since it
  // carries player-chosen names (an empire called "Locked Out", say).
  // (Compared by the newest break, not the count: the server caps that list.)
  const iBrokeIt = latestBreakAt(state.truceBreaksThisSeason) > previousLatestBreakAt;
  if (broken && !iBrokeIt) deps.showCaptureAlert("Truce broken", announcement, "warn");
  // An agreed truce shows in the Diplomacy list; only a refusal interrupts.
  else if (answeredOutgoing && declined) deps.showCaptureAlert("Truce declined", announcement, "warn");
  // A yes that fell through is an answer too, and the feed is admin-only (Run 7 PR 9).
  else if (failed) deps.showCaptureAlert("Truce not agreed", announcement, "warn");
  // The server agreed a deal one side offered: mark it on the other House's land, not only in the (admin-only)
  // feed. With none of their land known it stays in Diplomacy and the feed (client-deal-marker.ts).
  else if (tone === "success" && (answeredOutgoing || answeredIncoming)) showDealMarker(state, counterpart, "Truce agreed");
};

/**
 * Marks an ended truce on their land, else on yours naming them. A truce that gave way to fealty isn't an ending:
 * the ALLIANCE_UPDATE before it already marked the oath there, and this would replace that marker.
 */
const markTruceEnded = (state: TruceUpdateNotificationState & Partial<Pick<ClientState, "me" | "allies">>, ended: ActiveTruceView): void => {
  if (state.allies?.includes(ended.otherPlayerId)) return;
  if (!showDealMarker(state, ended.otherPlayerId, "Truce ended")) showDealMarker(state, state.me, `Truce with ${ended.otherPlayerName} ended`);
};

/**
 * True when an update drops one of your own pending offers: the other House
 * answered it (or you withdrew it, which carries no announcement). Also used
 * on the incoming list: you answered an offer made to you. The answer
 * is a popup, not just an Activity-feed line, since the deal screen promised
 * one ("Waiting for …") and the feed is off-screen on a phone.
 */
const answeredOutgoingOffer = (before: ReadonlyArray<{ id: string }>, after: unknown): boolean => {
  if (!Array.isArray(after)) return false;
  const remaining = new Set(after.map((request: { id?: string }) => request?.id));
  return before.some((request) => !remaining.has(request.id));
};

/** The other House of the offer an update answered: yours went to `toPlayerId`, theirs came from `fromPlayerId`. */
const answeredOfferCounterpart = (
  outgoingBefore: ReadonlyArray<{ id: string; toPlayerId: string }>, outgoingAfter: unknown,
  incomingBefore: ReadonlyArray<{ id: string; fromPlayerId: string }>, incomingAfter: unknown
): string | undefined => {
  const gone = <T extends { id: string }>(before: readonly T[], after: unknown): T | undefined => {
    if (!Array.isArray(after)) return undefined;
    const remaining = new Set(after.map((request: { id?: string }) => request?.id));
    return before.find((request) => !remaining.has(request.id));
  };
  return gone(outgoingBefore, outgoingAfter)?.toPlayerId ?? gone(incomingBefore, incomingAfter)?.fromPlayerId;
};

// Tolerates a state or message without the list (an older gateway, a partial test state).
const latestBreakAt = (breaks: ReadonlyArray<{ brokenAt?: number }> | undefined): number =>
  (breaks ?? []).reduce((latest, record) => Math.max(latest, typeof record.brokenAt === "number" ? record.brokenAt : -Infinity), -Infinity);

/** Truces in `before` that are gone from `after`. */
export const endedTruces = (before: readonly ActiveTruceView[], after: readonly ActiveTruceView[]): ActiveTruceView[] => {
  const remaining = new Set(after.map((truce) => truce.otherPlayerId));
  return before.filter((truce) => !remaining.has(truce.otherPlayerId));
};

type AllianceUpdateNotificationState = Pick<
  ClientState,
  "allies" | "activeAllianceBreaks" | "recentAllianceBreaks" | "incomingAllianceRequests" | "outgoingAllianceRequests"
> & Partial<Pick<ClientState, "me" | "allianceFealty">> & DealAnchorState;

// Popup title for an ALLIANCE_UPDATE announcement. Besides break notices,
// announcements also carry an answer to a fealty offer, e.g. "Milo declined
// your fealty. Milo is wary of you ..." (or, from an older gateway, "Milo
// declined your alliance offer.").
export const FEALTY_SWORN_TITLE = "Fealty sworn";
export const FEALTY_REFUSED_TITLE = "Fealty refused";
export const allianceAnnouncementTitle = (announcement: string): { title: string; tone: "info" | "success" | "warn" } => {
  const normalized = announcement.toLocaleLowerCase();
  if (normalized.includes("now broken")) return { title: "Oath broken", tone: "warn" };
  if (/withdrew the (alliance|fealty) offer/.test(normalized)) return { title: "Offer withdrawn", tone: "warn" };
  if (normalized.includes("declined")) return { title: FEALTY_REFUSED_TITLE, tone: "warn" };
  if (normalized.includes("accepted") || normalized.includes("swore fealty")) return { title: FEALTY_SWORN_TITLE, tone: "success" };
  return { title: "Oath break notice", tone: "info" };
};

// Applies an ALLIANCE_UPDATE socket message's fields and surfaces its
// announcement, extracted out of client-network.ts (already over the repo's
// 500-line file-size gate and may not grow further).
export const applyAllianceUpdateMessage = (
  state: AllianceUpdateNotificationState,
  msg: Record<string, unknown>,
  deps: DiplomacyNotificationDeps
): void => {
  const counterpart = allianceAnswerCounterpart(state, msg);
  // Read before the update lands: the answered offer is still listed, so its recorded fealty words the answer.
  const standingBefore = recordedFealtyLookupFor({ ...state, me: state.me })(counterpart);
  state.allies = (msg.allies as string[]) ?? [];
  state.allianceFealty = allianceFealtyFromMessage(msg.allianceFealty);
  state.activeAllianceBreaks = (msg.activeAllianceBreaks as any[] | undefined) ?? state.activeAllianceBreaks;
  state.recentAllianceBreaks = (msg.recentAllianceBreaks as any[] | undefined) ?? state.recentAllianceBreaks;
  const answeredIncoming = answeredOutgoingOffer(state.incomingAllianceRequests, msg.incomingAllianceRequests);
  state.incomingAllianceRequests = (msg.incomingAllianceRequests as any[] | undefined) ?? state.incomingAllianceRequests;
  const answeredOutgoing = answeredOutgoingOffer(state.outgoingAllianceRequests, msg.outgoingAllianceRequests);
  state.outgoingAllianceRequests = (msg.outgoingAllianceRequests as any[] | undefined) ?? state.outgoingAllianceRequests;
  const raw = msg.announcement as string | undefined;
  if (!raw) return;
  // A new ally whose offer this client never saw (another device) reads the alliance's own record.
  const standing = standingBefore ?? recordedFealtyLookupFor({ ...state, me: state.me })(counterpart);
  const announcement = fealtyAnnouncement(raw, standing);
  const plain = allianceAnnouncementTitle(raw);
  const answered = plain.title === FEALTY_SWORN_TITLE || plain.title === FEALTY_REFUSED_TITLE;
  const title = answered ? fealtyAnswerTitle(plain.title === FEALTY_SWORN_TITLE, standing) : plain.title;
  const tone = plain.tone;
  deps.pushFeed(announcement, "alliance", tone === "success" ? "success" : tone);
  if (answeredOutgoing && tone !== "success") deps.showCaptureAlert(title, announcement, tone);
  // Agreed: marked on the other House's land (client-deal-marker.ts), worded like the title ("Fealty sworn", ...).
  else if (tone === "success" && (answeredOutgoing || answeredIncoming)) showDealMarker(state, counterpart, title);
};

export const notifyIncomingDiplomacyRequestsOnInit = (
  state: DiplomacyNotificationState,
  allianceRequests: AllianceRequest[],
  truceRequests: TruceRequest[],
  deps: DiplomacyNotificationDeps
): void => {
  const unseenAllianceRequests = allianceRequests.filter((request) => request.id && markUnseenRequest(state, "alliance", request.id));
  const unseenTruceRequests = truceRequests.filter((request) => request.id && markUnseenRequest(state, "truce", request.id));
  for (const request of unseenAllianceRequests) deps.pushFeed(allianceDetail(request, offerStanding(state, request)), "alliance", "info");
  for (const request of unseenTruceRequests) deps.pushFeed(truceDetail(request, Date.now()), "alliance", "info");
};

export const notifyActiveAllianceBreaksOnInit = (
  state: DiplomacyNotificationState,
  activeAllianceBreaks: ActiveAllianceBreakView[],
  deps: DiplomacyNotificationDeps
): void => {
  const unseenBreaks = activeAllianceBreaks.filter((notice) =>
    markUnseenRequest(state, "alliance-break", `${notice.otherPlayerId}:${notice.startedAt}`)
  );
  if (unseenBreaks.length === 0) return;

  for (const notice of unseenBreaks) deps.pushFeed(allianceBreakDetail(state, notice), "alliance", "info");
};

export const notifyRecentAllianceBreaksOnInit = (
  state: DiplomacyNotificationState,
  recentAllianceBreaks: RecentAllianceBreakView[],
  deps: DiplomacyNotificationDeps
): void => {
  const unseenBreaks = recentAllianceBreaks.filter((notice) =>
    markUnseenRequest(state, "alliance-break", `completed:${notice.otherPlayerId}:${notice.finalizedAt}`)
  );
  if (unseenBreaks.length === 0) return;

  for (const notice of unseenBreaks) deps.pushFeed(completedAllianceBreakDetail(notice), "alliance", "warn");
};
