// COSMETIC_FOUND: opening a waystation also gave the account a cosmetic for
// good (the gateway's waystation-cosmetic-drop.ts, owner decisions
// 2026-12-21). The find is shown on that waystation's Activated card: added
// to the card when it is already open, or held for it while it waits its turn
// (the popup gate, the full-screen card queue). With no card coming for that
// tile, the waystation's tile gets a map marker instead.
import { cosmeticDefinition } from "@border-empires/shared";

import { showActionMarker } from "../client-action-markers/client-action-markers.js";

/** How long a find waits for its tile's card to be announced before it goes up as a map marker. */
export const COSMETIC_FOUND_CARD_WAIT_MS = 1_500;
/** Bound on remembered tiles (cards replaced while waiting never mount). */
const MAX_TRACKED_TILES = 32;

const tileKey = (x: number, y: number): string => `${x},${y}`;

/** Tiles whose Activated card is on its way (gated or queued) but not yet mounted. */
const expectedCards = new Set<string>();
/** Find lines waiting for their tile's card. */
const pendingFinds = new Map<string, { text: string; label: string }>();

const bounded = <T>(collection: Set<T> | Map<T, unknown>): void => {
  if (collection.size <= MAX_TRACKED_TILES) return;
  const oldest = collection.keys().next().value;
  if (oldest !== undefined) collection.delete(oldest);
};

/** The line shown to the player. A guest keeps it only by saving their empire (their id survives the save). */
export const cosmeticFoundCopy = (label: string, isGuest: boolean): string =>
  isGuest
    ? `Found in the waystation: ${label}. Save your empire to keep it.`
    : `Found in the waystation: ${label}. It's yours to keep. Wear it from Settings.`;

/** The Activated card for (x, y) is on its way: a find for that tile waits for it. */
export const expectWaystationCard = (x: number, y: number): void => {
  expectedCards.add(tileKey(x, y));
  bounded(expectedCards);
};

/** The card is mounting now: the find line to show on it, if one arrived. */
export const takeCosmeticFoundForCard = (x: number, y: number): string | undefined => {
  const key = tileKey(x, y);
  expectedCards.delete(key);
  const find = pendingFinds.get(key);
  pendingFinds.delete(key);
  return find?.text;
};

/** The card for (x, y) will not show after all (nothing to show): a held find goes up as a marker. */
export const waystationCardWontShow = (x: number, y: number): void => {
  const key = tileKey(x, y);
  expectedCards.delete(key);
  const find = pendingFinds.get(key);
  pendingFinds.delete(key);
  if (find) showActionMarker(x, y, `Found: ${find.label}`);
};

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);

export const COSMETIC_FOUND_LINE_ID = "waystation-activation-cosmetic-found";

export const cosmeticFoundLineHtml = (text: string): string =>
  `<div id="${COSMETIC_FOUND_LINE_ID}" role="status">${escapeHtml(text)}</div>`;

/** Adds the line to a mounted card. */
const addLineToCard = (overlay: Element, text: string): void => {
  if (overlay.querySelector(`#${COSMETIC_FOUND_LINE_ID}`)) return;
  const body = overlay.querySelector("#waystation-activation-body");
  if (!body) return;
  const holder = document.createElement("div");
  holder.innerHTML = cosmeticFoundLineHtml(text);
  const line = holder.firstElementChild;
  if (!line) return;
  const jump = body.querySelector("#waystation-activation-jump");
  if (jump) body.insertBefore(line, jump);
  else body.appendChild(line);
};

const mountedCardFor = (key: string): Element | null => {
  const overlay = document.getElementById("waystation-activation-overlay");
  return overlay?.getAttribute("data-waystation-tile") === key ? overlay : null;
};

/** Handles COSMETIC_FOUND { cosmeticId, x, y }. */
export const handleCosmeticFoundMessage = (msg: Record<string, unknown>, deps: { isGuest: boolean }): void => {
  const { x, y, cosmeticId } = msg;
  if (typeof x !== "number" || typeof y !== "number" || typeof cosmeticId !== "string") return;
  const label = cosmeticDefinition(cosmeticId)?.label;
  if (!label) return;
  const text = cosmeticFoundCopy(label, deps.isGuest);
  const key = tileKey(x, y);
  const mounted = mountedCardFor(key);
  if (mounted) {
    addLineToCard(mounted, text);
    return;
  }
  pendingFinds.set(key, { text, label });
  bounded(pendingFinds);
  if (expectedCards.has(key)) return;
  // The card may be announced a moment after this message; wait briefly before falling back to a marker.
  setTimeout(() => {
    if (!pendingFinds.has(key) || expectedCards.has(key)) return;
    const late = mountedCardFor(key);
    if (late) {
      pendingFinds.delete(key);
      addLineToCard(late, text);
      return;
    }
    waystationCardWontShow(x, y);
  }, COSMETIC_FOUND_CARD_WAIT_MS);
};

/** Test-only. */
export const resetCosmeticFoundForTests = (): void => {
  expectedCards.clear();
  pendingFinds.clear();
};

export const cosmeticFoundStyles = `
#${COSMETIC_FOUND_LINE_ID} {
  padding: 10px 12px; border-radius: 12px; font-size: 13.5px; font-weight: 700; line-height: 1.45;
  color: #d9f4ff; border: 1px solid rgba(120, 214, 240, 0.42); background: rgba(40, 110, 140, 0.18);
  animation: waystationCosmeticFoundGlow 1.2s ease-out both;
}
@keyframes waystationCosmeticFoundGlow {
  0% { opacity: 0; box-shadow: 0 0 0 rgba(120, 214, 240, 0); }
  40% { opacity: 1; box-shadow: 0 0 22px rgba(120, 214, 240, 0.45); }
  100% { opacity: 1; box-shadow: 0 0 0 rgba(120, 214, 240, 0); }
}
@media (prefers-reduced-motion: reduce) {
  #${COSMETIC_FOUND_LINE_ID} { animation: none; }
}`;
