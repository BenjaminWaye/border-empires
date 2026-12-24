// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ShopApi, ShopOrder, ShopResult } from "./client-cosmetic-shop-api.js";
import { mountCosmeticShopPanel, type ShopPanelDeps } from "./client-cosmetic-shop-panel.js";

// The purchase flow (shop rework, 2026-12-23): a product's page, a locked
// purchase box while checkout starts (no double buy), plain refusals, and the
// page a buyer comes back to from a paid checkout.

type Buy = ShopResult<{ order: ShopOrder }>;

const setup = (options: { buy?: () => Promise<Buy>; orders?: ShopOrder[]; owned?: string[]; salesOpen?: boolean } = {}) => {
  const calls = { buy: 0, load: 0, navigate: [] as string[], looks: 0, crest: 0 };
  const owned = options.owned ?? [];
  const api = {
    load: async () => {
      calls.load += 1;
      return { ok: true as const, salesOpen: options.salesOpen ?? true, orders: options.orders ?? [] };
    },
    buy: () => {
      calls.buy += 1;
      return options.buy ? options.buy() : new Promise<Buy>(() => undefined);
    }
  } as unknown as ShopApi;
  const deps: ShopPanelDeps = {
    api,
    ownedCosmetics: () => owned,
    houseName: () => "Vell",
    houseColor: () => "#2e86c1",
    openLooks: () => { calls.looks += 1; },
    openCrest: () => { calls.crest += 1; },
    navigate: (url) => { calls.navigate.push(url); },
    pageIsLocal: true,
    whenAuthReady: async () => undefined
  };
  return { calls, owned, deps };
};

const tickBoth = (): void => {
  for (const box of Array.from(document.querySelectorAll<HTMLInputElement>("form.shop-buy input[type=checkbox]"))) {
    box.checked = true;
    box.dispatchEvent(new Event("change", { bubbles: true }));
  }
};
const submit = (): void => {
  document.querySelector("form.shop-buy")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("buying in the Court", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    window.history.replaceState(null, "", "/");
    vi.useRealTimers();
  });

  it("opens a product's page from its card, and goes back to the shelves", async () => {
    const { deps } = setup();
    const shop = mountCosmeticShopPanel(deps);
    await shop.open();
    document.querySelector<HTMLElement>('[data-shop-open="crest-phoenix"]')?.click();
    expect(document.querySelector(".shop-detail-title")?.textContent).toBe("Phoenix");
    document.querySelector<HTMLElement>("[data-shop-back]")?.click();
    expect(document.querySelector(".shop-detail")).toBeNull();
    expect(document.querySelectorAll(".shop-card").length).toBeGreaterThan(0);
  });

  it("asks for both boxes before anything is sent, and lights Pay once both are ticked", async () => {
    const { deps, calls } = setup();
    await mountCosmeticShopPanel(deps).open(undefined, "crest-phoenix");
    submit();
    expect(calls.buy).toBe(0);
    expect(document.querySelector(".shop-error")?.textContent).toBe("Tick both boxes to continue.");
    tickBoth();
    expect(document.querySelector("form.shop-buy")?.hasAttribute("data-ready")).toBe(true);
    expect(document.querySelector(".shop-error")).toBeNull();
  });

  it("locks the box while checkout starts, so a second press buys nothing more", async () => {
    const { deps, calls } = setup();
    await mountCosmeticShopPanel(deps).open(undefined, "crest-phoenix");
    tickBoth();
    submit();
    submit();
    expect(calls.buy).toBe(1);
    expect(document.querySelector(".shop-buy")?.classList.contains("is-pending")).toBe(true);
    expect(document.querySelector(".shop-cta.is-pay")?.textContent).toContain("Opening secure checkout");
    expect(document.querySelector<HTMLButtonElement>(".shop-cta.is-pay")?.disabled).toBe(true);
    // Nor can the buyer wander off to start another purchase meanwhile.
    document.querySelector<HTMLElement>("[data-shop-back]")?.click();
    expect(document.querySelector(".shop-detail")).not.toBeNull();
  });

  it("goes to the payment page once the order is made", async () => {
    const { deps, calls } = setup({ buy: async () => ({ ok: true, order: { orderId: "o1", productId: "crest-phoenix", state: "awaiting_payment", checkoutUrl: "https://checkout.stripe.com/c/o1" } }) });
    await mountCosmeticShopPanel(deps).open(undefined, "crest-phoenix");
    tickBoth();
    submit();
    await settle();
    expect(calls.navigate).toEqual(["https://checkout.stripe.com/c/o1"]);
    expect(document.querySelector(".shop-buy")?.classList.contains("is-pending")).toBe(true);
  });

  it("says plainly why an order was refused, keeps both boxes ticked, and lets the buyer try again", async () => {
    const { deps, calls } = setup({ buy: async () => ({ ok: false, code: "PAYMENT_UNAVAILABLE", message: "Payment could not be started." }) });
    await mountCosmeticShopPanel(deps).open(undefined, "crest-phoenix");
    tickBoth();
    submit();
    await settle();
    expect(document.querySelector(".shop-error")?.textContent).toContain("Nothing was charged");
    expect(document.querySelectorAll("form.shop-buy input:checked")).toHaveLength(2);
    submit();
    await settle();
    expect(calls.buy).toBe(2);
  });

  it("loads the shop again when the service says the item is owned already", async () => {
    const { deps, calls } = setup({ buy: async () => ({ ok: false, code: "ALREADY_OWNED", message: "You already own this." }) });
    await mountCosmeticShopPanel(deps).open(undefined, "crest-phoenix");
    const loads = calls.load;
    tickBoth();
    submit();
    await settle();
    expect(document.querySelector(".shop-error")?.textContent).toContain("You already own this");
    expect(calls.load).toBe(loads + 1);
  });

  it("comes back from a paid checkout to a success page, then offers Equip now once the item is owned", async () => {
    vi.useFakeTimers();
    window.history.replaceState(null, "", "/?shop=paid&order=o1");
    const orders: ShopOrder[] = [{ orderId: "o1", productId: "crest-phoenix", state: "awaiting_payment", amountCents: 99 }];
    const { deps, calls } = setup({ orders });
    mountCosmeticShopPanel(deps);
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector("[data-shop-success]")?.textContent).toContain("Payment received");
    expect(document.querySelector("[data-shop-success]")?.textContent).toContain("Phoenix");
    expect(document.querySelector("[data-shop-equip]")).toBeNull();
    orders[0] = { orderId: "o1", productId: "crest-phoenix", state: "delivered", amountCents: 99 };
    await vi.advanceTimersByTimeAsync(4_000);
    expect(document.querySelector("[data-shop-success]")?.textContent).toContain("Phoenix is yours");
    document.querySelector<HTMLElement>("[data-shop-equip]")?.click();
    // A crest is worn from the Edit Name, Colour & Crest dialog; the Court closes.
    expect(calls.crest).toBe(1);
    expect(document.querySelector(".cosmetic-shop-panel")).toBeNull();
  });

  it("says a cancelled checkout charged nothing", async () => {
    window.history.replaceState(null, "", "/?shop=cancelled&order=o1");
    const { deps } = setup();
    mountCosmeticShopPanel(deps);
    await settle();
    await settle();
    expect(document.querySelector(".shop-banner")?.textContent).toBe("Payment cancelled. Nothing was charged.");
  });

  it("tells a buyer when sales are shut and offers no purchase", async () => {
    const { deps } = setup({ salesOpen: false });
    await mountCosmeticShopPanel(deps).open(undefined, "set-void-legion");
    expect(document.querySelector("form.shop-buy")).toBeNull();
    expect(document.querySelector(".shop-buy")?.textContent).toContain("On sale soon");
  });
});
