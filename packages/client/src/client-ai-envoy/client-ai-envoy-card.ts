// The first-contact card (shared ai-envoy.ts), for every House met: an AI
// House's envoy, a rival noble's message in character, or a human House's
// card with "Write to them". Full screen, through the shared card queue, so
// it waits for the notice gate (client-notice-gate.ts) and never covers an
// open sheet or another card. An envoy's answers: the House's proposal at its
// quoted price, Refuse, or Decide later (Escape too), which leaves the House
// to Diplomacy. Show on map closes the card the same way and moves the camera
// to where the player met the House. Every answer is reported
// (AI_ENVOY_ANSWER): counted, and a refused demand costs that AI's goodwill.
import { houseDirection } from "./client-ai-envoy-contact.js";
import { noteEnvoyAccepted } from "./client-ai-envoy-accepted.js";
import type { AiEnvoyAiPayload, AiEnvoyAnswer, AiEnvoyHousePayload, AiEnvoyPayload } from "@border-empires/shared";

import { enqueueFullscreenCard } from "../client-fullscreen-card-queue/client-fullscreen-card-queue.js";
import { crestFor, emblemFaceHtml, emblemInitial } from "../client-house-crest/client-house-crest.js";
import { createIdentityOwnerColor } from "../client-owner-colors/client-identity-owner-color.js";
import type { ClientState } from "../client-state/client-state.js";
import { AI_ENVOY_FEALTY_NOTE, AI_ENVOY_OATH_CONFIRM, aiEnvoyLine } from "./client-ai-envoy-copy.js";
import { aiEnvoyProposal, envoyCounters, envoyPriceNote, type AiEnvoyProposal } from "./client-ai-envoy-proposal.js";
import "./client-ai-envoy.css";

export const AI_ENVOY_CARD_CLASS = "ai-envoy";

export type AiEnvoyCardDeps = {
  state: Pick<ClientState, "gold" | "me" | "playerColors" | "playerCosmetics" | "incomingTruceRequests" | "incomingAllianceRequests">;
  sendGameMessage: (payload: unknown, message?: string) => boolean;
  /** Opens the deal screen with this House ("trade" for a Merchant's offer, "truce" for open talks). */
  openDeal: (envoy: AiEnvoyPayload, kind: "trade" | "truce") => void;
  /** "Write to them" on a human House's card. */
  writeTo: (envoy: AiEnvoyHousePayload) => void;
  showOnMap: (x: number, y: number) => void;
  /** The next Manifest's price while one can be commissioned. */
  nextManifestCost?: () => number | undefined;
  /** The player fights, picks a tile or reads a tile's sheet: the card waits for that (AI_ENVOY_FIGHT_HOLD_MS at most). */
  busy?: () => boolean;
  /** Test override of AI_ENVOY_SETTLE_MS. */
  settleMs?: number;
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Envoys waiting for their turn, oldest first; at most one per House, and the gateway sends each House once. */
const pending: AiEnvoyPayload[] = [];
let deps: AiEnvoyCardDeps | undefined;

/** Quiet time after one envoy before the next: two in a row stood between the player and their own map (fast playtest run 2). */
export const AI_ENVOY_GAP_MS = 120_000;
/**
 * The card opens over whatever the player was about to tap. A tap in its first moment was meant for what was there
 * before, and answered an envoy nobody had read: a truce offered, coin gone (fast playtest run 5, pt-grandparent).
 */
export const AI_ENVOY_SETTLE_MS = 700;
let gapTimer: ReturnType<typeof setTimeout> | undefined;
/**
 * A card over a fight hid how it ended: the winning strike landed under a fourth House's envoy (fast playtest run 7,
 * pt-warlord). It waits for the fight, but not for ever: a long march would keep every House away.
 */
export const AI_ENVOY_FIGHT_HOLD_MS = 180_000;
export const AI_ENVOY_FIGHT_RECHECK_MS = 5_000;
let fightTimer: ReturnType<typeof setTimeout> | undefined;
let heldSince: number | undefined;

/** True while a fight, or anything else the player is busy with on the map, holds the next card back; it is asked for again by itself. */
const heldByFight = (cardDeps: AiEnvoyCardDeps): boolean => {
  if (fightTimer !== undefined) return true;
  const now = Date.now();
  if (!cardDeps.busy?.() || (heldSince !== undefined && now - heldSince >= AI_ENVOY_FIGHT_HOLD_MS)) {
    heldSince = undefined;
    return false;
  }
  heldSince ??= now;
  fightTimer = setTimeout(() => {
    fightTimer = undefined;
    requestSlot();
  }, AI_ENVOY_FIGHT_RECHECK_MS);
  return true;
};

const acceptButtonHtml = (proposal: AiEnvoyProposal): string => {
  if (proposal.kind === "none") return "";
  const blocked = "blocked" in proposal && proposal.blocked !== undefined;
  return `<button type="button" class="ae-accept" data-ae-accept${blocked ? " disabled" : ""}>${esc(proposal.label)}<span class="ae-cost">${esc(proposal.cost)}</span></button>`;
};

const noteFor = (proposal: AiEnvoyProposal): string | undefined =>
  proposal.kind === "none" ? proposal.reason : "blocked" in proposal ? proposal.blocked : undefined;

type CardView = { color: string; crestHtml: string };

/** For a House that saw the player first: roughly which way it lies (owner, 2026-12-30). One already seen has Show on map. */
const whereHtml = (envoy: AiEnvoyPayload): string => {
  const direction = envoy.anchor ? undefined : houseDirection(envoy.targetPlayerId);
  return direction ? `<p class="ae-where">Somewhere to the ${direction}</p>` : "";
};

const headHtml = (envoy: AiEnvoyPayload, view: CardView, subtitle: string): string => `<p class="ae-eyebrow">First contact</p>
    <div class="ae-head">
      <span class="ae-crest house-emblem" aria-hidden="true">${view.crestHtml}</span>
      <div><h2 class="ae-house" id="ae-house">${esc(envoy.houseName)}</h2><p class="ae-noble">${esc(subtitle)}</p>${whereHtml(envoy)}</div>
    </div>`;

/** Only for a House the player has seen: one that saw them first only gives a direction. */
const mapButtonHtml = (envoy: AiEnvoyPayload): string => envoy.anchor ? `<button type="button" class="ae-map" data-ae-map>Show on map</button>` : "";

/** A human House's card: who they are, and Write to them in place of a speech. */
export const houseCardHtml = (envoy: AiEnvoyHousePayload, view: CardView): string =>
  `<div class="ae-card" role="dialog" aria-modal="true" aria-labelledby="ae-house">
    ${headHtml(envoy, view, envoy.title)}
    <div class="ae-actions">
      <button type="button" class="ae-accept" data-ae-write>Write to them</button>
      <button type="button" data-ae-later>Decide later<span class="ae-cost">Diplomacy</span></button>
    </div>
    ${mapButtonHtml(envoy)}
  </div>`;

/** A demanding House with no demand to make: it falls back to a truce, or takes no deal. Refusing that costs nothing. */
const asksNothing = (envoy: AiEnvoyAiPayload, proposal: AiEnvoyProposal): boolean =>
  envoy.voice === "DEMAND" && (proposal.kind === "truce" || proposal.kind === "none");

export const aiEnvoyCardHtml = (envoy: AiEnvoyAiPayload, proposal: AiEnvoyProposal, view: CardView, priceNote?: string): string => {
  const note = noteFor(proposal) ?? priceNote;
  const traits = [envoy.temperament, envoy.attitude].filter((trait): trait is string => Boolean(trait));
  return `<div class="ae-card" role="dialog" aria-modal="true" aria-labelledby="ae-house">
    ${headHtml(envoy, view, `${envoy.noble.name} · ${envoy.noble.title}`)}
    <ul class="ae-traits" aria-label="Temperament">${traits.map((trait) => `<li>${esc(trait)}</li>`).join("")}</ul>
    ${asksNothing(envoy, proposal) && proposal.kind === "none" ? "" : `<blockquote class="ae-speech">“${esc(aiEnvoyLine(proposal.kind === "truce" ? "TRUCE" : envoy.voice, envoy.targetPlayerId))}”</blockquote>`}
    ${proposal.kind === "fealty" ? `<p class="ae-terms" data-ae-terms>${esc(AI_ENVOY_FEALTY_NOTE)}</p>` : ""}
    ${note ? `<p class="ae-note" data-ae-note>${esc(note)}</p>` : ""}
    <div class="ae-actions">
      ${acceptButtonHtml(proposal)}
      <button type="button" data-ae-refuse>Refuse</button>
      <button type="button" data-ae-later>Decide later<span class="ae-cost">Diplomacy</span></button>
    </div>
    ${mapButtonHtml(envoy)}
  </div>`;
};

/** Input that must never reach the map or a sheet below while the card is up. */
const SWALLOWED_EVENTS = ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "wheel"] as const;

const mountCard = (envoy: AiEnvoyPayload, cardDeps: AiEnvoyCardDeps, done: () => void): HTMLElement => {
  const proposal = envoy.kind === "AI" ? aiEnvoyProposal(envoy, cardDeps.state.gold) : undefined;
  // The colour every other screen shows this House in, not the raw one (run 5: yellow here, red in Diplomacy).
  const color = createIdentityOwnerColor(cardDeps.state)(envoy.targetPlayerId);
  const settleMs = cardDeps.settleMs ?? AI_ENVOY_SETTLE_MS;
  let opensAt = Date.now() + settleMs;
  let oathAsked = false;
  const view = { color, crestHtml: emblemFaceHtml(emblemInitial(envoy.houseName), crestFor(cardDeps.state, envoy.targetPlayerId), color) };
  const overlay = document.createElement("div");
  overlay.className = AI_ENVOY_CARD_CLASS;
  overlay.innerHTML = envoy.kind === "AI" && proposal ? aiEnvoyCardHtml(envoy, proposal, view, envoyPriceNote(proposal, cardDeps.state.gold, cardDeps.nextManifestCost?.())) : envoy.kind === "HOUSE" ? houseCardHtml(envoy, view) : "";
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    close("LATER");
  };
  const close = (answer: AiEnvoyAnswer): void => {
    window.removeEventListener("keydown", onKeyDown, true);
    if (!overlay.isConnected) return;
    overlay.remove();
    cardDeps.sendGameMessage({ type: "AI_ENVOY_ANSWER", targetPlayerId: envoy.targetPlayerId, answer, ...(envoy.kind === "AI" && proposal && asksNothing(envoy, proposal) ? { demanded: false } : {}) });
    done();
  };
  for (const type of SWALLOWED_EVENTS) overlay.addEventListener(type, (event) => event.stopPropagation(), { passive: true });
  overlay.addEventListener("click", (event) => {
    event.stopPropagation();
    if (Date.now() < opensAt) return;
    const target = event.target instanceof Element ? event.target.closest("button") : null;
    if (!target || target.disabled) return;
    if (target.hasAttribute("data-ae-refuse")) return close("REFUSED");
    if (target.hasAttribute("data-ae-later")) return close("LATER");
    if (target.hasAttribute("data-ae-map") && envoy.anchor) {
      close("LATER");
      cardDeps.showOnMap(envoy.anchor.x, envoy.anchor.y);
      return;
    }
    if (target.hasAttribute("data-ae-write") && envoy.kind === "HOUSE") {
      close("ACCEPTED");
      cardDeps.writeTo(envoy);
      return;
    }
    if (!target.hasAttribute("data-ae-accept") || !proposal) return;
    // An oath binds for a day, so it takes a second tap: one meant for the drone report under the card swore it unread
    // (fast playtest run 9, pt-explorer). That second tap has its own settling time, so a double tap is not two answers.
    if (proposal.kind === "fealty" && !oathAsked) {
      oathAsked = true;
      opensAt = Date.now() + settleMs;
      if (target.firstChild) target.firstChild.textContent = AI_ENVOY_OATH_CONFIRM;
      return;
    }
    if (proposal.kind === "truce" || proposal.kind === "fealty") {
      const notSignedIn = proposal.kind === "truce" ? "Finish sign-in before sending truce offers." : "Finish sign-in before sending fealty offers.";
      if (!cardDeps.sendGameMessage({ ...proposal.payload, ...envoyCounters(cardDeps.state, proposal.kind, envoy.targetPlayerId) }, notSignedIn)) return;
      noteEnvoyAccepted(proposal.kind, envoy.targetPlayerId);
    } else if (proposal.kind === "trade" || proposal.kind === "talks") {
      close("ACCEPTED");
      cardDeps.openDeal(envoy, proposal.kind === "trade" ? "trade" : "truce");
      return;
    }
    close("ACCEPTED");
  });
  window.addEventListener("keydown", onKeyDown, true);
  document.body.appendChild(overlay);
  overlay.querySelector<HTMLButtonElement>("[data-ae-accept]:not([disabled]), [data-ae-write], [data-ae-later]")?.focus({ preventScroll: true });
  return overlay;
};

const requestSlot = (): void => {
  if (pending.length === 0 || !deps || gapTimer !== undefined) return;
  const cardDeps = deps;
  if (heldByFight(cardDeps)) return;
  enqueueFullscreenCard({
    key: "ai-envoy",
    show: (close) => {
      const next = gapTimer === undefined ? pending.shift() : undefined;
      if (!next) return undefined;
      return mountCard(next, cardDeps, () => {
        gapTimer = setTimeout(() => {
          gapTimer = undefined;
          requestSlot();
        }, AI_ENVOY_GAP_MS);
        close();
      });
    }
  });
};

/** Wired once at start-up (client-ai-envoy.ts). */
export const setAiEnvoyCardDeps = (next: AiEnvoyCardDeps | undefined): void => {
  deps = next;
  requestSlot();
};

/** Shows the envoy now, or once the card or sheet in front of it is gone. */
export const queueAiEnvoyCard = (envoy: AiEnvoyPayload): void => {
  if (pending.some((queued) => queued.targetPlayerId === envoy.targetPlayerId)) return;
  pending.push(envoy);
  requestSlot();
};

/** Envoys not yet shown. */
export const pendingAiEnvoyCardCount = (): number => pending.length;

/** Test-only. */
export const resetAiEnvoyCardsForTests = (): void => {
  pending.length = 0;
  if (gapTimer !== undefined) clearTimeout(gapTimer);
  gapTimer = undefined;
  if (fightTimer !== undefined) clearTimeout(fightTimer);
  fightTimer = undefined;
  heldSince = undefined;
  deps = undefined;
};
