import { VOID_LEGION_SET_PRICE_USD_CENTS } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { account } from "../hosting-test-support.js";
import { cosmeticConfirmationKey } from "./cosmetic-shop-service.js";
import { COSMETIC_CONSENT, createShopHarness } from "./cosmetic-shop-test-support.js";

// The Void Legion set (owner decision 2026-12-23): sold as a whole for USD 7.99, never piece by piece.
describe("cosmetic shop: set skins", () => {
  it("sells the Void Legion set for 799 cents and hands the whole set over once the confirmation is sent", async () => {
    const h = await createShopHarness();
    const result = await h.shop.createOrder(account("buyer"), "set-void-legion", COSMETIC_CONSENT);
    if (!result.ok) throw new Error(result.code);
    expect(VOID_LEGION_SET_PRICE_USD_CENTS).toBe(799);
    expect(h.orders.get(result.order.orderId)?.amountCents).toBe(799);
    await h.shop.handlePaymentEvent({ eventId: "evt-set", kind: "paid", cosmeticOrderId: result.order.orderId });
    await h.pass();
    const mail = h.mail.sent.find((message) => message.idempotencyKey === cosmeticConfirmationKey(result.order.orderId));
    expect(mail?.subject).toContain("Void Legion set");
    expect(h.gateway.grants).toEqual([{ accountUid: "buyer", productId: "set-void-legion", grantRef: result.order.orderId }]);
    expect(await h.shop.createOrder(account("buyer"), "set-void-legion", COSMETIC_CONSENT)).toMatchObject({ ok: false, code: "ALREADY_OWNED" });
  });

  it("does not sell a set piece on its own", async () => {
    const h = await createShopHarness();
    for (const piece of ["flag-void-legion", "buildings-void-legion"]) {
      expect(await h.shop.createOrder(account("buyer"), piece, COSMETIC_CONSENT)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    }
  });
});
