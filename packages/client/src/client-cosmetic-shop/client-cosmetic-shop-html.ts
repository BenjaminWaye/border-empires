// The shop's pages (client-cosmetic-shop-panel.ts): a product's pitch, then a
// second step with the two consent boxes and the payment button, so the legal
// text never crowds the story. Copy follows docs/lore/galactic-lore.md §2: a
// Count is a mark of standing at Court that commands nothing and wins nothing.
import {
  COSMETIC_CONSENT_DELIVER_NOW,
  COSMETIC_CONSENT_TERMS,
  COSMETIC_PRICE_FACTS,
  cosmeticDefinition,
  cosmeticOrderAmountCents,
  type CosmeticProduct
} from "@border-empires/shared";

import { titledNameHtml } from "../client-account-title/client-account-title.js";
import { crestConfirmPictureHtml } from "./client-cosmetic-shop-crests.js";
import { lookConfirmHtml } from "./client-cosmetic-shop-looks.js";
import "../client-account-title/client-account-title.css";
import "./client-cosmetic-shop-set.css";

export type ProductStatus = "owned" | "delivering" | "confirming" | "awaiting_payment" | "buyable" | "shut";

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export const priceLabel = (cents: number): string => `USD ${(cents / 100).toFixed(2)}`;

/**
 * What the shop shows a product costing this account: a set the account
 * partly owns costs only its missing pieces (the same share table the hosting
 * service charges by, cosmeticOrderAmountCents). Display only: the server decides.
 */
export const shopPriceCents = (product: CosmeticProduct, ownedCosmetics: readonly string[]): number =>
  cosmeticOrderAmountCents(product, ownedCosmetics) ?? product.priceUsdCents;

/** The set pieces the account already owns, for the "Complete the set" note. */
const ownedPieces = (product: CosmeticProduct, ownedCosmetics: readonly string[]): number =>
  product.grants.filter((id) => ownedCosmetics.includes(id)).length;

/** Shown when a set costs less because some pieces are owned already. */
const completeSetNote = (product: CosmeticProduct, ownedCosmetics: readonly string[]): string => {
  const have = ownedPieces(product, ownedCosmetics);
  return `<p class="shop-set-note">You already have ${have} of its ${product.grants.length} pieces, so you pay only for the rest.</p>`;
};

/** What a page needs to know of the account: what it owns, and what an open checkout charges. */
export type ShopPriceContext = { ownedCosmetics?: readonly string[]; checkoutAmountCents?: number };

const TERMS_LINK = `<a class="shop-terms-link" href="/purchase-terms.html" target="_blank" rel="noopener">Terms of Sale</a>`;

/** Which live 3D picture replaces a still once it draws: the Count's guard and flag, the aether-age looks' two standards and two soldiers, or the Void Legion set's diorama and standards. */
export const SHOP_LIVE_PREVIEWS = ["guard", "flag", "look-flags", "look-guards", "set-diorama", "set-flags"] as const;
export type ShopLivePreview = (typeof SHOP_LIVE_PREVIEWS)[number];
export const isShopLivePreview = (kind: string | undefined): kind is ShopLivePreview => (SHOP_LIVE_PREVIEWS as readonly (string | undefined)[]).includes(kind);

/** `src` is the still shown until (or instead of) the live picture; a live-only picture shows its caption over a placeholder. */
type Feature = { heading: string; body: string; picture?: { src?: string; before: string; after: string; live?: ShopLivePreview } };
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
  },
  "set-void-legion": {
    headline: "The Void Legion",
    subhead: "One armour for everything your House fields.",
    lede: "Matte black plate, dark gunmetal and aether-cyan light, across your towns, your forts, your muster standard and your ancillaries. Every rival who meets your borders sees it.",
    features: [
      {
        heading: "Towns, forts and the standard",
        body: "Your towns rise in black armour lit by cyan windows. Every fort, from Palisade to Thunder Bastion, is plated and seamed with light, and keeps its shape, so a fort still reads as a fort. Your ancillaries march in Void plate.",
        picture: { before: "Your colours", after: "Void Legion set", live: "set-diorama" }
      },
      {
        heading: "The Void Legion standard",
        body: "Black side bands traced with aether circuitry, a dark gunmetal crossbar, and a plinth ringed in cyan light. Your House colour stays on the field, where everyone looks for it.",
        picture: { before: "Plain banner", after: "Void Legion standard", live: "set-flags" }
      },
      {
        heading: "Found in waystations",
        body: "Each piece can also turn up when you open a waystation. Find all three and the set is yours."
      }
    ],
    promise: "Yours for good, in every contest. Looks only: it changes nothing about how your House plays.",
    cta: "Raise the Void Legion",
    items: ["Void Legion standard", "Void plate ancillaries", "Void Legion buildings"],
    owned: { headline: "The Void Legion is yours", body: "Choose which pieces your House shows in Settings, Account." }
  }
};

const rosterPreviewHtml = (houseName: string, title: string | undefined): string => `
    <ol class="shop-roster" aria-label="A contest roster">
      <li>Ashgrove</li>
      <li class="is-you">${titledNameHtml(escapeHtml(houseName || "Your House"), title)}</li>
      <li>Vell</li>
    </ol>`;

const featureHtml = (feature: Feature, index: number, houseName: string, title: string | undefined): string => {
  const still = feature.picture?.src
    ? `<img src="${feature.picture.src}" alt="${escapeHtml(`${feature.picture.before}, then ${feature.picture.after}`)}" loading="lazy" />`
    : "";
  const picture = feature.picture
    ? `<figure class="shop-compare${still ? "" : " is-live-only"}"${feature.picture.live ? ` data-shop-live="${feature.picture.live}"` : ""}>${still}
        <figcaption><span>${escapeHtml(feature.picture.before)}</span><span class="is-paid">${escapeHtml(feature.picture.after)}</span></figcaption></figure>`
    // The title has no picture: show it on the player's own name in a contest roster, where rivals will see it.
    : title ? rosterPreviewHtml(houseName, title) : "";
  return `<section class="shop-feature${index % 2 === 1 ? " is-flipped" : ""}${picture ? "" : " is-text-only"}">
      ${picture}
      <div class="shop-feature-text"><h4>${escapeHtml(feature.heading)}</h4><p>${escapeHtml(feature.body)}</p></div>
    </section>`;
};

/** The footer pinned to the bottom of the pitch: the one action, then the price facts. */
const footerHtml = (product: CosmeticProduct, status: ProductStatus, cta: string, context: ShopPriceContext): string => {
  const id = escapeHtml(product.id);
  const owned = context.ownedCosmetics ?? [];
  const cents = shopPriceCents(product, owned);
  const completing = cents < product.priceUsdCents;
  const action = status === "buyable"
    ? `${completing ? completeSetNote(product, owned) : ""}<button type="button" class="shop-cta" data-shop-claim="${id}">${escapeHtml(completing ? "Complete the set" : cta)} · ${priceLabel(cents)}</button>`
    : status === "awaiting_payment"
      ? `<button type="button" class="shop-cta" data-shop-resume="${id}">Continue payment · ${priceLabel(context.checkoutAmountCents ?? cents)}</button>`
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
export const productCardHtml = (product: CosmeticProduct, status: ProductStatus, houseName = "", context: ShopPriceContext = {}): string => {
  const pitch = PITCHES[product.id];
  const set = product.id.startsWith("set-") ? " shop-set" : "";
  if (status === "owned" || status === "delivering" || status === "confirming") return doneHtml(product, status, pitch, houseName);
  if (!pitch) {
    const items = product.grants.map((id) => `<li>${escapeHtml(cosmeticDefinition(id)?.label ?? id)}</li>`).join("");
    return `<article class="shop-product"><h3 class="shop-headline">${escapeHtml(product.name)}</h3><ul>${items}</ul>${footerHtml(product, status, "Buy", context)}</article>`;
  }
  return `
    <article class="shop-product${set}">
      <header class="shop-hero">
        <h3 class="shop-headline">${escapeHtml(pitch.headline)}</h3>
        <p class="shop-subhead">${escapeHtml(pitch.subhead)}</p>
      </header>
      <p class="shop-lede">${escapeHtml(pitch.lede)}</p>
      ${pitch.features.map((feature, i) => featureHtml(feature, i, houseName, product.title)).join("")}
      <p class="shop-promise">${escapeHtml(pitch.promise)}</p>
      ${footerHtml(product, status, pitch.cta, context)}
    </article>`;
};

/** The second step: what is being bought, both consent boxes unticked, and the payment button. `color`: the House colour, for a crest's picture. */
export const productConfirmHtml = (product: CosmeticProduct, color = "#4fb3ff", ownedCosmetics: readonly string[] = []): string => {
  const cents = shopPriceCents(product, ownedCosmetics);
  const price = priceLabel(cents);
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
      ${cents < product.priceUsdCents ? completeSetNote(product, ownedCosmetics) : ""}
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
