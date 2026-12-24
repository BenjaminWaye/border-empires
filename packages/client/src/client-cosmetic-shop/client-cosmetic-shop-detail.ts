// A product's page in the Court: a big picture (the still, with its live 3D
// picture drawn over it in the buyer's House colour), what it is and what it
// includes, then the purchase box. The purchase box takes the two consents
// (their wording is fixed by cosmetic-shop-contract.ts and fingerprinted by
// the hosting service, so it is shown exactly) and the payment button; while
// checkout starts it is locked, so nothing can be bought twice.
import {
  COSMETIC_CONSENT_DELIVER_NOW,
  COSMETIC_CONSENT_TERMS,
  COSMETIC_PRICE_FACTS,
  cosmeticDefinition,
  type CosmeticProduct
} from "@border-empires/shared";

import { titledNameHtml } from "../client-account-title/client-account-title.js";
import { foundInWaystations, productDisplayName, productKindLabel } from "./client-cosmetic-shop-catalogue.js";
import { isCrestProduct } from "./client-cosmetic-shop-crests.js";
import { completeSetNote, escapeHtml, priceLabel, shopPriceCents, statusPillHtml, type ProductStatus, type ShopPriceContext } from "./client-cosmetic-shop-html.js";
import { PITCHES, type PitchFeature } from "./client-cosmetic-shop-pitches.js";
import { pieceThumbHtml, productArtHtml, stillArtHtml } from "./client-cosmetic-shop-previews.js";

export type DetailOptions = ShopPriceContext & {
  color: string;
  houseName: string;
  /** Checkout is starting for this product: the box is locked. */
  pending?: boolean;
  /** Both boxes were ticked before (a failed attempt, or checkout starting): keep them ticked. */
  consented?: boolean;
  /** The last order attempt's message, shown in the box. */
  error?: string;
};

const TERMS_LINK = `<a class="shop-terms-link" href="/purchase-terms.html" target="_blank" rel="noopener">Terms of Sale</a>`;

const rosterHtml = (houseName: string, title: string | undefined): string => `
    <ol class="shop-roster" aria-label="A contest roster">
      <li>Ashgrove</li>
      <li class="is-you">${titledNameHtml(escapeHtml(houseName || "Your House"), title)}</li>
      <li>Vell</li>
    </ol>`;

/** What a page says the product is, in the catalogue's or the pitch's words. */
const descriptionFor = (product: CosmeticProduct): string =>
  PITCHES[product.id]?.lede ?? cosmeticDefinition(product.grants[0] ?? "")?.description ?? "";

/** The pieces a product grants, each ticked once owned. A single look lists nothing: the page is that look. */
const includedHtml = (product: CosmeticProduct, options: DetailOptions): string => {
  const pitchItems = PITCHES[product.id]?.items;
  if (!pitchItems && product.grants.length < 2) return "";
  const owned = options.ownedCosmetics ?? [];
  const rows = product.grants.map((id, i) => {
    const have = owned.includes(id);
    return `<li class="${have ? "is-owned" : ""}">${pieceThumbHtml(id, options.color)}<span>${escapeHtml(pitchItems?.[i] ?? cosmeticDefinition(id)?.label ?? id)}</span>${have ? `<span class="shop-piece-owned">✓ Owned</span>` : ""}</li>`;
  });
  if (product.title) rows.push(`<li><span class="shop-thumb is-title" aria-hidden="true">★</span><span>${escapeHtml(pitchItems?.[product.grants.length] ?? `The title ${product.title}`)}</span></li>`);
  return `<div class="shop-included"><h4>Included</h4><ul class="shop-pieces">${rows.join("")}</ul></div>`;
};

const consentHtml = (name: string, text: string, disabled: boolean, checked: boolean): string => `
      <label class="shop-consent">
        <input type="checkbox" class="shop-check" name="${name}"${checked ? " checked" : ""}${disabled ? " disabled" : ""} />
        <span class="shop-check-box" aria-hidden="true"></span>
        <span class="shop-consent-text">${text}</span>
      </label>`;

/** The purchase box for a product that can be bought now. */
const buyFormHtml = (product: CosmeticProduct, options: DetailOptions): string => {
  const owned = options.ownedCosmetics ?? [];
  const cents = shopPriceCents(product, owned);
  const pending = options.pending === true;
  const ticked = pending || options.consented === true;
  const was = cents < product.priceUsdCents ? `<s>${priceLabel(product.priceUsdCents)}</s>` : "";
  return `
    <form class="shop-buy${pending ? " is-pending" : ""}" data-shop-buy="${escapeHtml(product.id)}" novalidate${ticked ? ` data-ready="1"` : ""}${pending ? ` aria-busy="true"` : ""}>
      <div class="shop-buy-price"><span class="shop-buy-amount">${was}${priceLabel(cents)}</span><span class="shop-buy-once">One payment · tax included</span></div>
      ${cents < product.priceUsdCents ? completeSetNote(product, owned) : ""}
      <p class="shop-consent-lead">Two quick confirmations, needed for any digital item:</p>
      ${consentHtml("consentTerms", COSMETIC_CONSENT_TERMS.replace("Terms of Sale", TERMS_LINK), pending, ticked)}
      ${consentHtml("consentDelivery", COSMETIC_CONSENT_DELIVER_NOW, pending, ticked)}
      ${options.error ? `<p class="shop-error" role="alert">${escapeHtml(options.error)}</p>` : ""}
      <button type="submit" class="shop-cta is-pay"${pending ? " disabled" : ""}>${pending ? `<span class="shop-spinner" aria-hidden="true"></span> Opening secure checkout…` : `Pay ${priceLabel(cents)}`}</button>
      <p class="shop-buy-note" role="status">${pending ? "Taking you to Stripe's secure payment page. You come straight back here after." : "You pay on Stripe's secure page, then come straight back here."}</p>
    </form>`;
};

/** The purchase box in every other state: owned, paid and on its way, an open checkout, or not on sale yet. */
const stateBoxHtml = (product: CosmeticProduct, status: ProductStatus, options: DetailOptions): string => {
  const id = escapeHtml(product.id);
  const crest = isCrestProduct(product);
  switch (status) {
    case "owned":
      return `<div class="shop-buy is-owned">${statusPillHtml(product, status)}<p>${escapeHtml(PITCHES[product.id]?.owned.body ?? (crest ? "Wear it from the Edit Name, Colour & Crest dialog." : "Choose what your House shows in Settings, Account."))}</p>
        <button type="button" class="shop-cta" data-shop-equip="${id}">Equip now</button></div>`;
    case "delivering":
    case "confirming":
      return `<div class="shop-buy is-arriving" role="status"><p class="shop-buy-title">Payment received</p><div class="shop-progress" aria-hidden="true"><span></span></div><p>Adding it to your account. This usually takes a few seconds.</p></div>`;
    case "awaiting_payment":
      return `<div class="shop-buy"><p class="shop-buy-title">Your checkout is still open</p><p>Nothing has been charged yet. Pick up where you left off.</p>
        <button type="button" class="shop-cta is-pay" data-shop-resume="${id}">Continue payment${options.checkoutAmountCents !== undefined ? ` · ${priceLabel(options.checkoutAmountCents)}` : ""}</button></div>`;
    case "shut":
      return `<div class="shop-buy is-soon"><p class="shop-buy-title">On sale soon</p><p>The Court is not taking orders yet.</p></div>`;
    case "buyable":
      return buyFormHtml(product, options);
  }
};

const featureHtml = (feature: PitchFeature, options: DetailOptions, title: string | undefined): string => {
  const picture = feature.picture ? stillArtHtml(feature.picture.src, feature.picture.alt, feature.picture.live) : feature.roster ? rosterHtml(options.houseName, title) : "";
  return `<section class="shop-story-row">${picture}<div><h4>${escapeHtml(feature.heading)}</h4><p>${escapeHtml(feature.body)}</p></div></section>`;
};

/** One product's page. */
export const productDetailHtml = (product: CosmeticProduct, status: ProductStatus, options: DetailOptions): string => {
  const pitch = PITCHES[product.id];
  const found = foundInWaystations(product)
    ? `<p class="shop-found">${product.grants.length > 1 ? "Each piece can also turn up when you open a waystation. Find them all and the set is yours." : "Can also turn up when you open a waystation."}</p>`
    : "";
  const story = pitch ? `<div class="shop-story">${pitch.features.map((feature) => featureHtml(feature, options, product.title)).join("")}<p class="shop-promise">${escapeHtml(pitch.promise)}</p></div>` : "";
  return `
    <article class="shop-detail${product.id.startsWith("set-") ? " is-set" : product.title ? " is-title" : ""}" data-shop-detail="${escapeHtml(product.id)}">
      <button type="button" class="shop-back" data-shop-back><span aria-hidden="true">‹</span> All items</button>
      <div class="shop-detail-grid">
        <div class="shop-detail-art">${productArtHtml(product, options.color, { live: true, size: "hero" })}<p class="shop-art-note">${isCrestProduct(product) ? "Shown in your House colour." : "Live preview in your House colour."}</p></div>
        <div class="shop-detail-info">
          <p class="shop-eyebrow">${escapeHtml(productKindLabel(product))}</p>
          <h3 class="shop-detail-title">${escapeHtml(productDisplayName(product))}</h3>
          ${pitch ? `<p class="shop-detail-sub">${escapeHtml(pitch.subhead)}</p>` : ""}
          <p class="shop-detail-text">${escapeHtml(descriptionFor(product))}</p>
          ${found}
          ${includedHtml(product, options)}
          ${stateBoxHtml(product, status, options)}
          <p class="shop-fineprint">${COSMETIC_PRICE_FACTS}</p>
        </div>
      </div>
      ${story}
    </article>`;
};
