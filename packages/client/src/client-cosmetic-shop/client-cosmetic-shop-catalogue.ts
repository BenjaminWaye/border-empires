// The Court's shelves (shop rework, 2026-12-23): the Void Legion set as the
// featured hero, the Count's title beside it, then the aether-age looks, the
// Prism crests and the waystation crests as cards with big pictures. Every
// card opens its product's page (data-shop-open), where it is bought; no
// purchase starts from a shelf. Pictures here are stills only: no WebGL.
import { WAYSTATION_LOOK_PRODUCTS, cosmeticDefinition, isCrestCosmeticId, isWaystationDropCosmetic, type CosmeticProduct } from "@border-empires/shared";

import { crestLabel } from "../client-house-crest/client-house-crest.js";
import { CREST_PRICE_CENTS, isCrestProduct, isPrismProduct } from "./client-cosmetic-shop-crests.js";
import { escapeHtml, ownedPieceCount, priceLabel, statusPillHtml, type ProductStatus, type ShopPriceContext } from "./client-cosmetic-shop-html.js";
import { PITCHES } from "./client-cosmetic-shop-pitches.js";
import { pieceThumbHtml, productArtHtml } from "./client-cosmetic-shop-previews.js";

export type ShelfEntry = { product: CosmeticProduct; status: ProductStatus; context: ShopPriceContext };

const LOOK_PRODUCT_IDS: ReadonlySet<string> = new Set(WAYSTATION_LOOK_PRODUCTS.map((product) => product.id));

/** Whether a product is one of the aether-age looks (a standard or an ancillaries skin). */
export const isLookProduct = (product: CosmeticProduct): boolean => LOOK_PRODUCT_IDS.has(product.id);

/** What kind of thing a product is, in two or three words. */
export const productKindLabel = (product: CosmeticProduct): string => {
  if (product.title) return "Title";
  if (product.grants.length > 1) return `Set · ${product.grants.length} pieces`;
  if (isPrismProduct(product)) return "Prism crest";
  if (isCrestProduct(product)) return "Crest";
  const slot = cosmeticDefinition(product.grants[0] ?? "")?.slot;
  return slot === "musterFlag" ? "Muster standard" : slot === "ancillaries" ? "Ancillaries" : "Look";
};

/** A product's name as the shop shows it: a crest's own name, a look's catalogue label. */
export const productDisplayName = (product: CosmeticProduct): string => {
  const pitch = PITCHES[product.id];
  if (pitch) return pitch.headline;
  const only = product.grants.length === 1 ? product.grants[0] : undefined;
  if (only !== undefined && isCrestCosmeticId(only)) return crestLabel(only);
  return (only !== undefined ? cosmeticDefinition(only)?.label : undefined) ?? product.name;
};

/** Whether every piece of a product can also be found in a waystation. */
export const foundInWaystations = (product: CosmeticProduct): boolean => product.grants.every((id) => isWaystationDropCosmetic(id));

const openAttrs = (product: CosmeticProduct, status: ProductStatus): string => {
  const name = productDisplayName(product);
  const state = status === "owned" ? "owned" : status === "buyable" ? "see it and buy" : "see it";
  return `type="button" data-shop-open="${escapeHtml(product.id)}" aria-label="${escapeHtml(`${name}: ${state}`)}"`;
};

/** A card on a shelf: the picture, the name, what it is, and its price or state. */
export const productCardHtml = ({ product, status, context }: ShelfEntry, color: string): string => {
  const tag = foundInWaystations(product) && status !== "owned" ? `<span class="shop-card-tag">Found in waystations</span>` : "";
  return `<button class="shop-card${isCrestProduct(product) ? " is-crest" : ""}${status === "owned" ? " is-owned" : ""}" ${openAttrs(product, status)}>
      ${productArtHtml(product, color)}
      <span class="shop-card-body">
        <span class="shop-card-kind">${escapeHtml(productKindLabel(product))}</span>
        <span class="shop-card-name">${escapeHtml(productDisplayName(product))}</span>
        <span class="shop-card-foot">${statusPillHtml(product, status, context)}${tag}</span>
      </span>
    </button>`;
};

/** The featured hero: the Void Legion set, its pieces (ticked when owned) and its price. */
const heroHtml = ({ product, status, context }: ShelfEntry, color: string): string => {
  const pitch = PITCHES[product.id];
  if (!pitch) return "";
  const owned = context.ownedCosmetics ?? [];
  const pieces = product.grants.map((id, i) => {
    const have = owned.includes(id);
    return `<li class="${have ? "is-owned" : ""}">${pieceThumbHtml(id, color)}<span>${escapeHtml(pitch.items[i] ?? cosmeticDefinition(id)?.label ?? id)}</span>${have ? `<span class="shop-piece-owned">✓ Owned</span>` : ""}</li>`;
  }).join("");
  const have = ownedPieceCount(product, owned);
  const action = status === "owned" ? "See the set" : status === "buyable" && have > 0 ? "Complete the set" : status === "awaiting_payment" ? "Continue payment" : "See the set";
  return `
    <section class="shop-hero-card" aria-label="Featured: ${escapeHtml(pitch.headline)}">
      <button class="shop-hero-art" ${openAttrs(product, status)}>${productArtHtml(product, color, { size: "hero" })}</button>
      <div class="shop-hero-text">
        <p class="shop-eyebrow">Featured set</p>
        <h3 class="shop-hero-title">${escapeHtml(pitch.headline)}</h3>
        <p class="shop-hero-sub">${escapeHtml(pitch.subhead)}</p>
        <ul class="shop-pieces" aria-label="In the set">${pieces}</ul>
        <div class="shop-hero-buy">
          ${statusPillHtml(product, status, context)}
          <button class="shop-cta is-cyan" ${openAttrs(product, status)}>${action}</button>
        </div>
      </div>
    </section>`;
};

/** The Count's title, as a wide card under the hero. */
const titleCardHtml = ({ product, status, context }: ShelfEntry, color: string): string => {
  const pitch = PITCHES[product.id];
  if (!pitch) return "";
  return `
    <section class="shop-title-card" aria-label="${escapeHtml(pitch.headline)}">
      <button class="shop-title-art" ${openAttrs(product, status)}>${productArtHtml(product, color, { size: "hero" })}</button>
      <div class="shop-title-text">
        <p class="shop-eyebrow is-gold">Title</p>
        <h3 class="shop-hero-title is-gold">${escapeHtml(status === "owned" ? pitch.owned.headline : pitch.headline)}</h3>
        <p class="shop-hero-sub">${escapeHtml(pitch.items.join(" · "))}</p>
        <div class="shop-hero-buy">
          ${statusPillHtml(product, status, context)}
          <button class="shop-cta is-gold" ${openAttrs(product, status)}>${status === "owned" ? "See it" : "See the title"}</button>
        </div>
      </div>
    </section>`;
};

const shelfHtml = (entries: readonly ShelfEntry[], color: string, heading: string, sub: string, attrs = ""): string =>
  entries.length === 0
    ? ""
    : `<section class="shop-shelf"${attrs} aria-label="${escapeHtml(heading)}">
        <header class="shop-shelf-head"><h3>${escapeHtml(heading)}</h3><p>${escapeHtml(sub)}</p></header>
        <div class="shop-grid${entries.every(({ product }) => isCrestProduct(product)) ? " is-crests" : ""}">${entries.map((entry) => productCardHtml(entry, color)).join("")}</div>
      </section>`;

/** The whole catalogue, in the order the shop sells it. */
export const catalogueHtml = (entries: readonly ShelfEntry[], color: string, salesOpen: boolean): string => {
  const pick = (keep: (product: CosmeticProduct) => boolean) => entries.filter(({ product }) => keep(product));
  const sets = pick((product) => product.grants.length > 1 && !product.title);
  const titles = pick((product) => product.title !== undefined);
  const crestPrice = priceLabel(CREST_PRICE_CENTS);
  const closed = salesOpen ? "" : `<p class="shop-banner" role="status">The Court is not taking orders yet. Look around: buying opens soon.</p>`;
  return `${closed}
    ${sets.map((entry) => heroHtml(entry, color)).join("")}
    ${titles.map((entry) => titleCardHtml(entry, color)).join("")}
    ${shelfHtml(pick(isLookProduct), color, "Aether-age looks", "Standards and ancillaries. Sometimes found when you open a waystation.", " data-shop-look-section")}
    ${shelfHtml(pick(isPrismProduct), color, "Prism series", `Foil-edged crests that glow, in your House colour. ${crestPrice} each.`, ` data-shop-crests="prism"`)}
    ${shelfHtml(pick((product) => isCrestProduct(product) && !isPrismProduct(product)), color, "Waystation crests", `Sometimes found when you open a waystation. ${crestPrice} each.`, ` data-shop-crests="waystation"`)}
    <p class="shop-fineprint">Looks only: nothing in the Court changes how the game plays. Everything here is yours for good, in every contest. <a class="shop-terms-link" href="/purchase-terms.html" target="_blank" rel="noopener">Terms of Sale</a></p>`;
};
