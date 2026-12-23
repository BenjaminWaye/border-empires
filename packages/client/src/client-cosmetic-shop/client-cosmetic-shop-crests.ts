// House crests in the Court (the web shop): a gallery of every paid crest,
// each as an insignia in the buyer's own House colour, USD 0.99 each (owner
// request 2026-12-15, docs/cosmetics.md "Paid crests"). A press on a crest
// goes to the shop's confirm step for it (data-shop-claim), like any other
// product. Two groups: the foil-edged Prism series (owner decision
// 2026-12-22; they were the gilded relic crests), and the waystation crests
// (owner decision 2026-12-21), which can also be found when a waystation is opened.
import { PAID_CREST_PRODUCTS, cosmeticDefinition, isCrestCosmeticId, type CosmeticProduct } from "@border-empires/shared";

import { isPrismCrest } from "../client-house-crest/client-house-crest-art.js";
import { insigniaSvg } from "../client-house-crest/client-house-crest-insignia.js";
import { esc } from "../client-house-crest/client-crest-escape.js";
import { crestLabel } from "../client-house-crest/client-house-crest.js";
import type { ProductStatus } from "./client-cosmetic-shop-html.js";

const priceTag = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

/** Whether a product is a single paid crest (shown in the gallery, not as a card). */
export const isCrestProduct = (product: CosmeticProduct): boolean =>
  product.title === undefined && product.grants.length === 1 && isCrestCosmeticId(product.grants[0]) && product.grants[0] === product.id;

const tileHtml = (product: CosmeticProduct, status: ProductStatus, color: string): string => {
  const crest = product.grants[0];
  if (!isCrestCosmeticId(crest)) return "";
  const label = crestLabel(crest);
  const id = esc(product.id);
  const badge = status === "owned" ? `<span class="shop-crest-badge is-owned">Owned</span>`
    : status === "delivering" || status === "confirming" ? `<span class="shop-crest-badge">Arriving</span>`
      : status === "shut" ? `<span class="shop-crest-badge">Soon</span>`
        : `<span class="shop-crest-badge is-price">${priceTag(product.priceUsdCents)}</span>`;
  const face = `<span class="shop-crest-emblem">${insigniaSvg(color, crest)}</span><span class="shop-crest-name">${esc(label)}</span>${badge}`;
  if (status === "buyable") return `<button type="button" class="shop-crest is-buyable" data-shop-crest="${id}" data-shop-claim="${id}" aria-label="${esc(`${label}: buy for ${priceTag(product.priceUsdCents)}`)}">${face}</button>`;
  if (status === "awaiting_payment") return `<button type="button" class="shop-crest is-buyable" data-shop-crest="${id}" data-shop-resume="${id}" aria-label="${esc(`${label}: continue payment`)}">${face}</button>`;
  return `<div class="shop-crest${status === "owned" ? " is-owned" : ""}" data-shop-crest="${id}" aria-label="${esc(label)}">${face}</div>`;
};

type CrestEntry = { product: CosmeticProduct; status: ProductStatus };

const isPrismEntry = ({ product }: CrestEntry): boolean => {
  const crest = product.grants[0];
  return isCrestCosmeticId(crest) && isPrismCrest(crest);
};

const prismSectionHtml = (entries: readonly CrestEntry[], color: string, price: string): string => entries.length === 0 ? "" : `
    <section class="shop-crests" data-shop-crests aria-label="Prism series">
      <header class="shop-hero">
        <h3 class="shop-headline">Prism series</h3>
        <p class="shop-subhead">Foil-edged insignia. ${price} each.</p>
      </header>
      <p class="shop-lede">Each wears a foil edge in aether cyan, violet and gold that slowly turns, and its device glows. Your House colour still fills it. Rivals see it beside your name, and on your muster flags stitched in shimmering prism thread.</p>
      <div class="shop-crest-grid">${entries.map(({ product, status }) => tileHtml(product, status, color)).join("")}</div>
      <p class="shop-facts">A crest is yours for good. Wear it from the Edit Name, Colour &amp; Crest dialog; a House still changes its crest once per contest.</p>
    </section>`;

const waystationSectionHtml = (entries: readonly CrestEntry[], color: string, price: string): string => entries.length === 0 ? "" : `
    <section class="shop-crests" data-shop-crests="waystation" aria-label="Crests found in waystations">
      <header class="shop-hero">
        <h3 class="shop-headline">Found in waystations</h3>
        <p class="shop-subhead">Sometimes found when you open a waystation. Or buy one now, ${price} each.</p>
      </header>
      <div class="shop-crest-grid">${entries.map(({ product, status }) => tileHtml(product, status, color)).join("")}</div>
    </section>`;

/** The gallery: one tile per paid crest, in the House's colour; the Prism series first, then the waystation crests. */
export const crestGalleryHtml = (entries: readonly CrestEntry[], color: string): string => {
  if (entries.length === 0) return "";
  const price = priceTag(PAID_CREST_PRODUCTS[0].priceUsdCents);
  return prismSectionHtml(entries.filter(isPrismEntry), color, price) +
    waystationSectionHtml(entries.filter((entry) => !isPrismEntry(entry)), color, price);
};

/** The gallery section holding a crest (its group), or the first one when the crest is not in the gallery. */
export const crestGallerySection = (root: ParentNode, crest: string): Element | null =>
  Array.from(root.querySelectorAll("[data-shop-crests]")).find((section) => section.querySelector(`[data-shop-crest="${CSS.escape(crest)}"]`)) ??
  root.querySelector("[data-shop-crests]");

/** The confirm step's picture for a crest: its insignia, large, in the House colour, and its blazon. */
export const crestConfirmPictureHtml = (product: CosmeticProduct, color: string): string => {
  const crest = product.grants[0];
  if (!isCrestProduct(product) || !isCrestCosmeticId(crest)) return "";
  const blazon = cosmeticDefinition(crest)?.description;
  return `<div class="shop-crest-hero"><span class="shop-crest-emblem is-large">${insigniaSvg(color, crest)}</span>${blazon ? `<p class="shop-crest-motion">${esc(blazon)}</p>` : ""}</div>`;
};
