// COSMETIC_FOUND: opening a waystation also gave the account a cosmetic for
// good (the gateway's waystation-cosmetic-drop.ts, owner decisions
// 2026-12-21). The find is shown on that waystation's Activated card: added
// to the card when it is already open, or held for it while it waits its turn
// (the popup gate, the full-screen card queue). With no card coming for that
// tile, the waystation's tile gets a map marker instead.
import { cosmeticDefinition, isCrestCosmeticId, type CrestCosmeticId } from "@border-empires/shared";

import { cosmeticPictureHtml } from "../client-cosmetic-shop/client-cosmetic-shop-previews.js";
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import { rewardHtml } from "./client-waystation-reward-html.js";

/** How long a find waits for its tile's card to be announced before it goes up as a map marker. */
export const COSMETIC_FOUND_CARD_WAIT_MS = 1_500;
/** Bound on remembered tiles (cards replaced while waiting never mount). */
const MAX_TRACKED_TILES = 32;

export type CosmeticFind = { cosmeticId: string; label: string; isGuest: boolean; color: string };

/** Puts a found look on (post-bootstrap); without it (Storybook, early boot) the card has no Wear button. */
let wear: ((cosmeticId: string) => void) | undefined;

/**
 * A crest opens the crest dialog with it picked, since its one change per Sector Contest is saved there; a standard or an
 * ancillary skin goes on at once.
 */
export const installCosmeticWear = (deps: { openCrests: (crest: CrestCosmeticId) => void; send: (payload: unknown) => void }): void => {
  wear = (cosmeticId) => {
    if (isCrestCosmeticId(cosmeticId)) deps.openCrests(cosmeticId);
    else deps.send({ type: "SET_COSMETIC", slot: cosmeticDefinition(cosmeticId)?.slot, cosmeticId });
  };
};

const tileKey = (x: number, y: number): string => `${x},${y}`;

/** Tiles whose Activated card is on its way (gated or queued) but not yet mounted. */
const expectedCards = new Set<string>();
/** Finds waiting for their tile's card. */
const pendingFinds = new Map<string, CosmeticFind>();

const bounded = <T>(collection: Set<T> | Map<T, unknown>): void => {
  if (collection.size <= MAX_TRACKED_TILES) return;
  const oldest = collection.keys().next().value;
  if (oldest !== undefined) collection.delete(oldest);
};

/** The Activated card for (x, y) is on its way: a find for that tile waits for it. */
export const expectWaystationCard = (x: number, y: number): void => {
  expectedCards.add(tileKey(x, y));
  bounded(expectedCards);
};

/** The card is mounting now: the find to show on it, if one arrived. */
export const takeCosmeticFoundForCard = (x: number, y: number): CosmeticFind | undefined => {
  const key = tileKey(x, y);
  expectedCards.delete(key);
  const find = pendingFinds.get(key);
  pendingFinds.delete(key);
  return find;
};

/** The card for (x, y) will not show after all (nothing to show): a held find goes up as a marker. */
export const waystationCardWontShow = (x: number, y: number): void => {
  const key = tileKey(x, y);
  expectedCards.delete(key);
  const find = pendingFinds.get(key);
  pendingFinds.delete(key);
  if (find) showActionMarker(x, y, `Found: ${find.label}`);
};

export const COSMETIC_FOUND_ID = "waystation-activation-cosmetic-found";
export const WEAR_ID = "waystation-activation-wear";

/** Adds the find's picture beside the waystation's own reward. */
export const addCosmeticToCard = (overlay: Element, find: CosmeticFind): void => {
  if (overlay.querySelector(`#${COSMETIC_FOUND_ID}`)) return;
  const rewards = overlay.querySelector(".wsr-rewards");
  if (!rewards) return;
  rewards.insertAdjacentHTML("beforeend", rewardHtml({
    id: COSMETIC_FOUND_ID,
    keep: true,
    art: cosmeticPictureHtml(find.cosmeticId, find.color),
    name: find.label,
    // A guest keeps it only by saving their empire (their id survives the save).
    line: find.isGuest ? "Save your empire to keep it." : "Yours to keep.",
    action: wear ? { id: WEAR_ID, label: "Wear" } : undefined
  }));
  rewards.querySelector(`#${WEAR_ID}`)?.addEventListener("click", (event) => {
    wear?.(find.cosmeticId);
    // A crest is only on once saved in its dialog, so its button stays.
    if (isCrestCosmeticId(find.cosmeticId) || !(event.currentTarget instanceof HTMLButtonElement)) return;
    event.currentTarget.textContent = "Wearing";
    event.currentTarget.disabled = true;
  });
};

const mountedCardFor = (key: string): Element | null => {
  const overlay = document.getElementById("waystation-activation-overlay");
  return overlay?.getAttribute("data-waystation-tile") === key ? overlay : null;
};

/** Handles COSMETIC_FOUND { cosmeticId, x, y }. */
export const handleCosmeticFoundMessage = (msg: Record<string, unknown>, deps: { isGuest: boolean; color?: string | undefined }): void => {
  const { x, y, cosmeticId } = msg;
  if (typeof x !== "number" || typeof y !== "number" || typeof cosmeticId !== "string") return;
  const label = cosmeticDefinition(cosmeticId)?.label;
  if (!label) return;
  const find: CosmeticFind = { cosmeticId, label, isGuest: deps.isGuest, color: deps.color ?? "#38b000" };
  const key = tileKey(x, y);
  const mounted = mountedCardFor(key);
  if (mounted) {
    addCosmeticToCard(mounted, find);
    return;
  }
  pendingFinds.set(key, find);
  bounded(pendingFinds);
  if (expectedCards.has(key)) return;
  // The card may be announced a moment after this message; wait briefly before falling back to a marker.
  setTimeout(() => {
    if (!pendingFinds.has(key) || expectedCards.has(key)) return;
    const late = mountedCardFor(key);
    if (late) {
      pendingFinds.delete(key);
      addCosmeticToCard(late, find);
      return;
    }
    waystationCardWontShow(x, y);
  }, COSMETIC_FOUND_CARD_WAIT_MS);
};

/** Test-only. */
export const resetCosmeticFoundForTests = (): void => {
  expectedCards.clear();
  pendingFinds.clear();
  wear = undefined;
};
