// The shop's pages (client-cosmetic-shop-panel.ts): a product's pitch, then a
// second step with the two consent boxes and the payment button, so the legal
// text never crowds the story. Copy follows docs/lore/galactic-lore.md §2: a
// Count is a mark of standing at Court that commands nothing and wins nothing.
import {
  COSMETIC_CONSENT_DELIVER_NOW,
  COSMETIC_CONSENT_TERMS,
  COSMETIC_PRICE_FACTS,
  cosmeticDefinition,
  type CosmeticProduct
} from "@border-empires/shared";

import { titledNameHtml } from "../client-account-title/client-account-title.js";
import { crestConfirmPictureHtml } from "./client-cosmetic-shop-crests.js";
import { lookConfirmHtml } from "./client-cosmetic-shop-looks.js";
import "../client-account-title/client-account-title.css";

export type ProductStatus = "owned" | "delivering" | "confirming" | "awaiting_payment" | "buyable" | "shut";

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export const priceLabel = (cents: number): string => `USD ${(cents / 100).toFixed(2)}`;

const TERMS_LINK = `<a class="shop-terms-link" href="/purchase-terms.html" target="_blank" rel="noopener">Terms of Sale</a>`;

/** Which live 3D picture replaces a still once it draws: the Count's guard and flag, or the aether-age looks' two standards and two soldiers. */
export const SHOP_LIVE_PREVIEWS = ["guard", "flag", "look-flags", "look-guards"] as const;
export type ShopLivePreview = (typeof SHOP_LIVE_PREVIEWS)[number];
export const isShopLivePreview = (kind: string | undefined): kind is ShopLivePreview => (SHOP_LIVE_PREVIEWS as readonly (string | undefined)[]).includes(kind);

type Feature = { heading: string; body: string; picture?: { src: string; before: string; after: string; live?: ShopLivePreview } };
type Pitch = {
  headline: string;
  subhead: string;
  lede: string;
  features: readonly Feature[];
  promise: string;
  cta: string;
  /** What the confirm step lists, in the pitch's own words. */
  items: readonly string[];
  /** Shown instead of the pitch once the product is owned. */
  owned: { headline: string; body: string };
};

/** The story each product is sold with. A product without one gets a plain card. */
const PITCHES: Readonly<Record<string, Pitch>> = {
  "title-count": {
    headline: "Rise to Count",
    subhead: "The Court has taken notice of your House.",
    lede: "Every House lands under a plain banner. A Count's House doesn't.",
    features: [
      {
        heading: "A gilded standard",
        body: "Your muster flag becomes a gold aureole round a gem in your colours, with gilded wings and streamers. Every rival who sees your army coming sees it.",
        picture: { src: "/shop/count-standard-compare.webp", before: "Plain banner", after: "Gilded standard", live: "flag" }
      },
      {
        heading: "The Lancet guard",
        body: "Your ancillaries march in the long coats and hooded helms of a Court guard, carrying lancet carbines. Build a Titanium Weapons Factory and they wear titanium plate.",
        picture: { src: "/shop/count-guard-compare.webp", before: "Standard ancillary", after: "Lancet guard", live: "guard" }
      },
      {
        heading: "The title",
        body: "\"Count\" in gold before your House name, on every contest roster and on your House's public profile."
      }
    ],
    promise: "Yours for good, in every contest. A mark of standing only: it commands nothing and wins nothing.",
    cta: "Become a Count",
    items: ["Gilded standard", "Lancet guard", "The title Count"],
    owned: { headline: "You are a Count", body: "Your House flies the gilded standard and fields the Lancet guard, in every contest." }
  }
};

const rosterPreviewHtml = (houseName: string, title: string | undefined): string => `
    <ol class="shop-roster" aria-label="A contest roster">
      <li>Ashgrove</li>
      <li class="is-you">${titledNameHtml(escapeHtml(houseName || "Your House"), title)}</li>
      <li>Vell</li>
    </ol>`;

const featureHtml = (feature: Feature, index: number, houseName: string, title: string | undefined): string => {
  const picture = feature.picture
    ? `<figure class="shop-compare"${feature.picture.live ? ` data-shop-live="${feature.picture.live}"` : ""}><img src="${feature.picture.src}" alt="${escapeHtml(`${feature.picture.before}, then ${feature.picture.after}`)}" loading="lazy" />
        <figcaption><span>${escapeHtml(feature.picture.before)}</span><span class="is-paid">${escapeHtml(feature.picture.after)}</span></figcaption></figure>`
    // The title has no picture: show it on the player's own name in a contest roster, where rivals will see it.
    : rosterPreviewHtml(houseName, title);
  return `<section class="shop-feature${index % 2 === 1 ? " is-flipped" : ""}">
      ${picture}
      <div class="shop-feature-text"><h4>${escapeHtml(feature.heading)}</h4><p>${escapeHtml(feature.body)}</p></div>
    </section>`;
};

/** The footer pinned to the bottom of the pitch: the one action, then the price facts. */
const footerHtml = (product: CosmeticProduct, status: ProductStatus, cta: string): string => {
  const id = escapeHtml(product.id);
  const price = priceLabel(product.priceUsdCents);
  const action = status === "buyable"
    ? `<button type="button" class="shop-cta" data-shop-claim="${id}">${escapeHtml(cta)} · ${price}</button>`
    : status === "awaiting_payment"
      ? `<button type="button" class="shop-cta" data-shop-resume="${id}">Continue payment · ${price}</button>`
      : `<p class="shop-status">Not on sale yet</p>`;
  return `<footer class="shop-footer">${action}<p class="shop-facts">${COSMETIC_PRICE_FACTS}</p></footer>`;
};

/** Paid, confirming or owned: say so first, not the pitch. */
const doneHtml = (product: CosmeticProduct, status: ProductStatus, pitch: Pitch | undefined, houseName: string): string => {
  const owned = status === "owned";
  const headline = owned ? pitch?.owned.headline ?? "Owned" : "Payment received";
  const body = owned
    ? pitch?.owned.body ?? "It is on your account."
    : status === "confirming" ? `Confirming your payment. Your ${product.title ? "title" : "item"} is added within a minute or two.` : `Your ${product.title ? "title" : "item"} is on its way to your account.`;
  return `
    <article class="shop-product shop-done" data-shop-state="${status}">
      <header class="shop-hero">
        <h3 class="shop-headline">${escapeHtml(headline)}</h3>
        <p class="shop-subhead">${escapeHtml(body)}</p>
      </header>
      ${product.title ? rosterPreviewHtml(houseName, product.title) : ""}
      ${owned ? `<button type="button" class="shop-cta" data-shop-looks>Choose your looks</button>` : `<p class="shop-status" role="status">Paid · being added to your account</p>`}
    </article>`;
};

/** The first step: the story, and one button that leads to the confirm step. */
export const productCardHtml = (product: CosmeticProduct, status: ProductStatus, houseName = ""): string => {
  const pitch = PITCHES[product.id];
  if (status === "owned" || status === "delivering" || status === "confirming") return doneHtml(product, status, pitch, houseName);
  if (!pitch) {
    const items = product.grants.map((id) => `<li>${escapeHtml(cosmeticDefinition(id)?.label ?? id)}</li>`).join("");
    return `<article class="shop-product"><h3 class="shop-headline">${escapeHtml(product.name)}</h3><ul>${items}</ul>${footerHtml(product, status, "Buy")}</article>`;
  }
  return `
    <article class="shop-product">
      <header class="shop-hero">
        <h3 class="shop-headline">${escapeHtml(pitch.headline)}</h3>
        <p class="shop-subhead">${escapeHtml(pitch.subhead)}</p>
      </header>
      <p class="shop-lede">${escapeHtml(pitch.lede)}</p>
      ${pitch.features.map((feature, i) => featureHtml(feature, i, houseName, product.title)).join("")}
      <p class="shop-promise">${escapeHtml(pitch.promise)}</p>
      ${footerHtml(product, status, pitch.cta)}
    </article>`;
};

/** The second step: what is being bought, both consent boxes unticked, and the payment button. `color`: the House colour, for a crest's picture. */
export const productConfirmHtml = (product: CosmeticProduct, color = "#4fb3ff"): string => {
  const price = priceLabel(product.priceUsdCents);
  const pitchItems = PITCHES[product.id]?.items;
  const items = pitchItems
    ? pitchItems.map(escapeHtml)
    : [...product.grants.map((id) => escapeHtml(cosmeticDefinition(id)?.label ?? id)), ...(product.title ? [`the title ${escapeHtml(product.title)}`] : [])];
  return `
    <form class="shop-confirm" data-shop-buy="${escapeHtml(product.id)}">
      <button type="button" class="shop-back" data-shop-back>‹ Back</button>
      <h3 class="shop-headline">${escapeHtml(PITCHES[product.id]?.headline ?? product.name)}</h3>
      ${crestConfirmPictureHtml(product, color)}${lookConfirmHtml(product)}
      <p class="shop-summary">${items.join(" · ")}</p>
      <p class="shop-confirm-price">${price}</p>
      <p class="shop-facts">${COSMETIC_PRICE_FACTS}</p>
      <label class="shop-consent">
        <input type="checkbox" class="sp-check" name="consentTerms" />
        <span>${COSMETIC_CONSENT_TERMS.replace("Terms of Sale", TERMS_LINK)}</span>
      </label>
      <label class="shop-consent">
        <input type="checkbox" class="sp-check" name="consentDelivery" />
        <span>${COSMETIC_CONSENT_DELIVER_NOW}</span>
      </label>
      <button type="submit" class="shop-cta">Pay ${price}</button>
    </form>`;
};
