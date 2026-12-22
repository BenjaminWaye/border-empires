import { CREST_COSMETIC_IDS, PAID_CREST_PRICE_USD_CENTS, type CrestCosmeticId } from "@border-empires/shared";

import { esc } from "./client-crest-escape.js";
import { crestLabel, emblemFaceHtml } from "./client-house-crest.js";
import "./client-crest-picker.css";

// The crest picker: every crest the account may show, each as the House's
// own insignia, plus "Letter" (no crest). It lives in the Edit Name,
// Colour & Crest dialog (client-profile-edit-crest.ts). `attr` names the data
// attribute the click handler reads; the picked id is its value ("" = letter).
// Paid crests the account does not own are shown after the rest, locked and
// priced, only when the web shop is open to it (`forSale`); a press opens the
// shop on that crest (data-cosmetic-shop-open, client-cosmetic-shop-panel.ts).

export type CrestPickerInput = {
  color: string;
  initial: string;
  selected: CrestCosmeticId | undefined;
  /** Crests this account may show: the free ones and any it bought. */
  available: readonly CrestCosmeticId[];
  /** Paid crests to offer, locked, with their price. Empty where the shop is shut (the apps, guests). */
  forSale?: readonly CrestCosmeticId[];
  disabled: boolean;
  attr: "data-profile-edit-crest";
};

export const crestPickerHtml = (input: CrestPickerInput): string => {
  const usable = new Set(input.available);
  const face = (id: CrestCosmeticId | undefined): string =>
    `<span class="crest-pick-emblem house-emblem">${emblemFaceHtml(input.initial, id, input.color)}</span>`;
  const option = (id: CrestCosmeticId | "", label: string): string => {
    const active = (input.selected ?? "") === id;
    return `<button type="button" class="crest-pick${active ? " is-active" : ""}" ${input.attr}="${id}" aria-pressed="${active}" aria-label="${esc(label)}" title="${esc(label)}" ${input.disabled ? "disabled" : ""}>
      ${face(id || undefined)}<span class="crest-pick-name">${esc(label)}</span></button>`;
  };
  const crests = CREST_COSMETIC_IDS.filter((id) => usable.has(id)).map((id) => option(id, crestLabel(id)));
  const price = `$${(PAID_CREST_PRICE_USD_CENTS / 100).toFixed(2)}`;
  const locked = CREST_COSMETIC_IDS.filter((id) => !usable.has(id) && input.forSale?.includes(id)).map((id) => {
    const label = `${crestLabel(id)}: buy for ${price}`;
    return `<button type="button" class="crest-pick is-for-sale" data-cosmetic-shop-open="${id}" aria-label="${esc(label)}" title="${esc(label)}">
      ${face(id)}<span class="crest-pick-name">${esc(crestLabel(id))}</span><span class="crest-pick-price">${price}</span></button>`;
  });
  return `<div class="crest-picker" role="group" aria-label="House crest">${option("", "Letter")}${crests.join("")}${locked.join("")}</div>`;
};

/** The crest a picker button asks for: undefined when it is not a picker button, null for the letter. */
export const pickedCrest = (button: HTMLElement | null, attr: CrestPickerInput["attr"]): CrestCosmeticId | null | undefined => {
  const value = button?.getAttribute(attr);
  if (value === undefined || value === null) return undefined;
  if (value === "") return null;
  return (CREST_COSMETIC_IDS as readonly string[]).includes(value) ? (value as CrestCosmeticId) : undefined;
};
