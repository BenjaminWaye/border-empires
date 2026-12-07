// The web shop (docs/hosted-sectors-plan.md, step 8e): lists the cosmetic
// products, takes both consents and sends the buyer to Stripe Checkout. Web
// only: the native apps show no prices, Buy buttons or links to it (gdd.md §8).
import {
  COSMETIC_CONSENT_DELIVER_NOW,
  COSMETIC_CONSENT_TERMS,
  COSMETIC_CONSENT_WORDING,
  COSMETIC_PRICE_FACTS,
  COSMETIC_PRODUCTS,
  HOSTED_SECTOR_TERMS_VERSION,
  cosmeticDefinition,
  type CosmeticConsent,
  type CosmeticProduct
} from "@border-empires/shared";

import { isAllowedCheckoutUrl } from "../client-hosted-sectors/client-hosted-sector-order.js";
import "../client-hosted-sectors/client-hosted-sectors.css";
import type { ShopApi, ShopOrder } from "./client-cosmetic-shop-api.js";
import "./client-cosmetic-shop.css";

/** Sent with an order only when both boxes were ticked; the hosting service keeps it as proof. */
export const SHOP_CONSENT: CosmeticConsent = { termsVersion: HOSTED_SECTOR_TERMS_VERSION, wording: COSMETIC_CONSENT_WORDING, acceptedTerms: true, requestedDelivery: true };

/**
 * The shop is reachable only in web builds made with VITE_WEB_SHOP=1, since
 * the hosting service that sells is not deployed yet. Never in the apps.
 */
export const webShopEnabled = (native: boolean, flag: string | undefined = import.meta.env.VITE_WEB_SHOP as string | undefined): boolean => !native && flag === "1";

/** Preview pictures from docs/design/cosmetics, by cosmetic id. */
const PREVIEWS: Record<string, string> = { "flag-high-noble": "/shop/count-standard.jpg", "ancillaries-lancet-guard": "/shop/count-lancet-guard.jpg" };

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export const priceLabel = (cents: number): string => `USD ${(cents / 100).toFixed(2)}`;

const TERMS_LINK = `<a href="/purchase-terms.html" target="_blank" rel="noopener">Terms of Sale</a>`;

export type ProductStatus = "owned" | "delivering" | "confirming" | "awaiting_payment" | "buyable" | "shut";

/**
 * Where this account stands with a product: owned (by the gateway's list or a
 * delivered order), paid and on its way, or buyable. `justPaid`: back from a
 * paid checkout, before the payment's webhook has reached the shop.
 */
export const productStatus = (product: CosmeticProduct, orders: readonly ShopOrder[], ownedCosmetics: readonly string[], salesOpen: boolean, justPaid = false): ProductStatus => {
  const live = orders.find((order) => order.productId === product.id && (order.state === "delivered" || order.state === "paid" || order.state === "awaiting_payment"));
  if (live?.state === "delivered" || product.grants.every((id) => ownedCosmetics.includes(id))) return "owned";
  if (live?.state === "paid") return "delivering";
  if (live?.state === "awaiting_payment" && justPaid) return "confirming";
  if (live?.state === "awaiting_payment" && live.checkoutUrl) return "awaiting_payment";
  return salesOpen ? "buyable" : "shut";
};

const actionHtml = (product: CosmeticProduct, status: ProductStatus): string => {
  const id = escapeHtml(product.id);
  if (status === "owned") return `<p class="shop-status is-owned">Owned · show it in Settings → Account</p>`;
  if (status === "delivering") return `<p class="shop-status">Paid · being added to your account</p>`;
  if (status === "confirming") return `<p class="shop-status">Payment received · confirming</p>`;
  if (status === "awaiting_payment") return `<button type="button" class="panel-btn" data-shop-resume="${id}">Continue payment</button>`;
  if (status === "shut") return `<p class="shop-status">Not on sale yet</p>`;
  return `
    <form class="shop-buy" data-shop-buy="${id}">
      <label class="hosted-sector-consent">
        <input type="checkbox" class="sp-check" name="consentTerms" />
        <span>${COSMETIC_CONSENT_TERMS.replace("Terms of Sale", TERMS_LINK)}</span>
      </label>
      <label class="hosted-sector-consent">
        <input type="checkbox" class="sp-check" name="consentDelivery" />
        <span>${COSMETIC_CONSENT_DELIVER_NOW}</span>
      </label>
      <button type="submit" class="panel-btn season-lobby-lets-go-btn">Buy · ${priceLabel(product.priceUsdCents)}</button>
    </form>`;
};

export const productCardHtml = (product: CosmeticProduct, status: ProductStatus): string => {
  const items = product.grants.map((id) => {
    const definition = cosmeticDefinition(id);
    const preview = PREVIEWS[id];
    return `<figure class="shop-item">${preview ? `<img src="${preview}" alt="" loading="lazy" />` : ""}<figcaption><strong>${escapeHtml(definition?.label ?? id)}</strong></figcaption></figure>`;
  }).join("");
  return `
    <article class="shop-product">
      <h3>${escapeHtml(product.name)}</h3>
      <div class="shop-items">${items}</div>
      ${product.title ? `<p class="shop-title-line">+ the title <strong>${escapeHtml(product.title)}</strong> before your House name</p>` : ""}
      <p class="shop-price"><strong>${priceLabel(product.priceUsdCents)}</strong></p>
      <p class="hosted-sector-meta">${COSMETIC_PRICE_FACTS}</p>
      ${actionHtml(product, status)}
    </article>`;
};

/** The notice for a return from Stripe Checkout (`?shop=paid|cancelled`), or undefined for any other page. */
export const shopReturnNotice = (search: string): string | undefined => {
  const returned = new URLSearchParams(search).get("shop");
  if (returned === "paid") return "Thank you. Your confirmation email is on its way, and the item is added to your account right after.";
  if (returned === "cancelled") return "Payment cancelled. Nothing was charged.";
  return undefined;
};

export type ShopPanelDeps = {
  api: ShopApi;
  ownedCosmetics: () => readonly string[];
  navigate: (url: string) => void;
  pageIsLocal: boolean;
  whenAuthReady: () => Promise<void>;
};

export const mountCosmeticShopPanel = (deps: ShopPanelDeps): { open: (notice?: string) => Promise<void> } => {
  let panel: HTMLElement | undefined;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  /** Opened on the return from a paid checkout: until the payment is confirmed, show it as received. */
  let justPaid = false;
  /** Payment pages by product, from the last load; never taken from the page's own markup. */
  const checkoutUrls = new Map<string, string>();

  const setBody = (html: string): void => {
    const body = panel?.querySelector<HTMLElement>("[data-shop-body]");
    if (body) body.innerHTML = html;
  };
  const close = (): void => {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = undefined;
    panel?.remove();
    panel = undefined;
  };
  const pay = (url: string | undefined): void => {
    if (url && isAllowedCheckoutUrl(url, deps.pageIsLocal)) deps.navigate(url);
    else setBody(`<p role="alert">Payment could not be started. Nothing was charged.</p>`);
  };

  const render = async (notice?: string): Promise<void> => {
    const loaded = await deps.api.load();
    if (!panel) return;
    if (!loaded.ok) {
      setBody(`<p role="alert">${escapeHtml(loaded.message)}</p>`);
      return;
    }
    checkoutUrls.clear();
    for (const order of loaded.orders) if (order.state === "awaiting_payment" && order.checkoutUrl) checkoutUrls.set(order.productId, order.checkoutUrl);
    const statuses = COSMETIC_PRODUCTS.map((product) => productStatus(product, loaded.orders, deps.ownedCosmetics(), loaded.salesOpen, justPaid));
    setBody(`${notice ? `<p class="shop-notice" role="status">${escapeHtml(notice)}</p>` : ""}${COSMETIC_PRODUCTS.map((product, i) => productCardHtml(product, statuses[i] ?? "shut")).join("")}`);
    // A payment is confirmed, and a paid order handed over, within a minute or two: look again until it is.
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = statuses.includes("delivering") || statuses.includes("confirming") ? setTimeout(() => void render(), 10_000) : undefined;
  };

  const buy = async (form: HTMLFormElement): Promise<void> => {
    const productId = form.dataset.shopBuy ?? "";
    const terms = form.querySelector<HTMLInputElement>('input[name="consentTerms"]')?.checked === true;
    const delivery = form.querySelector<HTMLInputElement>('input[name="consentDelivery"]')?.checked === true;
    if (!terms || !delivery) {
      form.querySelector(".shop-error")?.remove();
      form.insertAdjacentHTML("beforeend", `<p class="shop-error" role="alert">Tick both boxes to continue.</p>`);
      return;
    }
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (button) button.disabled = true;
    const result = await deps.api.buy(productId, SHOP_CONSENT);
    if (!result.ok) {
      if (button) button.disabled = false;
      form.querySelector(".shop-error")?.remove();
      form.insertAdjacentHTML("beforeend", `<p class="shop-error" role="alert">${escapeHtml(result.message)}</p>`);
      return;
    }
    pay(result.order.checkoutUrl);
  };

  const open = async (notice?: string): Promise<void> => {
    if (!panel) {
      panel = document.createElement("section");
      panel.className = "hosted-sectors-panel";
      panel.innerHTML = `
        <div class="hosted-sectors-card sp-panel cosmetic-shop-card" role="dialog" aria-label="Shop">
          <button type="button" class="hosted-sectors-close" data-shop-close aria-label="Close">×</button>
          <h2>Shop</h2>
          <div data-shop-body><p class="hosted-sector-meta">Loading…</p></div>
        </div>`;
      panel.addEventListener("click", (event) => {
        const target = event.target instanceof Element ? event.target : undefined;
        if (target?.closest("[data-shop-close]")) close();
        const resume = target?.closest<HTMLElement>("[data-shop-resume]")?.dataset.shopResume;
        if (resume) pay(checkoutUrls.get(resume));
      });
      panel.addEventListener("submit", (event) => {
        event.preventDefault();
        if (event.target instanceof HTMLFormElement && event.target.dataset.shopBuy) void buy(event.target);
      });
      document.body.append(panel);
    }
    await render(notice);
  };

  document.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("[data-cosmetic-shop-open]")) void open();
  });
  // Back from Stripe Checkout.
  const notice = shopReturnNotice(window.location.search);
  justPaid = new URLSearchParams(window.location.search).get("shop") === "paid";
  if (notice !== undefined) {
    window.history.replaceState(null, "", "/");
    void deps.whenAuthReady().catch(() => undefined).then(() => open(notice));
  }
  return { open };
};
