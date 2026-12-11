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
import "../client-account-title/client-account-title.css";

export type ProductStatus = "owned" | "delivering" | "confirming" | "awaiting_payment" | "buyable" | "shut";

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export const priceLabel = (cents: number): string => `USD ${(cents / 100).toFixed(2)}`;

const TERMS_LINK = `<a class="shop-terms-link" href="/purchase-terms.html" target="_blank" rel="noopener">Terms of Sale</a>`;

type Feature = { heading: string; body: string; picture?: { src: string; before: string; after: string } };
type Pitch = { kicker: string; headline: string; subhead: string; lede: string; features: readonly Feature[]; promise: string; cta: string };

/** The story each product is sold with. A product without one gets a plain card. */
const PITCHES: Readonly<Record<string, Pitch>> = {
  "title-count": {
    kicker: "By leave of the Court",
    headline: "Rise to Count",
    subhead: "The Court has taken notice of your House.",
    lede: "Every House lands under a plain banner. A Count's House doesn't.",
    features: [
      {
        heading: "A gilded standard",
        body: "Your muster flag becomes a gold aureole round a gem in your colours, with gilded wings and streamers. Every rival who sees your army coming sees it.",
        picture: { src: "/shop/count-standard-compare.webp", before: "Plain banner", after: "Gilded standard" }
      },
      {
        heading: "The Lancet guard",
        body: "Your ancillaries march in the long coats and hooded helms of a Court guard, carrying lancet rifles. Build a Titanium Weapons Factory and they wear titanium plate.",
        picture: { src: "/shop/count-guard-compare.webp", before: "Standard ancillary", after: "Lancet guard" }
      },
      {
        heading: "The title",
        body: "\"Count\" in gold before your House name, on every contest roster and on your House's public profile."
      }
    ],
    promise: "Yours for good, in every contest. A mark of standing only: it commands nothing and wins nothing.",
    cta: "Become a Count"
  }
};

const featureHtml = (feature: Feature, index: number, houseName: string, title: string | undefined): string => {
  const picture = feature.picture
    ? `<figure class="shop-compare"><img src="${feature.picture.src}" alt="${escapeHtml(`${feature.picture.before}, then ${feature.picture.after}`)}" loading="lazy" />
        <figcaption><span>${escapeHtml(feature.picture.before)}</span><span class="is-paid">${escapeHtml(feature.picture.after)}</span></figcaption></figure>`
    // The title has no picture: show it on the player's own name, as the roster will.
    : `<div class="shop-title-preview">${titledNameHtml(escapeHtml(houseName || "Your House"), title)}</div>`;
  return `<section class="shop-feature${index % 2 === 1 ? " is-flipped" : ""}">
      ${picture}
      <div class="shop-feature-text"><h4>${escapeHtml(feature.heading)}</h4><p>${escapeHtml(feature.body)}</p></div>
    </section>`;
};

const statusHtml = (product: CosmeticProduct, status: ProductStatus): string => {
  const id = escapeHtml(product.id);
  const owned = product.title ? `You are a ${escapeHtml(product.title)}. Choose your looks in Settings → Account.` : "Owned · choose it in Settings → Account";
  if (status === "owned") return `<p class="shop-status is-owned">${owned}</p>`;
  if (status === "delivering") return `<p class="shop-status">Paid · being added to your account</p>`;
  if (status === "confirming") return `<p class="shop-status">Payment received · confirming</p>`;
  if (status === "awaiting_payment") return `<button type="button" class="shop-cta" data-shop-resume="${id}">Continue payment</button>`;
  if (status === "shut") return `<p class="shop-status">Not on sale yet</p>`;
  return "";
};

/** The first step: the story, and one button that leads to the confirm step. */
export const productCardHtml = (product: CosmeticProduct, status: ProductStatus, houseName = ""): string => {
  const price = priceLabel(product.priceUsdCents);
  const pitch = PITCHES[product.id];
  const action = status === "buyable"
    ? `<button type="button" class="shop-cta" data-shop-claim="${escapeHtml(product.id)}">${escapeHtml(pitch?.cta ?? "Buy")} · ${price}</button>`
    : statusHtml(product, status);
  if (!pitch) {
    const items = product.grants.map((id) => `<li>${escapeHtml(cosmeticDefinition(id)?.label ?? id)}</li>`).join("");
    return `<article class="shop-product"><h3 class="shop-headline">${escapeHtml(product.name)}</h3><ul>${items}</ul>${action}<p class="shop-facts">${COSMETIC_PRICE_FACTS}</p></article>`;
  }
  return `
    <article class="shop-product">
      <header class="shop-hero">
        <p class="shop-kicker">${escapeHtml(pitch.kicker)}</p>
        <h3 class="shop-headline">${escapeHtml(pitch.headline)}</h3>
        <p class="shop-subhead">${escapeHtml(pitch.subhead)}</p>
      </header>
      <p class="shop-lede">${escapeHtml(pitch.lede)}</p>
      ${pitch.features.map((feature, i) => featureHtml(feature, i, houseName, product.title)).join("")}
      <p class="shop-promise">${escapeHtml(pitch.promise)}</p>
      <div class="shop-action">${action}</div>
      <p class="shop-facts">${COSMETIC_PRICE_FACTS}</p>
    </article>`;
};

/** The second step: what is being bought, both consent boxes unticked, and the payment button. */
export const productConfirmHtml = (product: CosmeticProduct): string => {
  const price = priceLabel(product.priceUsdCents);
  const items = product.grants.map((id) => escapeHtml(cosmeticDefinition(id)?.label ?? id));
  if (product.title) items.push(`the title ${escapeHtml(product.title)}`);
  return `
    <form class="shop-confirm" data-shop-buy="${escapeHtml(product.id)}">
      <button type="button" class="shop-back" data-shop-back>‹ Back</button>
      <h3 class="shop-headline">${escapeHtml(PITCHES[product.id]?.headline ?? product.name)}</h3>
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
