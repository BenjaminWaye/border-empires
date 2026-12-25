// What every page of the Court (the web shop) shares: prices, where the
// account stands with a product, and the small state pill each product card
// and product page wear. The pages themselves: client-cosmetic-shop-catalogue.ts
// (the shelves), client-cosmetic-shop-detail.ts (one product and its purchase
// box) and client-cosmetic-shop-outcome.ts (after payment, and errors).
import { cosmeticOrderAmountCents, type CosmeticProduct } from "@border-empires/shared";

import { esc } from "../client-house-crest/client-crest-escape.js";

export type ProductStatus = "owned" | "delivering" | "confirming" | "awaiting_payment" | "buyable" | "shut";

export const escapeHtml = esc;

export const priceLabel = (cents: number): string => `USD ${(cents / 100).toFixed(2)}`;

/**
 * What the shop shows a product costing this account: a set the account
 * partly owns costs only its missing pieces (the same share table the hosting
 * service charges by, cosmeticOrderAmountCents). Display only: the server decides.
 */
export const shopPriceCents = (product: CosmeticProduct, ownedCosmetics: readonly string[]): number =>
  cosmeticOrderAmountCents(product, ownedCosmetics) ?? product.priceUsdCents;

/** The pieces of a product the account already owns. */
export const ownedPieceCount = (product: CosmeticProduct, ownedCosmetics: readonly string[]): number =>
  product.grants.filter((id) => ownedCosmetics.includes(id)).length;

/** Shown when a set costs less because some pieces are owned already. */
export const completeSetNote = (product: CosmeticProduct, ownedCosmetics: readonly string[]): string =>
  `<p class="shop-set-note">You already have ${ownedPieceCount(product, ownedCosmetics)} of its ${product.grants.length} pieces, so you pay only for the rest.</p>`;

/** What a page needs to know of the account: what it owns, and what an open checkout charges. */
export type ShopPriceContext = { ownedCosmetics?: readonly string[]; checkoutAmountCents?: number };

/**
 * Which live 3D picture replaces a still once it draws, on a product's page:
 * the Count's standard and guard, each aether-age look, or the Void Legion set.
 */
export const SHOP_LIVE_PREVIEWS = [
  "guard",
  "flag",
  "look-flag-aether-circuit",
  "look-flag-warp-chevron",
  "look-ancillaries-void-plate",
  "set-diorama",
  "set-flags"
] as const;
export type ShopLivePreview = (typeof SHOP_LIVE_PREVIEWS)[number];
export const isShopLivePreview = (kind: string | undefined): kind is ShopLivePreview => (SHOP_LIVE_PREVIEWS as readonly (string | undefined)[]).includes(kind);

/**
 * A product's state, as one short pill: its price (the reduced price of a
 * partly owned set), Owned, Arriving, Checkout open, or Soon while sales are shut.
 */
export const statusPillHtml = (product: CosmeticProduct, status: ProductStatus, context: ShopPriceContext = {}): string => {
  switch (status) {
    case "owned":
      return `<span class="shop-pill is-owned"><span aria-hidden="true">✓</span> Owned</span>`;
    case "delivering":
    case "confirming":
      return `<span class="shop-pill is-arriving">Arriving</span>`;
    case "awaiting_payment":
      return `<span class="shop-pill is-open">Checkout open</span>`;
    case "shut":
      return `<span class="shop-pill is-soon">Soon</span>`;
    case "buyable": {
      const cents = shopPriceCents(product, context.ownedCosmetics ?? []);
      const was = cents < product.priceUsdCents ? `<s class="shop-pill-was">${priceLabel(product.priceUsdCents)}</s> ` : "";
      return `<span class="shop-pill is-price">${was}${priceLabel(cents)}</span>`;
    }
  }
};
