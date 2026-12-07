// The cosmetics shop (plan section 15, step 8e; Terms of Sale section 7a):
// a card in Settings → Account, on the web only (gdd.md §8: the phone apps
// show no prices, Buy buttons or links to the web shop), and only while
// sales are open. Each product shows what it contains and its price; once
// owned it says so. Buying needs both boxes ticked, unticked by default, and
// goes to Stripe's payment page.
import {
  COSMETIC_CATALOG, COSMETIC_CONSENT_IMMEDIATE, COSMETIC_CONSENT_TERMS, COSMETIC_PRODUCTS, currentCosmeticConsent, type CosmeticPurchaseConsent
} from "@border-empires/shared";

import "./client-cosmetics-shop.css";

const BUY_ATTR = "data-shop-buy";
const TERMS_ATTR = "data-shop-consent-terms";
const NOW_ATTR = "data-shop-consent-now";
const MESSAGE_ATTR = "data-shop-message";
const TERMS_LINK = `<a href="/purchase-terms.html" target="_blank" rel="noopener">Terms of Sale</a>`;

export type CosmeticsShopDeps = {
  createOrder: (productId: string, consent: CosmeticPurchaseConsent) => Promise<{ ok: true; checkoutUrl: string } | { ok: false; message: string }>;
  /** Stripe's payment page only (isAllowedCheckoutUrl). */
  isAllowedCheckoutUrl: (url: string) => boolean;
  navigate: (url: string) => void;
};

/** Set at start-up on the web while sales are open; undefined otherwise, and the card is not shown. */
let active: CosmeticsShopDeps | undefined;
/** Shown once after returning from Stripe. */
let returnNotice: string | undefined;

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const price = (cents: number): string => `USD ${(cents / 100).toFixed(2)}`;

const contents = (grants: readonly string[], title: string | undefined): string => {
  const looks = grants.map((id) => COSMETIC_CATALOG.find((entry) => entry.id === id)?.label ?? id);
  return [...looks, ...(title ? [`the title of ${title}, shown before your House name`] : [])].join(", ");
};

export const cosmeticsShopCardHtml = (state: { ownedCosmetics: readonly string[] }): string => {
  if (!active) return "";
  const owned = new Set(state.ownedCosmetics);
  const products = COSMETIC_PRODUCTS.map((product) => {
    const id = escapeHtml(product.id);
    const bought = product.grants.every((grant) => owned.has(grant));
    const buy = bought
      ? `<p class="shop-owned">Owned. Choose when to show it above.</p>`
      : `
        <label class="shop-consent"><input type="checkbox" class="sp-check" ${TERMS_ATTR}="${id}" /><span>${COSMETIC_CONSENT_TERMS.replace("Terms of Sale", TERMS_LINK)}</span></label>
        <label class="shop-consent"><input type="checkbox" class="sp-check" ${NOW_ATTR}="${id}" /><span>${COSMETIC_CONSENT_IMMEDIATE}</span></label>
        <button type="button" class="panel-btn" ${BUY_ATTR}="${id}">Buy for ${price(product.priceUsdCents)}</button>
        <p class="shop-message" ${MESSAGE_ATTR}="${id}" role="alert" hidden></p>`;
    return `
      <div class="shop-product">
        <strong>${escapeHtml(product.name)}</strong>
        <span>${escapeHtml(contents(product.grants, product.title))}. Looks only: no advantage in play. ${price(product.priceUsdCents)}, one payment, tax included.</span>
        ${buy}
      </div>`;
  }).join("");
  return `
    <div class="card auth-settings-card cosmetics-shop-card" data-cosmetics-shop>
      <p>Shop</p>
      ${returnNotice ? `<p class="shop-notice">${escapeHtml(returnNotice)}</p>` : ""}
      ${products}
    </div>`;
};

const show = (doc: Document, productId: string, text: string): void => {
  const message = doc.querySelector<HTMLElement>(`[${MESSAGE_ATTR}="${CSS.escape(productId)}"]`);
  if (!message) return;
  message.textContent = text;
  message.hidden = false;
};

const buy = async (doc: Document, button: HTMLButtonElement, deps: CosmeticsShopDeps): Promise<void> => {
  const productId = button.getAttribute(BUY_ATTR) ?? "";
  const ticked = (attr: string): boolean => doc.querySelector<HTMLInputElement>(`[${attr}="${CSS.escape(productId)}"]`)?.checked === true;
  if (!ticked(TERMS_ATTR) || !ticked(NOW_ATTR)) {
    show(doc, productId, "Tick both boxes to continue.");
    return;
  }
  button.disabled = true;
  const result = await deps.createOrder(productId, currentCosmeticConsent());
  if (result.ok && deps.isAllowedCheckoutUrl(result.checkoutUrl)) {
    deps.navigate(result.checkoutUrl);
    return;
  }
  button.disabled = false;
  show(doc, productId, result.ok ? "The payment page could not be opened. Nothing was charged." : result.message);
};

/**
 * Turns the shop on for this page. `search` is the page's query string: after
 * paying, Stripe sends the player back with ?cosmetic=paid.
 */
export const installCosmeticsShop = (doc: Document, deps: CosmeticsShopDeps, search: string): void => {
  active = deps;
  const back = new URLSearchParams(search).get("cosmetic");
  if (back === "paid") returnNotice = "Thank you. We email your order confirmation, and the item is added to your account right after, usually within minutes.";
  else if (back === "cancelled") returnNotice = "Payment cancelled. Nothing was charged.";
  doc.addEventListener("click", (event) => {
    const button = (event.target as Element | null)?.closest?.<HTMLButtonElement>(`[${BUY_ATTR}]`);
    if (button && active) void buy(doc, button, active);
  });
};

/** For tests. */
export const resetCosmeticsShop = (): void => {
  active = undefined;
  returnNotice = undefined;
};
