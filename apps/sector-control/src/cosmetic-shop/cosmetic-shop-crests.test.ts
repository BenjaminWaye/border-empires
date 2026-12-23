import { PAID_CREST_PRODUCTS } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { account } from "../hosting-test-support.js";
import { cosmeticConfirmationKey } from "./cosmetic-shop-service.js";
import { COSMETIC_CONSENT, createShopHarness } from "./cosmetic-shop-test-support.js";

// Paid House crests, USD 0.99 each (owner request 2026-12-15): each is its own
// product, bought, confirmed and handed over like the title of Count.
describe("cosmetic shop: paid crests", () => {
  it("sells a crest for 99 cents and hands over that crest once the confirmation is sent", async () => {
    const h = await createShopHarness();
    const crest = PAID_CREST_PRODUCTS[0].id;
    const result = await h.shop.createOrder(account("buyer"), crest, COSMETIC_CONSENT);
    if (!result.ok) throw new Error(result.code);
    expect(h.orders.get(result.order.orderId)?.amountCents).toBe(99);
    await h.shop.handlePaymentEvent({ eventId: "evt-crest", kind: "paid", cosmeticOrderId: result.order.orderId });
    await h.pass();
    expect(h.mail.sent.find((message) => message.idempotencyKey === cosmeticConfirmationKey(result.order.orderId))?.subject).toContain("crest");
    expect(h.gateway.grants).toEqual([{ accountUid: "buyer", productId: crest, grantRef: result.order.orderId }]);
    // Bought once: a second press is refused, while another crest can still be bought.
    expect(await h.shop.createOrder(account("buyer"), crest, COSMETIC_CONSENT)).toMatchObject({ ok: false, code: "ALREADY_OWNED" });
    expect((await h.shop.createOrder(account("buyer"), PAID_CREST_PRODUCTS[1].id, COSMETIC_CONSENT)).ok).toBe(true);
  });

  it("does not sell a free crest", async () => {
    const h = await createShopHarness();
    expect(await h.shop.createOrder(account("buyer"), "crest-cog", COSMETIC_CONSENT)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });
});
