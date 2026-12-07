import { COSMETIC_CONSENT_DELIVER_NOW, cosmeticProduct, type CosmeticProduct } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { createShopApi } from "./client-cosmetic-shop-api.js";
import { productCardHtml, productStatus, SHOP_CONSENT, shopReturnNotice, webShopEnabled } from "./client-cosmetic-shop-panel.js";

const count = cosmeticProduct("title-count") as CosmeticProduct;

describe("web shop", () => {
  it("is never on in the apps, and on the web only with the build flag", () => {
    expect(webShopEnabled(true, "1")).toBe(false);
    expect(webShopEnabled(false, undefined)).toBe(false);
    expect(webShopEnabled(false, "1")).toBe(true);
  });

  it("says where the account stands with a product", () => {
    expect(productStatus(count, [], [], true)).toBe("buyable");
    expect(productStatus(count, [], [], false)).toBe("shut");
    // Owned through the game's own list (an earlier purchase, or granted by hand).
    expect(productStatus(count, [], ["flag-high-noble", "ancillaries-lancet-guard"], true)).toBe("owned");
    expect(productStatus(count, [{ orderId: "c-1", productId: count.id, state: "delivered" }], [], true)).toBe("owned");
    expect(productStatus(count, [{ orderId: "c-1", productId: count.id, state: "paid" }], [], true)).toBe("delivering");
    expect(productStatus(count, [{ orderId: "c-1", productId: count.id, state: "awaiting_payment", checkoutUrl: "https://checkout.stripe.com/x" }], [], true)).toBe("awaiting_payment");
    // Back from a paid checkout before the webhook: received, not "Continue payment".
    expect(productStatus(count, [{ orderId: "c-1", productId: count.id, state: "awaiting_payment", checkoutUrl: "https://checkout.stripe.com/x" }], [], true, true)).toBe("confirming");
    expect(productCardHtml(count, "confirming")).not.toContain("data-shop-resume");
    // A refunded order does not count: it can be bought again.
    expect(productStatus(count, [{ orderId: "c-1", productId: count.id, state: "refunded" }], [], true)).toBe("buyable");
  });

  it("shows both consent boxes unticked and the price before Buy, and no Buy once owned or while shut", () => {
    const buyable = productCardHtml(count, "buyable");
    expect(buyable).toContain(COSMETIC_CONSENT_DELIVER_NOW);
    expect(buyable.match(/type="checkbox"/g)).toHaveLength(2);
    expect(buyable).not.toContain("checked");
    expect(buyable).toContain("Buy · USD 4.99");
    expect(buyable).toContain("no advantage in play");
    expect(productCardHtml(count, "owned")).not.toContain("data-shop-buy");
    expect(productCardHtml(count, "shut")).not.toContain("data-shop-buy");
  });

  it("reads the return from Stripe Checkout", () => {
    expect(shopReturnNotice("?shop=paid&order=c-1")).toContain("confirmation email");
    expect(shopReturnNotice("?shop=cancelled")).toContain("Nothing was charged");
    expect(shopReturnNotice("?hosted=paid")).toBeUndefined();
  });

  it("sends the order with the consent and reads the checkout back", async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    const api = createShopApi({
      wsUrl: "wss://api.example.test/ws",
      getIdToken: async () => "token",
      fetchImpl: (async (url: string, init: RequestInit) => {
        calls.push({ url, body: JSON.parse(String(init.body)) });
        return { status: 200, json: async () => ({ ok: true, order: { orderId: "c-1", productId: count.id, state: "awaiting_payment", checkoutUrl: "https://checkout.stripe.com/c" } }) };
      }) as unknown as typeof fetch
    });
    const result = await api.buy(count.id, SHOP_CONSENT);
    expect(result).toEqual({ ok: true, order: { orderId: "c-1", productId: count.id, state: "awaiting_payment", checkoutUrl: "https://checkout.stripe.com/c" } });
    expect(calls[0]?.url).toMatch(/\/hosting\/shop\/orders$/);
    expect(calls[0]?.body).toEqual({ productId: count.id, consent: SHOP_CONSENT });
  });
});
