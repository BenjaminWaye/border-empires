// The web shop (docs/hosted-sectors-plan.md, step 8e): lists the cosmetic
// products, takes both consents and sends the buyer to Stripe Checkout. Web
// only: the native apps show no prices, Buy buttons or links to it (gdd.md §8).
import {
  COSMETIC_CONSENT_WORDING,
  COSMETIC_PRODUCTS,
  HOSTED_SECTOR_TERMS_VERSION,
  cosmeticProduct,
  type CosmeticConsent,
  type CosmeticProduct
} from "@border-empires/shared";

import { isAllowedCheckoutUrl } from "../client-hosted-sectors/client-hosted-sector-order.js";
import "../client-hosted-sectors/client-hosted-sectors.css";
import type { ShopApi, ShopOrder } from "./client-cosmetic-shop-api.js";
import { isShopLivePreview, productCardHtml, productConfirmHtml, type ProductStatus, type ShopLivePreview } from "./client-cosmetic-shop-html.js";
import { crestGalleryHtml, crestGallerySection, isCrestProduct } from "./client-cosmetic-shop-crests.js";
import { isLookProduct, lookSectionHtml } from "./client-cosmetic-shop-looks.js";
import "./client-cosmetic-shop.css";

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export { priceLabel, productCardHtml, productConfirmHtml, shopPriceCents, type ProductStatus, type ShopLivePreview } from "./client-cosmetic-shop-html.js";

/** Sent with an order only when both boxes were ticked; the hosting service keeps it as proof. */
export const SHOP_CONSENT: CosmeticConsent = { termsVersion: HOSTED_SECTOR_TERMS_VERSION, wording: COSMETIC_CONSENT_WORDING, acceptedTerms: true, requestedDelivery: true };

/**
 * The shop is reachable only in web builds made with VITE_WEB_SHOP=1, since
 * the hosting service that sells is not deployed yet. Never in the apps.
 */
export const webShopEnabled = (native: boolean, flag: string | undefined = import.meta.env.VITE_WEB_SHOP as string | undefined): boolean => !native && flag === "1";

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

/** Placeholder blocks in the page's shape while the shop loads. */
const LOADING_HTML = `<div class="shop-skeleton" aria-busy="true" aria-label="Loading"><span class="is-head"></span><span></span><span class="is-picture"></span><span></span><span class="is-picture"></span></div>`;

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
  /** The player's House name, shown with the title on the pitch. */
  houseName: () => string;
  /** The player's House colour, for the live guard preview. */
  houseColor: () => string;
  /** Draws a live 3D picture into its slot, in the House colour; returns its disposer. */
  mountLivePreview?: (kind: ShopLivePreview, slot: HTMLElement, houseColor: string) => { dispose: () => void };
  /** Opens Settings → Account, where an owner chooses which looks to show. */
  openLooks: () => void;
  navigate: (url: string) => void;
  pageIsLocal: boolean;
  whenAuthReady: () => Promise<void>;
};

export const mountCosmeticShopPanel = (deps: ShopPanelDeps): { open: (notice?: string, focus?: string) => Promise<void> } => {
  let panel: HTMLElement | undefined;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  /** Opened on the return from a paid checkout: until the payment is confirmed, show it as received. */
  let justPaid = false;
  /** The product on its confirm step (consents and Pay), or undefined on the pitch. */
  let confirming: string | undefined;
  /** Payment pages by product, from the last load; never taken from the page's own markup. */
  const checkoutUrls = new Map<string, string>();

  let previews: { dispose: () => void }[] = [];
  const disposePreviews = (): void => {
    for (const preview of previews) preview.dispose();
    previews = [];
  };
  const setBody = (html: string): void => {
    const body = panel?.querySelector<HTMLElement>("[data-shop-body]");
    if (!body) return;
    disposePreviews();
    body.innerHTML = html;
    const mount = deps.mountLivePreview;
    if (!mount) return;
    for (const slot of Array.from(body.querySelectorAll<HTMLElement>("[data-shop-live]"))) {
      const kind = slot.dataset.shopLive;
      if (isShopLivePreview(kind)) previews.push(mount(kind, slot, deps.houseColor()));
    }
  };
  const close = (): void => {
    disposePreviews();
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = undefined;
    panel?.remove();
    panel = undefined;
  };
  const pay = (url: string | undefined): void => {
    if (url && isAllowedCheckoutUrl(url, deps.pageIsLocal)) deps.navigate(url);
    else setBody(`<p role="alert">Payment could not be started. Nothing was charged.</p>`);
  };

  /** The last load, so moving between the pitch and the confirm step needs no new request. */
  let last: { orders: readonly ShopOrder[]; salesOpen: boolean } | undefined;

  const draw = (notice?: string): void => {
    if (!panel || !last) return;
    const { orders, salesOpen } = last;
    const statuses = COSMETIC_PRODUCTS.map((product) => productStatus(product, orders, deps.ownedCosmetics(), salesOpen, justPaid));
    const confirmProduct = confirming ? cosmeticProduct(confirming) : undefined;
    if (!confirmProduct || statuses[COSMETIC_PRODUCTS.findIndex((product) => product.id === confirmProduct.id)] !== "buyable") confirming = undefined;
    const inSection = (product: CosmeticProduct): boolean => isCrestProduct(product) || isLookProduct(product);
    const ownedCosmetics = deps.ownedCosmetics();
    const priceContext = (product: CosmeticProduct) => {
      const checkout = orders.find((order) => order.productId === product.id && order.state === "awaiting_payment");
      return { ownedCosmetics, ...(checkout?.amountCents !== undefined ? { checkoutAmountCents: checkout.amountCents } : {}) };
    };
    const cards = COSMETIC_PRODUCTS.map((product, i) => (inSection(product) ? "" : productCardHtml(product, statuses[i] ?? "shut", deps.houseName(), priceContext(product)))).join("");
    const entries = (keep: (product: CosmeticProduct) => boolean) =>
      COSMETIC_PRODUCTS.flatMap((product, i) => (keep(product) ? [{ product, status: statuses[i] ?? "shut" }] : []));
    const page = confirming && confirmProduct
      ? productConfirmHtml(confirmProduct, deps.houseColor(), ownedCosmetics)
      : `${cards}${lookSectionHtml(entries(isLookProduct))}${crestGalleryHtml(entries(isCrestProduct), deps.houseColor())}`;
    setBody(`${notice ? `<p class="shop-notice" role="status">${escapeHtml(notice)}</p>` : ""}${page}`);
    // A payment is confirmed, and a paid order handed over, within a minute or two: look again until it is.
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = statuses.includes("delivering") || statuses.includes("confirming") ? setTimeout(() => void render(), 10_000) : undefined;
  };

  const render = async (notice?: string): Promise<void> => {
    const loaded = await deps.api.load();
    if (!panel) return;
    if (!loaded.ok) {
      setBody(`<div class="shop-error-state"><p role="alert">${escapeHtml(loaded.message)}</p><button type="button" class="shop-cta" data-shop-retry>Try again</button></div>`);
      return;
    }
    checkoutUrls.clear();
    for (const order of loaded.orders) if (order.state === "awaiting_payment" && order.checkoutUrl) checkoutUrls.set(order.productId, order.checkoutUrl);
    last = { orders: loaded.orders, salesOpen: loaded.salesOpen };
    draw(notice);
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

  /** `focus`: a product to open on. A buyable one opens on its confirm step; a crest that is not shows the crest gallery. */
  const open = async (notice?: string, focus?: string): Promise<void> => {
    confirming = focus && cosmeticProduct(focus) ? focus : undefined;
    if (!panel) {
      panel = document.createElement("section");
      panel.className = "hosted-sectors-panel cosmetic-shop-panel";
      panel.innerHTML = `
        <div class="hosted-sectors-card sp-panel cosmetic-shop-card" role="dialog" aria-label="The Court: shop">
          <button type="button" class="hosted-sectors-close" data-shop-close aria-label="Close">×</button>
          <h2 class="shop-title">The Court</h2>
          <div data-shop-body>${LOADING_HTML}</div>
        </div>`;
      panel.addEventListener("click", (event) => {
        const target = event.target instanceof Element ? event.target : undefined;
        if (target?.closest("[data-shop-close]")) close();
        const claim = target?.closest<HTMLElement>("[data-shop-claim]")?.dataset.shopClaim;
        if (claim || target?.closest("[data-shop-back]")) {
          confirming = claim;
          draw();
          const card = panel?.querySelector<HTMLElement>(".cosmetic-shop-card");
          if (card) card.scrollTop = 0;
        }
        if (target?.closest("[data-shop-retry]")) {
          setBody(LOADING_HTML);
          void render();
        }
        if (target?.closest("[data-shop-looks]")) {
          close();
          deps.openLooks();
        }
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
    // Not buyable (owned, or on its way): show where it sits in its section instead.
    const focusProduct = focus ? cosmeticProduct(focus) : undefined;
    if (focus && focusProduct && !confirming && panel) {
      const section = isLookProduct(focusProduct) ? panel.querySelector("[data-shop-look-section]") : crestGallerySection(panel, focus);
      section?.scrollIntoView({ block: "start" });
    }
  };

  document.addEventListener("click", (event) => {
    const opener = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-cosmetic-shop-open]") : null;
    // The attribute's value, when set, names a product to open on (a paid crest from the crest picker).
    if (opener) void open(undefined, opener.dataset.cosmeticShopOpen || undefined);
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
