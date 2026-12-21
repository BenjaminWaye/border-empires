// Aether-age looks in the Court (the web shop): the two waystation standards
// and the two waystation ancillaries skins (owner decision 2026-12-21,
// docs/cosmetics.md "Found in waystations"). Each can turn up when a player
// opens a waystation, and each is sold here for USD 0.99. One live picture
// shows both standards side by side, another both soldiers; under each, a
// tile per look leads to the shop's confirm step (data-shop-claim), like any
// other product. Two pictures, not four, so the shop opens no more WebGL
// contexts than the Count's pitch does.
import { WAYSTATION_LOOK_PRODUCTS, cosmeticDefinition, type CosmeticProduct } from "@border-empires/shared";

import { esc } from "../client-house-crest/client-crest-escape.js";
import type { ProductStatus, ShopLivePreview } from "./client-cosmetic-shop-html.js";
import "./client-cosmetic-shop-looks.css";

const priceTag = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

const LOOK_PRODUCT_IDS: ReadonlySet<string> = new Set(WAYSTATION_LOOK_PRODUCTS.map((product) => product.id));

/** Whether a product is one of the waystation looks (shown in this section, not as a card). */
export const isLookProduct = (product: CosmeticProduct): boolean => LOOK_PRODUCT_IDS.has(product.id);

type LookEntry = { product: CosmeticProduct; status: ProductStatus };

const tileHtml = ({ product, status }: LookEntry): string => {
  const definition = cosmeticDefinition(product.grants[0] ?? "");
  const label = definition?.label ?? product.name;
  const id = esc(product.id);
  const badge = status === "owned" ? `<span class="shop-crest-badge is-owned">Owned</span>`
    : status === "delivering" || status === "confirming" ? `<span class="shop-crest-badge">Arriving</span>`
      : status === "shut" ? `<span class="shop-crest-badge">Soon</span>`
        : `<span class="shop-crest-badge is-price">${priceTag(product.priceUsdCents)}</span>`;
  const face = `<span class="shop-look-name">${esc(label)}</span><span class="shop-look-text">${esc(definition?.description ?? "")}</span>${badge}`;
  if (status === "buyable") return `<button type="button" class="shop-look is-buyable" data-shop-claim="${id}" aria-label="${esc(`${label}: buy for ${priceTag(product.priceUsdCents)}`)}">${face}</button>`;
  if (status === "awaiting_payment") return `<button type="button" class="shop-look is-buyable" data-shop-resume="${id}" aria-label="${esc(`${label}: continue payment`)}">${face}</button>`;
  return `<div class="shop-look${status === "owned" ? " is-owned" : ""}">${face}</div>`;
};

const groupHtml = (entries: readonly LookEntry[], live: ShopLivePreview, label: string): string => {
  if (entries.length === 0) return "";
  const names = entries.map(({ product }) => `<span>${esc(cosmeticDefinition(product.grants[0] ?? "")?.label ?? product.name)}</span>`).join("");
  return `
      <figure class="shop-compare shop-look-stage" data-shop-live="${live}" aria-label="${esc(label)}"><figcaption>${names}</figcaption></figure>
      <div class="shop-look-row">${entries.map(tileHtml).join("")}</div>`;
};

/** The section: both standards, then both ancillaries skins, each with its buy tile. */
export const lookSectionHtml = (entries: readonly LookEntry[]): string => {
  if (entries.length === 0) return "";
  const slot = (entry: LookEntry): string | undefined => cosmeticDefinition(entry.product.grants[0] ?? "")?.slot;
  const price = priceTag(WAYSTATION_LOOK_PRODUCTS[0].priceUsdCents);
  return `
    <section class="shop-crests shop-looks" data-shop-look-section aria-label="Aether-age looks">
      <header class="shop-hero">
        <h3 class="shop-headline">Aether-age looks</h3>
        <p class="shop-subhead">Sometimes found when you open a waystation. Or buy one now, ${price} each.</p>
      </header>
      ${groupHtml(entries.filter((entry) => slot(entry) === "musterFlag"), "look-flags", "The two aether-age standards")}
      ${groupHtml(entries.filter((entry) => slot(entry) === "ancillaries"), "look-guards", "The two aether-age ancillaries")}
      <p class="shop-facts">A look is yours for good, in every contest. Choose what your House shows in Settings, Account. Looks only: nothing here changes how the game plays.</p>
    </section>`;
};

/** The confirm step's line for a look: what it is, in the catalogue's words. */
export const lookConfirmHtml = (product: CosmeticProduct): string => {
  if (!isLookProduct(product)) return "";
  const description = cosmeticDefinition(product.grants[0] ?? "")?.description;
  return description ? `<p class="shop-crest-motion">${esc(description)}</p>` : "";
};
