import { COSMETIC_CONSENT_DELIVER_NOW, cosmeticProduct, type CosmeticProduct } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { createShopApi } from "./client-cosmetic-shop-api.js";
import { productDetailHtml, type DetailOptions } from "./client-cosmetic-shop-detail.js";
import { productStatus, SHOP_CONSENT, shopErrorMessage, shopReturnNotice, webShopEnabled } from "./client-cosmetic-shop-panel.js";
import { shopReturnFrom } from "./client-cosmetic-shop-outcome.js";

const count = cosmeticProduct("title-count") as CosmeticProduct;
const options: DetailOptions = { color: "#2f6fd6", houseName: "House Brassmoor" };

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
    expect(productDetailHtml(count, "confirming", options)).not.toContain("data-shop-resume");
    // A refunded order does not count: it can be bought again.
    expect(productStatus(count, [{ orderId: "c-1", productId: count.id, state: "refunded" }], [], true)).toBe("buyable");
  });

  it("sells the title on its page with its story, the roster and the price", () => {
    const page = productDetailHtml(count, "buyable", options);
    expect(page).toContain("Rise to Count");
    expect(page).toContain("A gilded standard");
    expect(page).toContain("The Lancet guard");
    // The title is shown on the player's own name, as the roster will show it.
    expect(page).toContain(`<span class="account-title">Count</span> House Brassmoor`);
    expect(page).toContain("commands nothing and wins nothing");
    expect(page).toContain("no advantage in play");
    expect(page).toContain("Gilded standard");
    expect(page).toContain("The title Count");
  });

  it("asks for both consents unticked, in their exact words, with the price on the Pay button", () => {
    const page = productDetailHtml(count, "buyable", options);
    expect(page).toContain(`data-shop-buy="title-count"`);
    expect(page).toContain(COSMETIC_CONSENT_DELIVER_NOW);
    expect(page.match(/type="checkbox"/g)).toHaveLength(2);
    expect(page).not.toContain(" checked");
    expect(page).not.toContain("data-ready");
    expect(page).toContain("Pay USD 4.99");
    expect(page).toContain("data-shop-back");
  });

  it("locks the box while checkout starts, and keeps both boxes ticked after a refusal", () => {
    const pending = productDetailHtml(count, "buyable", { ...options, pending: true });
    expect(pending).toContain("Opening secure checkout");
    expect(pending.match(/ disabled/g)).toHaveLength(3);
    expect(pending).not.toContain("Pay USD 4.99");
    const refused = productDetailHtml(count, "buyable", { ...options, consented: true, error: "Nope." });
    expect(refused.match(/ checked/g)).toHaveLength(2);
    expect(refused).toContain(`role="alert">Nope.`);
    expect(refused).toContain("Pay USD 4.99");
  });

  it("tells a buyer who has paid, or owns it, with no way to buy again", () => {
    for (const status of ["delivering", "confirming"] as const) {
      expect(productDetailHtml(count, status, options)).toContain("Payment received");
    }
    const owned = productDetailHtml(count, "owned", options);
    expect(owned).toContain("Owned");
    expect(owned).toContain(`data-shop-equip="title-count"`);
    for (const status of ["owned", "delivering", "confirming", "shut"] as const) {
      expect(productDetailHtml(count, status, options)).not.toContain("data-shop-buy");
    }
    expect(productDetailHtml(count, "shut", options)).toContain("On sale soon");
    expect(productDetailHtml(count, "awaiting_payment", { ...options, checkoutAmountCents: 499 })).toContain("Continue payment · USD 4.99");
  });

  it("reads the return from Stripe Checkout", () => {
    expect(shopReturnNotice("?shop=paid&order=c-1")).toContain("confirmation email");
    expect(shopReturnNotice("?shop=cancelled")).toContain("Nothing was charged");
    expect(shopReturnNotice("?hosted=paid")).toBeUndefined();
    expect(shopReturnFrom("?shop=paid&order=c-1")).toEqual({ kind: "paid", orderId: "c-1" });
    expect(shopReturnFrom("?shop=cancelled&order=c-1")).toEqual({ kind: "cancelled" });
  });

  it("says why an order was refused, in plain words, and that nothing was charged", () => {
    for (const code of ["ALREADY_OWNED", "PAYMENT_UNAVAILABLE", "SALES_CLOSED", "EMAIL_NOT_VERIFIED", "UNAVAILABLE"]) {
      expect(shopErrorMessage(code, "server words")).toContain("Nothing was charged".slice(1));
      expect(shopErrorMessage(code, "server words")).not.toContain("server words");
    }
    expect(shopErrorMessage("EMAIL_NOT_VERIFIED", "")).toContain("Verify your email");
    expect(shopErrorMessage("PURCHASES_PAUSED", "Purchases are paused on this account.")).toBe("Purchases are paused on this account.");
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
