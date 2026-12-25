// The web shop, "the Court" (docs/hosted-sectors-plan.md, step 8e; docs/cosmetics.md
// "The shop page"): the shelves, a page per product with its purchase box, and
// the page a buyer comes back to from Stripe Checkout. Web only: the native
// apps show no prices, Buy buttons or links to it (gdd.md §8).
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
import "../client-account-title/client-account-title.css";
import type { ShopApi, ShopOrder } from "./client-cosmetic-shop-api.js";
import { catalogueHtml, type ShelfEntry } from "./client-cosmetic-shop-catalogue.js";
import { isCrestProduct } from "./client-cosmetic-shop-crests.js";
import { productDetailHtml } from "./client-cosmetic-shop-detail.js";
import { escapeHtml, isShopLivePreview, type ProductStatus, type ShopLivePreview } from "./client-cosmetic-shop-html.js";
import { shopErrorMessage, shopReturnFrom, successHtml } from "./client-cosmetic-shop-outcome.js";
import "./client-cosmetic-shop.css";
import "./client-cosmetic-shop-catalogue.css";
import "./client-cosmetic-shop-detail.css";

export { priceLabel, shopPriceCents, type ProductStatus, type ShopLivePreview } from "./client-cosmetic-shop-html.js";
export { shopErrorMessage, shopReturnNotice } from "./client-cosmetic-shop-outcome.js";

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

/** Placeholder cards in the page's shape while the shop loads. */
const LOADING_HTML = `<div class="shop-skeleton" aria-busy="true" aria-label="Loading the Court"><span class="is-hero"></span><span class="is-wide"></span><div>${"<span></span>".repeat(4)}</div></div>`;

export type ShopPanelDeps = {
  api: ShopApi;
  ownedCosmetics: () => readonly string[];
  /** The player's House name, shown with the title on the Count's page. */
  houseName: () => string;
  /** The player's House colour, for crests and live pictures. */
  houseColor: () => string;
  /** Draws a live 3D picture into its slot, in the House colour; returns its disposer. */
  mountLivePreview?: (kind: ShopLivePreview, slot: HTMLElement, houseColor: string) => { dispose: () => void };
  /** Opens Settings → Account, where an owner chooses which looks to show. */
  openLooks: () => void;
  /** Opens the Edit Name, Colour & Crest dialog, where a crest is worn; Settings when absent. */
  openCrest?: () => void;
  navigate: (url: string) => void;
  pageIsLocal: boolean;
  whenAuthReady: () => Promise<void>;
};

type View = { page: "catalogue" } | { page: "detail"; productId: string } | { page: "success"; orderId?: string; productId?: string };

export const mountCosmeticShopPanel = (deps: ShopPanelDeps): { open: (notice?: string, focus?: string) => Promise<void> } => {
  let panel: HTMLElement | undefined;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  /** Opened on the return from a paid checkout: until the payment is confirmed, show it as received. */
  let justPaid = false;
  let view: View = { page: "catalogue" };
  let notice: string | undefined;
  /** The product whose checkout is starting: every way to buy is locked until it settles (no double buy). */
  let buying: string | undefined;
  /** The last refused order, shown in its product's purchase box. */
  let buyError: { productId: string; message: string } | undefined;
  /** Where the shelves were scrolled to, restored on the way back from a product. */
  let shelfScroll = 0;
  /** Payment pages by product, from the last load; never taken from the page's own markup. */
  const checkoutUrls = new Map<string, string>();
  let last: { orders: readonly ShopOrder[]; salesOpen: boolean } | undefined;
  let drawn = "";

  let previews: { dispose: () => void }[] = [];
  const disposePreviews = (): void => {
    for (const preview of previews) preview.dispose();
    previews = [];
  };
  const scroller = (): HTMLElement | null | undefined => panel?.querySelector<HTMLElement>("[data-shop-scroll]");
  const setBody = (html: string): void => {
    const body = panel?.querySelector<HTMLElement>("[data-shop-body]");
    // Unchanged (a refresh while waiting for a delivery): keep the page and its live pictures as they are.
    if (!body || html === drawn) return;
    drawn = html;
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
    drawn = "";
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && panel) close();
  };
  const showError = (productId: string, message: string): void => {
    buying = undefined;
    buyError = { productId, message };
    draw();
  };
  const pay = (productId: string, url: string | undefined): void => {
    if (url && isAllowedCheckoutUrl(url, deps.pageIsLocal)) {
      buying = productId;
      draw();
      deps.navigate(url);
    } else showError(productId, "Payment could not be started. Nothing was charged.");
  };

  const statusOf = (product: CosmeticProduct): ProductStatus =>
    last ? productStatus(product, last.orders, deps.ownedCosmetics(), last.salesOpen, justPaid) : "shut";
  const contextOf = (product: CosmeticProduct) => {
    const checkout = last?.orders.find((order) => order.productId === product.id && order.state === "awaiting_payment");
    return { ownedCosmetics: deps.ownedCosmetics(), ...(checkout?.amountCents !== undefined ? { checkoutAmountCents: checkout.amountCents } : {}) };
  };

  const pageHtml = (): string => {
    if (!last) return LOADING_HTML;
    const color = deps.houseColor();
    if (view.page === "success") {
      const orderId = view.orderId;
      const productId = view.productId ?? last.orders.find((order) => order.orderId === orderId)?.productId;
      const product = productId ? cosmeticProduct(productId) : undefined;
      return successHtml(product, product ? statusOf(product) : undefined, color);
    }
    const detail = view.page === "detail" ? cosmeticProduct(view.productId) : undefined;
    if (detail) {
      const error = buyError?.productId === detail.id ? buyError.message : undefined;
      return productDetailHtml(detail, statusOf(detail), {
        ...contextOf(detail), color, houseName: deps.houseName(), pending: buying === detail.id, consented: error !== undefined, ...(error ? { error } : {})
      });
    }
    const entries: ShelfEntry[] = COSMETIC_PRODUCTS.map((product) => ({ product, status: statusOf(product), context: contextOf(product) }));
    return catalogueHtml(entries, color, last.salesOpen);
  };

  const draw = (): void => {
    if (!panel) return;
    const banner = notice ? `<p class="shop-banner" role="status">${escapeHtml(notice)}</p>` : "";
    setBody(`${banner}${pageHtml()}`);
    // A payment is confirmed, and a paid order handed over, within a minute or two: look again until it is.
    if (refreshTimer) clearTimeout(refreshTimer);
    const waiting = COSMETIC_PRODUCTS.some((product) => ["delivering", "confirming"].includes(statusOf(product)));
    refreshTimer = waiting ? setTimeout(() => void render(), view.page === "success" ? 4_000 : 10_000) : undefined;
  };

  const render = async (): Promise<void> => {
    const loaded = await deps.api.load();
    if (!panel) return;
    if (!loaded.ok) {
      drawn = "";
      setBody(`<div class="shop-empty" role="alert"><span class="shop-empty-mark" aria-hidden="true">!</span><h3 class="shop-detail-title">The Court is out of reach</h3><p>${escapeHtml(shopErrorMessage(loaded.code, loaded.message))}</p><button type="button" class="shop-cta" data-shop-retry>Try again</button></div>`);
      return;
    }
    checkoutUrls.clear();
    for (const order of loaded.orders) if (order.state === "awaiting_payment" && order.checkoutUrl) checkoutUrls.set(order.productId, order.checkoutUrl);
    last = { orders: loaded.orders, salesOpen: loaded.salesOpen };
    draw();
  };

  const buy = async (form: HTMLFormElement): Promise<void> => {
    const productId = form.dataset.shopBuy ?? "";
    if (buying) return;
    const terms = form.querySelector<HTMLInputElement>('input[name="consentTerms"]')?.checked === true;
    const delivery = form.querySelector<HTMLInputElement>('input[name="consentDelivery"]')?.checked === true;
    if (!terms || !delivery) {
      form.querySelector(".shop-error")?.remove();
      form.querySelector(".shop-cta")?.insertAdjacentHTML("beforebegin", `<p class="shop-error" role="alert">Tick both boxes to continue.</p>`);
      return;
    }
    buying = productId;
    buyError = undefined;
    draw();
    const result = await deps.api.buy(productId, SHOP_CONSENT);
    if (!result.ok) {
      showError(productId, shopErrorMessage(result.code, result.message));
      // The service knows it is owned already: load again so the page says so.
      if (result.code === "ALREADY_OWNED") void render();
      return;
    }
    if (result.order.checkoutUrl) checkoutUrls.set(productId, result.order.checkoutUrl);
    buying = undefined;
    pay(productId, result.order.checkoutUrl);
  };

  const go = (next: View): void => {
    const scroll = scroller();
    if (view.page === "catalogue" && scroll) shelfScroll = scroll.scrollTop;
    view = next;
    notice = undefined;
    draw();
    const after = scroller();
    if (after) after.scrollTop = next.page === "catalogue" ? shelfScroll : 0;
  };

  const onClick = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target : undefined;
    if (!target) return;
    if (target === panel || target.closest("[data-shop-close]")) return close();
    if (buying) return;
    const opened = target.closest<HTMLElement>("[data-shop-open]")?.dataset.shopOpen;
    if (opened && cosmeticProduct(opened)) return go({ page: "detail", productId: opened });
    if (target.closest("[data-shop-back], [data-shop-home]")) return go({ page: "catalogue" });
    if (target.closest("[data-shop-retry]")) {
      drawn = "";
      setBody(LOADING_HTML);
      void render();
      return;
    }
    const equip = target.closest<HTMLElement>("[data-shop-equip]")?.dataset.shopEquip;
    if (equip) {
      const product = cosmeticProduct(equip);
      close();
      (product && isCrestProduct(product) && deps.openCrest ? deps.openCrest : deps.openLooks)();
      return;
    }
    const resume = target.closest<HTMLElement>("[data-shop-resume]")?.dataset.shopResume;
    if (resume) pay(resume, checkoutUrls.get(resume));
  };

  /** `focus`: a product to open on (a paid crest from the crest picker). `start`: the return from checkout. */
  const open = async (openNotice?: string, focus?: string, start?: View): Promise<void> => {
    view = start ?? (focus && cosmeticProduct(focus) ? { page: "detail", productId: focus } : { page: "catalogue" });
    notice = openNotice;
    buyError = undefined;
    if (!panel) {
      panel = document.createElement("section");
      panel.className = "hosted-sectors-panel cosmetic-shop-panel";
      panel.innerHTML = `
        <div class="sp-panel cosmetic-shop-card" role="dialog" aria-modal="true" aria-labelledby="cosmetic-shop-title" tabindex="-1">
          <header class="shop-top">
            <div class="shop-top-text"><h2 class="shop-title" id="cosmetic-shop-title">The Court</h2><p class="shop-tagline">Looks for your House. Never power.</p></div>
            <button type="button" class="shop-close" data-shop-close aria-label="Close the Court">×</button>
          </header>
          <div class="shop-scroll" data-shop-scroll><div class="shop-body" data-shop-body>${LOADING_HTML}</div></div>
        </div>`;
      panel.addEventListener("click", onClick);
      panel.addEventListener("change", (event) => {
        const form = event.target instanceof Element ? event.target.closest<HTMLFormElement>("form[data-shop-buy]") : null;
        if (!form) return;
        const boxes = Array.from(form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
        form.toggleAttribute("data-ready", boxes.every((box) => box.checked));
        if (boxes.every((box) => box.checked)) form.querySelector(".shop-error")?.remove();
      });
      panel.addEventListener("submit", (event) => {
        event.preventDefault();
        if (event.target instanceof HTMLFormElement && event.target.dataset.shopBuy) void buy(event.target);
      });
      document.addEventListener("keydown", onKey);
      document.body.append(panel);
      panel.querySelector<HTMLElement>(".cosmetic-shop-card")?.focus({ preventScroll: true });
    }
    if (last) draw();
    await render();
  };

  document.addEventListener("click", (event) => {
    const opener = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-cosmetic-shop-open]") : null;
    // The attribute's value, when set, names a product to open on (a paid crest from the crest picker).
    if (opener) void open(undefined, opener.dataset.cosmeticShopOpen || undefined);
  });
  // Back from Stripe Checkout: a paid order opens on its success page; a cancelled one on the shelves, saying nothing was charged.
  const returned = shopReturnFrom(window.location.search);
  justPaid = returned?.kind === "paid";
  if (returned) {
    window.history.replaceState(null, "", "/");
    const start: View = returned.kind === "paid" ? { page: "success", ...(returned.orderId ? { orderId: returned.orderId } : {}) } : { page: "catalogue" };
    const message = returned.kind === "cancelled" ? "Payment cancelled. Nothing was charged." : undefined;
    void deps.whenAuthReady().catch(() => undefined).then(() => open(message, undefined, start));
  }
  return { open: (openNotice, focus) => open(openNotice, focus) };
};
