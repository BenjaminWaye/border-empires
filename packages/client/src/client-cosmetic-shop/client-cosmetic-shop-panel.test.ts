import { COSMETIC_CONSENT_DELIVER_NOW, cosmeticProduct, type CosmeticProduct } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { createShopApi } from "./client-cosmetic-shop-api.js";
import { productCardHtml, productConfirmHtml, productStatus, SHOP_CONSENT, shopReturnNotice, webShopEnabled } from "./client-cosmetic-shop-panel.js";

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

  it("sells the title with its story and one button, keeping the consent boxes for the confirm step", () => {
    const pitch = productCardHtml(count, "buyable", "House Brassmoor");
    expect(pitch).toContain("Rise to Count");
    expect(pitch).toContain("A gilded standard");
    expect(pitch).toContain("The Lancet guard");
    // The title is shown on the player's own name, as the roster will show it.
    expect(pitch).toContain(`<span class="account-title">Count</span> House Brassmoor`);
    expect(pitch).toContain("commands nothing and wins nothing");
    expect(pitch).toContain(`data-shop-claim="title-count"`);
    expect(pitch).toContain("Become a Count · USD 4.99");
    expect(pitch).toContain("no advantage in play");
    expect(pitch).not.toContain(`type="checkbox"`);
    expect(pitch).not.toContain("data-shop-buy");
  });

  it("asks for both consents unticked on the confirm step, with the price on the Pay button", () => {
    const confirm = productConfirmHtml(count);
    expect(confirm).toContain(`data-shop-buy="title-count"`);
    expect(confirm).toContain(COSMETIC_CONSENT_DELIVER_NOW);
    expect(confirm.match(/type="checkbox"/g)).toHaveLength(2);
    expect(confirm).not.toContain("checked");
    expect(confirm).toContain("Pay USD 4.99");
    expect(confirm).toContain("no advantage in play");
    expect(confirm).toContain("data-shop-back");
  });

  it("tells a buyer who has paid, or owns it, before any pitch", () => {
    for (const status of ["delivering", "confirming"] as const) {
      const done = productCardHtml(count, status, "Brassmoor");
      expect(done).toContain("Payment received");
      expect(done).not.toContain("Rise to Count");
    }
    const owned = productCardHtml(count, "owned", "Brassmoor");
    expect(owned).toContain("You are a Count");
    expect(owned).toContain("data-shop-looks");
    expect(owned).not.toContain("Rise to Count");
    // The confirm step names the items as the story does.
    expect(productConfirmHtml(count)).toContain("Gilded standard · Lancet guard · The title Count");
  });

  it("offers no way to buy once owned, while paying or while shut", () => {
    expect(productCardHtml(count, "owned")).toContain("You are a Count");
    for (const status of ["owned", "delivering", "confirming", "shut"] as const) {
      expect(productCardHtml(count, status)).not.toContain("data-shop-claim");
      expect(productCardHtml(count, status)).not.toContain("data-shop-buy");
    }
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
