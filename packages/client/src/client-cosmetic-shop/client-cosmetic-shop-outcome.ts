// What the Court says after a purchase attempt: the page a buyer comes back to
// from a paid checkout (payment received, then "it's yours" with Equip now),
// and plain words for every reason an order can be refused
// (apps/sector-control/src/cosmetic-shop/cosmetic-shop-service.ts). Every
// refusal says that nothing was charged, because nothing was.
import type { CosmeticProduct } from "@border-empires/shared";

import { productDisplayName } from "./client-cosmetic-shop-catalogue.js";
import { escapeHtml, type ProductStatus } from "./client-cosmetic-shop-html.js";
import { PITCHES } from "./client-cosmetic-shop-pitches.js";
import { productArtHtml } from "./client-cosmetic-shop-previews.js";

/** A refusal in the buyer's words. Unknown codes keep the service's own message. */
export const shopErrorMessage = (code: string, message: string): string => {
  switch (code) {
    case "ALREADY_OWNED":
      return "You already own this, so nothing was charged. It can take a moment to show as owned.";
    case "PAYMENT_UNAVAILABLE":
      return "Payment couldn't be started just now. Nothing was charged. Try again in a minute.";
    case "SALES_CLOSED":
      return "The Court isn't taking orders right now. Nothing was charged. Try again later.";
    case "EMAIL_NOT_VERIFIED":
      return "Verify your email address first: open the link we sent you, then try again. Nothing was charged.";
    case "ACCOUNT_REQUIRED":
    case "UNAUTHORIZED":
      return "Sign in to your account to buy. Nothing was charged.";
    case "TERMS_OUTDATED":
      return "Our Terms of Sale were just updated. Reload the page and confirm again. Nothing was charged.";
    case "CONSENT_REQUIRED":
      return "Tick both boxes to continue.";
    case "UNAVAILABLE":
      return "Couldn't reach the Court. Check your connection and try again. Nothing was charged.";
    default:
      return message || "Payment could not be started. Nothing was charged.";
  }
};

/** The return from Stripe Checkout: `paid` (with the order, when the page says which), `cancelled`, or undefined. */
export type ShopReturn = { kind: "paid"; orderId?: string } | { kind: "cancelled" };

export const shopReturnFrom = (search: string): ShopReturn | undefined => {
  const params = new URLSearchParams(search);
  const returned = params.get("shop");
  const orderId = params.get("order");
  if (returned === "paid") return orderId ? { kind: "paid", orderId } : { kind: "paid" };
  if (returned === "cancelled") return { kind: "cancelled" };
  return undefined;
};

/** The one-line notice for a return from Stripe Checkout (`?shop=paid|cancelled`), or undefined for any other page. */
export const shopReturnNotice = (search: string): string | undefined => {
  const returned = shopReturnFrom(search);
  if (returned?.kind === "paid") return "Thank you. Your confirmation email is on its way, and the item is added to your account right after.";
  if (returned?.kind === "cancelled") return "Payment cancelled. Nothing was charged.";
  return undefined;
};

/**
 * The page after a paid checkout. Until the payment is confirmed and the item
 * handed over it shows progress; once owned, "It's yours" and Equip now.
 */
export const successHtml = (product: CosmeticProduct | undefined, status: ProductStatus | undefined, color: string): string => {
  const owned = status === "owned";
  const name = product ? productDisplayName(product) : "Your item";
  const headline = owned ? PITCHES[product?.id ?? ""]?.owned.headline ?? `${name} is yours` : "Payment received";
  const body = owned
    ? "It's on your account, in every contest. Put it on now, or later from Settings."
    : "Thank you. Your confirmation email is on its way. We're adding it to your account; this usually takes a few seconds.";
  const equip = owned && product ? `<button type="button" class="shop-cta" data-shop-equip="${escapeHtml(product.id)}">Equip now</button>` : "";
  return `
    <section class="shop-success${owned ? " is-owned" : ""}" data-shop-success aria-live="polite">
      <span class="shop-success-mark" aria-hidden="true">✓</span>
      <h3 class="shop-detail-title">${escapeHtml(headline)}</h3>
      <p class="shop-detail-text">${escapeHtml(body)}</p>
      ${product ? `<div class="shop-success-art">${productArtHtml(product, color, { size: "hero" })}<p class="shop-success-name">${escapeHtml(name)}</p></div>` : ""}
      ${owned ? "" : `<div class="shop-progress" aria-hidden="true"><span></span></div>`}
      <div class="shop-success-actions">${equip}<button type="button" class="shop-cta is-quiet" data-shop-home>Back to the Court</button></div>
    </section>`;
};
