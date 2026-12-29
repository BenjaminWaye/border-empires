import type { PersonalActivityTimeline } from "@border-empires/game-domain";
import { cleanOfferNote, describeDiplomacyTermsForRecipient, hasResourceSupplyOffer, type DiplomacyGoods, type ResourceSupplyAgreementStatus, type ResourceSupplyOffer } from "@border-empires/shared";

import { createHiddenOfferStore } from "./client-offer-dock-hidden.js";
import type { ClientState } from "../client-state/client-state.js";
import type { AllianceRequest, TruceRequest } from "../client-types.js";
import { attackerNoteText, recentAttacksOnMe } from "./client-offer-dock-attacker-note.js";
import { ownGoodsShortfall } from "../client-diplomacy-trade/client-diplomacy-trade-view.js";
import { ownSupplyAgreementCount, ownSupplyLimitReason } from "../client-diplomacy-trade/client-supply-agreement-limit.js";
import { incomingAllianceHeadline } from "../client-fealty/client-fealty.js";
import { recordedFealtyStanding } from "../client-fealty/client-fealty-recorded.js";
import { fealtyAcceptSent, secondLiegeNote } from "../client-fealty/client-second-liege.js";
import { acceptTruceLabel, serverClockRemaining, truceLengthLabel, truceOfferRemainingMs, type ServerRemaining } from "../client-truce-offer-length/client-truce-offer-length.js";
import "./client-diplomacy-offer-dock.css";

// Incoming truce/alliance offers as a small dock you answer in place, instead
// of a map-wide popup that sent you off to the Alliances tab and vanished
// after 12s while the offer was still open. Offers stay here until accepted,
// declined or expired; outcomes go to the Activity feed and the Chronicle.

type OfferDockState = Pick<ClientState, "me" | "incomingTruceRequests" | "incomingAllianceRequests"> & {
  /** Your bonds, read to warn before an accept that adds another liege (client-second-liege.ts). */
  allies?: ClientState["allies"];
  allianceFealty?: ClientState["allianceFealty"];
  playerNames?: ReadonlyMap<string, string>;
  /** The Chronicle's timeline, read to flag offers from empires that just attacked you. */
  activityDashboard?: { timeline?: PersonalActivityTimeline | undefined };
  /** Your coin and spare supply slots; unknown (undefined) never blocks an accept. */
  gold?: number;
  resourceTradeHoldings?: ResourceSupplyOffer | undefined;
  /** Your supply agreements; at the limit, an offer that adds resource supply can't be accepted. */
  resourceTradeAgreements?: readonly ResourceSupplyAgreementStatus[] | undefined;
};

export const OFFER_DOCK_MAX_ROWS = 3;
const TICK_MS = 500;
// An answer the server refuses without dropping the offer (say, terms you can no longer pay) re-enables the buttons after this.
// An AI's counter-offer is re-weighed against a fresh AI snapshot on accept, which can take several seconds on a busy world.
export const OFFER_DOCK_PENDING_MS = 15_000;
// A first tap on Accept for an offer that costs you coin only arms it; it disarms after this (long enough to read the terms on a phone).
export const OFFER_DOCK_CONFIRM_MS = 10_000;

export type OfferDockEntry = {
  kind: "truce" | "alliance";
  id: string;
  fromName: string;
  headline: string;
  terms: string;
  /** Undefined when the offer has no expiry. */
  remainingMs: number | undefined;
  pending: boolean;
  /** Accepting moves your own coin or commits your resource supply, so Accept asks for a second tap. */
  costsYou: boolean;
  /** Set when the sender attacked you in the last 36 hours: what they did, said on the offer itself. */
  attackerNote?: string;
  /** Set when accepting would add another liege: names who you already serve. Accept then asks for a second tap. */
  liegeNote?: string;
  /** Why you can't pay what this offer asks of you right now; Accept stays disabled while set. */
  blockedReason?: string;
  /** The sender's note, plain text (diplomacy-offer-notes.ts in shared). */
  message?: string;
  /** A new truce: it ends when the countdown does, accepted or not. */
  truceRunsOut?: boolean;
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const senderName = (request: { fromName?: string; fromPlayerId: string }): string =>
  request.fromName?.trim() || request.fromPlayerId.slice(0, 8);

/**
 * An alliance offer's remaining lifetime. Comparing expiresAt with the raw Date.now() would be off
 * on a device whose clock is wrong, so it is read on the server's clock when
 * the client has one, and otherwise counted from when this client first saw
 * the offer (client-truce-request-expiry.ts). The smaller wins: an offer first
 * seen after a reload must not show its full lifetime again.
 */
const remainingFor = (
  request: { id: string; createdAt: number; expiresAt?: number },
  firstSeenAtById: Map<string, number>,
  nowMs: number,
  serverRemaining: ServerRemaining
): number | undefined => {
  if (typeof request.expiresAt !== "number") return undefined;
  const lifetimeMs = request.expiresAt - request.createdAt;
  if (!Number.isFinite(lifetimeMs)) return undefined;
  let firstSeenAt = firstSeenAtById.get(request.id);
  if (firstSeenAt === undefined) {
    firstSeenAt = nowMs;
    firstSeenAtById.set(request.id, firstSeenAt);
  }
  const sinceSeen = firstSeenAt + lifetimeMs - nowMs;
  const onServerClock = serverRemaining(request.expiresAt, nowMs);
  return Math.max(0, onServerClock === undefined ? sinceSeen : Math.min(sinceSeen, onServerClock));
};

// Coin, an ongoing resource supply from your slots, or a town.
const costsRecipient = (request: AllianceRequest | TruceRequest): boolean =>
  (request.terms?.ask.gold ?? 0) > 0 || (request.terms?.ask.coinPerHour ?? 0) > 0 ||
  hasResourceSupplyOffer(request.terms?.ask.resources) || (request.terms?.ask.towns?.length ?? 0) > 0;

/**
 * The deal screen's own affordability check (ownGoodsShortfall), applied to
 * what the offer asks of you. Playtest 2026-11-16 (Lena): the dock let her
 * accept a counter-offer she couldn't pay, and the server then refused it.
 */
const acceptBlockedReason = (request: AllianceRequest | TruceRequest, state: OfferDockState): string | undefined => {
  const addsSupply = hasResourceSupplyOffer(request.terms?.give.resources) || hasResourceSupplyOffer(request.terms?.ask.resources);
  const limit = addsSupply ? ownSupplyLimitReason(ownSupplyAgreementCount(state.resourceTradeAgreements, state.me)) : undefined;
  if (limit) return limit;
  const ask = request.terms?.ask;
  if (!ask || typeof state.gold !== "number") return undefined;
  const holdings = state.resourceTradeHoldings;
  const own: DiplomacyGoods = { gold: Math.max(0, Math.floor(state.gold)), ...(holdings ? { resources: holdings } : {}) };
  // Spare slots not synced yet: only coin can be checked.
  const pays: DiplomacyGoods = { gold: ask.gold, ...(holdings && ask.resources ? { resources: ask.resources } : {}) };
  return ownGoodsShortfall(pays, own);
};

const withBlocked = (entry: OfferDockEntry, reason: string | undefined): OfferDockEntry => (reason ? { ...entry, blockedReason: reason } : entry);
const blockedText = (reason: string, canCounter: boolean): string => `Can't accept: ${reason}${canCounter ? " Counter or decline instead." : ""}`;

export const offerDockEntries = (
  state: OfferDockState,
  firstSeenAtById: Map<string, number>,
  pendingIds: ReadonlySet<string>,
  nowMs: number,
  serverRemaining: ServerRemaining = serverClockRemaining
): OfferDockEntry[] => {
  const attacks = recentAttacksOnMe(state.activityDashboard?.timeline, state.me);
  const withNote = (entry: OfferDockEntry, fromPlayerId: string): OfferDockEntry => {
    const note = attackerNoteText(attacks.get(fromPlayerId));
    return note ? { ...entry, attackerNote: note } : entry;
  };
  const withMessage = (entry: OfferDockEntry, request: { note?: unknown }): OfferDockEntry => {
    const message = cleanOfferNote(request.note);
    return message ? { ...entry, message } : entry;
  };
  const withLiege = (entry: OfferDockEntry, request: AllianceRequest): OfferDockEntry => {
    const liegeNote = secondLiegeNote(state, request, (id) => state.playerNames?.get(id), nowMs);
    return liegeNote ? { ...entry, liegeNote } : entry;
  };
  const truces = state.incomingTruceRequests.map((request: TruceRequest): OfferDockEntry => withMessage(withNote(withBlocked({
    kind: "truce",
    id: request.id,
    fromName: senderName(request),
    // A new truce runs from the offer, so its countdown is the truce itself; "a 12h truce" read as 12h from
    // accepting when 2h were left (playtest 2026-11-26).
    headline: request.extendsTruce ? `offers to extend your truce by ${request.durationHours}h` : "offers a truce",
    terms: describeDiplomacyTermsForRecipient(request.terms, senderName(request)),
    // The same clock as the Diplomacy list and the Chronicle (client-truce-offer-length.ts); a reload doesn't restart it.
    remainingMs: truceOfferRemainingMs(request, nowMs, serverRemaining),
    pending: pendingIds.has(request.id),
    costsYou: costsRecipient(request),
    ...(request.extendsTruce ? {} : { truceRunsOut: true })
  }, acceptBlockedReason(request, state)), request.fromPlayerId), request));
  const alliances = state.incomingAllianceRequests.map((request: AllianceRequest): OfferDockEntry => withLiege(withMessage(withNote(withBlocked({
    kind: "alliance",
    id: request.id,
    fromName: senderName(request),
    // An offer recorded as fealty when sent: "Ada swears fealty" / "Ada demands your fealty" (client-fealty-recorded.ts).
    headline: incomingAllianceHeadline(recordedFealtyStanding(request.fealty, state.me, request.fromPlayerId)),
    terms: describeDiplomacyTermsForRecipient(request.terms, senderName(request)),
    remainingMs: remainingFor(request, firstSeenAtById, nowMs, serverRemaining),
    pending: pendingIds.has(request.id),
    costsYou: costsRecipient(request)
  }, acceptBlockedReason(request, state)), request.fromPlayerId), request), request));
  const liveIds = new Set([...truces, ...alliances].map((entry) => entry.id));
  for (const id of firstSeenAtById.keys()) if (!liveIds.has(id)) firstSeenAtById.delete(id);
  // An offer about to run out comes first; offers without an expiry keep their order after them.
  return [...truces, ...alliances]
    .filter((entry) => entry.remainingMs === undefined || entry.remainingMs > 0)
    .sort((left, right) => (left.remainingMs ?? Infinity) - (right.remainingMs ?? Infinity));
};

/** "6d 23h" / "4h 05m" for offers that wait days for an offline player, "m:ss" in the last hour. */
export const formatOfferCountdown = (remainingMs: number): string => {
  const totalSeconds = Math.ceil(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  return `${minutes}:${String(totalSeconds % 60).padStart(2, "0")}`;
};

// The HUD's own icon art, not colour emoji: the Allies tab icon for an alliance,
// a text white flag (U+FE0E keeps it out of emoji form) for a truce.
const ICON = {
  truce: "\u2690\uFE0E",
  alliance: '<img class="offer-dock-icon-img" src="/icons/simple/alliance.svg" alt="" draggable="false">'
} as const;

/** A new truce's countdown is the truce itself, so it reads as every other surface does ("3h 50m"); other offers count down to m:ss. */
export const offerDockCountdownText = (entry: Pick<OfferDockEntry, "truceRunsOut">, remainingMs: number): string =>
  entry.truceRunsOut ? truceLengthLabel(remainingMs) : formatOfferCountdown(remainingMs);

/**
 * The Accept button's text. A new truce says the truce you'd actually get, which is the countdown,
 * not the hours first offered: "Accept 22h truce" (playtest 2026-11-27, "my 24h truce ran as an 11h one").
 */
export const offerDockAcceptText = (entry: Pick<OfferDockEntry, "pending" | "truceRunsOut" | "remainingMs">, confirming: boolean): string => {
  if (entry.pending) return "Sending…";
  const length = entry.truceRunsOut && entry.remainingMs !== undefined ? truceLengthLabel(entry.remainingMs) : undefined;
  return acceptTruceLabel(length, confirming ? "Confirm" : "Accept");
};

const rowHtml = (entry: OfferDockEntry, confirmingId: string | undefined, canCounter: boolean): string => {
  const disabled = entry.pending ? " disabled" : "";
  const blockedAccept = entry.blockedReason && !entry.pending
    ? `<button type="button" class="offer-dock-btn offer-dock-accept" data-offer-action="accept" data-offer-kind="${entry.kind}" data-offer-id="${esc(entry.id)}" title="${esc(entry.blockedReason)}" disabled>${esc(offerDockAcceptText(entry, false))}</button>`
    : undefined;
  const counter = canCounter
    ? `<button type="button" class="offer-dock-btn offer-dock-counter" data-offer-action="counter" data-offer-kind="${entry.kind}" data-offer-id="${esc(entry.id)}" title="Change the terms and send them back"${disabled}>Counter</button>`
    : "";
  const confirming = entry.id === confirmingId;
  const countdown = entry.remainingMs === undefined
    ? ""
    : `<span class="offer-dock-timer" data-offer-timer="${esc(entry.id)}" title="${entry.truceRunsOut ? "Truce time left" : "Time left to answer"}">${offerDockCountdownText(entry, entry.remainingMs)}</span>`;
  return `<div class="offer-dock-row" data-offer-kind="${entry.kind}">
    <span class="offer-dock-icon" aria-hidden="true">${ICON[entry.kind]}</span>
    <div class="offer-dock-text">
      <div class="offer-dock-headline"><strong>${esc(entry.fromName)}</strong> ${esc(entry.headline)}${countdown}</div>
      ${entry.message ? `<div class="offer-dock-message">“${esc(entry.message)}”</div>` : ""}
      ${entry.attackerNote ? `<div class="offer-dock-attacker">${esc(entry.attackerNote)}</div>` : ""}
      ${entry.liegeNote ? `<div class="offer-dock-attacker" data-offer-liege-note>${esc(entry.liegeNote)}</div>` : ""}
      ${entry.terms ? `<div class="offer-dock-terms">${esc(entry.terms)}</div>` : ""}
      ${entry.blockedReason ? `<div class="offer-dock-blocked" data-offer-blocked="${esc(entry.id)}">${esc(blockedText(entry.blockedReason, canCounter))}</div>` : ""}
    </div>
    <div class="offer-dock-actions">
      ${blockedAccept ?? `<button type="button" class="offer-dock-btn offer-dock-accept${confirming ? " offer-dock-confirming" : ""}" data-offer-action="accept" data-offer-kind="${entry.kind}" data-offer-id="${esc(entry.id)}"${confirming ? ` title="Tap again to accept: ${esc([entry.liegeNote, entry.terms].filter(Boolean).join(" "))}"` : ""}${disabled}>${esc(offerDockAcceptText(entry, confirming))}</button>`}
      ${counter}
      <button type="button" class="offer-dock-btn offer-dock-decline" data-offer-action="decline" data-offer-kind="${entry.kind}" data-offer-id="${esc(entry.id)}"${disabled}>Decline</button>
    </div>
    <button type="button" class="offer-dock-hide" data-offer-action="hide" data-offer-id="${esc(entry.id)}" title="Hide · answer later in Diplomacy" aria-label="Hide this offer; answer it later in Diplomacy">✕</button>
  </div>`;
};

/** `canCounter`: the dock was given a way to open the counter-offer screen. */
export const offerDockHtml = (entries: readonly OfferDockEntry[], confirmingId?: string, canCounter = false): string => {
  const shown = entries.slice(0, OFFER_DOCK_MAX_ROWS);
  const hidden = entries.length - shown.length;
  const more = hidden > 0 ? `<div class="offer-dock-more">+${hidden} more offer${hidden === 1 ? "" : "s"} in Diplomacy</div>` : "";
  return `${shown.map((entry) => rowHtml(entry, confirmingId, canCounter)).join("")}${more}`;
};

/**
 * The game message for a dock button, or undefined for an unknown button. The
 * row shows the offer's terms, so an accept confirms any resource supply in
 * them, as the Requests row does; without the flag the gateway refuses every
 * resource-supply offer accepted here.
 */
export const offerDockMessage = (
  action: string | undefined,
  kind: string | undefined,
  id: string | undefined
): { type: string; requestId: string; confirmedResourceSupply?: true } | undefined => {
  if (!id || (action !== "accept" && action !== "decline")) return undefined;
  const prefix = kind === "truce" ? "TRUCE" : kind === "alliance" ? "ALLIANCE" : undefined;
  if (!prefix) return undefined;
  return action === "accept" ? { type: `${prefix}_ACCEPT`, requestId: id, confirmedResourceSupply: true } : { type: `${prefix}_REJECT`, requestId: id };
};

/**
 * Mounts the dock and keeps it in sync with state on a short ticker. The rows
 * are only rebuilt when the set of offers changes; in between just the
 * countdowns update, so a hovered or focused button is never replaced.
 */
export const installDiplomacyOfferDock = (deps: {
  state: OfferDockState;
  sendGameMessage: (payload: unknown, message?: string) => boolean;
  /**
   * True while the dock must wait: the map is still loading (the dock sits above that overlay), or the
   * return briefing (the Chronicle, with what you lost) is pending or open. An offer is answered after
   * the player has seen what happened, never instead of it.
   */
  isHeld?: () => boolean;
  /** Opens the deal screen to counter this offer, prefilled with its terms (client-alliance-counter-offer.ts). */
  openCounter?: (kind: "truce" | "alliance", requestId: string) => void;
}): void => {
  if (typeof document === "undefined") return;
  const dockEl = document.createElement("div");
  dockEl.id = "diplomacy-offer-dock";
  dockEl.setAttribute("role", "region");
  dockEl.setAttribute("aria-label", "Diplomacy offers");
  dockEl.style.display = "none";
  document.body.appendChild(dockEl);

  const firstSeenAtById = new Map<string, number>();
  // Offers answered from the dock -> when, until the server's update removes them.
  const pendingSince = new Map<string, number>();
  // Offers the player hid to answer later in Alliances: persisted, so a reconnect or reload keeps them hidden.
  const hidden = createHiddenOfferStore();
  let confirming: { id: string; until: number } | undefined;
  let renderedKey = "";

  const render = (): void => {
    const nowMs = Date.now();
    const liveIds = new Set([...deps.state.incomingTruceRequests, ...deps.state.incomingAllianceRequests].map((request) => request.id));
    for (const [id, at] of pendingSince) if (!liveIds.has(id) || nowMs - at > OFFER_DOCK_PENDING_MS) pendingSince.delete(id);
    if (confirming && (!liveIds.has(confirming.id) || nowMs > confirming.until)) confirming = undefined;
    const entries = offerDockEntries(deps.state, firstSeenAtById, new Set(pendingSince.keys()), nowMs).filter((entry) => !hidden.has(deps.state.me, entry.id, nowMs));
    const key = deps.state.me && !deps.isHeld?.() ? `${confirming?.id ?? ""}#${entries.map((entry) => `${entry.id}:${entry.pending ? 1 : 0}:${entry.attackerNote ?? ""}:${entry.liegeNote ?? ""}:${entry.blockedReason ? 1 : 0}`).join("|")}` : "";
    if (key !== renderedKey) {
      renderedKey = key;
      dockEl.innerHTML = entries.length > 0 && key ? offerDockHtml(entries, confirming?.id, deps.openCounter !== undefined) : "";
      dockEl.style.display = entries.length > 0 && key ? "grid" : "none";
      return;
    }
    for (const entry of entries) {
      // The blocked reason carries live coin, so it is patched in place: a rebuild would swap the buttons mid-tap.
      if (entry.blockedReason) {
        const reasonEl = dockEl.querySelector<HTMLElement>(`[data-offer-blocked="${CSS.escape(entry.id)}"]`);
        if (reasonEl) reasonEl.textContent = blockedText(entry.blockedReason, deps.openCounter !== undefined);
        dockEl.querySelector<HTMLElement>(`[data-offer-action="accept"][data-offer-id="${CSS.escape(entry.id)}"]`)?.setAttribute("title", entry.blockedReason);
      }
      if (entry.remainingMs === undefined) continue;
      // The truce length on Accept shrinks with the countdown.
      const acceptEl = dockEl.querySelector<HTMLElement>(`[data-offer-action="accept"][data-offer-id="${CSS.escape(entry.id)}"]`);
      const acceptText = offerDockAcceptText(entry, confirming?.id === entry.id);
      if (acceptEl && acceptEl.textContent !== acceptText) acceptEl.textContent = acceptText;
      const timerEl = dockEl.querySelector<HTMLElement>(`[data-offer-timer="${CSS.escape(entry.id)}"]`);
      if (timerEl) timerEl.textContent = offerDockCountdownText(entry, entry.remainingMs);
    }
  };

  dockEl.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>("[data-offer-action]");
    if (!button || button.disabled) return;
    const id = button.dataset.offerId;
    if (button.dataset.offerAction === "hide" && id) {
      hidden.hide(deps.state.me, id, Date.now());
      render();
      return;
    }
    if (button.dataset.offerAction === "counter" && id) {
      deps.openCounter?.(button.dataset.offerKind === "alliance" ? "alliance" : "truce", id);
      return;
    }
    const message = offerDockMessage(button.dataset.offerAction, button.dataset.offerKind, id);
    if (!message) return;
    // The dock sits over the map, so a stray tap must not spend your coin or swear you to a second liege.
    const entry = button.dataset.offerAction === "accept" ? offerDockEntries(deps.state, firstSeenAtById, new Set(), Date.now()).find((candidate) => candidate.id === id) : undefined;
    if ((entry?.costsYou || entry?.liegeNote) && confirming?.id !== entry.id) {
      confirming = { id: entry.id, until: Date.now() + OFFER_DOCK_CONFIRM_MS };
      render();
      return;
    }
    confirming = undefined;
    const failure = message.type.startsWith("TRUCE") ? "Finish sign-in before responding to truces." : "Finish sign-in before responding to fealty offers.";
    if (deps.sendGameMessage(message, failure)) {
      pendingSince.set(message.requestId, Date.now());
      if (message.type === "ALLIANCE_ACCEPT") fealtyAcceptSent(message.requestId, Date.now());
    }
    render();
  });

  render();
  setInterval(render, TICK_MS);
};
