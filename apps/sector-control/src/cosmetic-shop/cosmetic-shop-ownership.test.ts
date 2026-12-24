import { describe, expect, it } from "vitest";

import { account } from "../hosting-test-support.js";
import { cosmeticConfirmationKey } from "./cosmetic-shop-service.js";
import { COSMETIC_CONSENT, createShopHarness } from "./cosmetic-shop-test-support.js";

const SET = "set-void-legion";

// Owner decision 2026-12-23: the shop asks the gateway what the account owns before taking payment.
describe("cosmetic shop: what the account already owns", () => {
  it("refuses a single look found in a waystation before any checkout, and charges nothing", async () => {
    const h = await createShopHarness();
    h.gateway.give("buyer", "crest-nova");
    const result = await h.shop.createOrder(account("buyer"), "crest-nova", COSMETIC_CONSENT);
    expect(result).toMatchObject({ ok: false, code: "ALREADY_OWNED" });
    expect(h.payment.checkouts).toEqual([]);
    expect(h.orders.listForAccount("buyer")).toEqual([]);
    // Another account that did not find it can still buy it.
    expect(await h.shop.createOrder(account("other"), "crest-nova", COSMETIC_CONSENT)).toMatchObject({ ok: true });
  });

  it.each([
    { owned: [], amount: 799 },
    { owned: ["ancillaries-void-plate"], amount: 700 },
    { owned: ["flag-void-legion"], amount: 499 },
    { owned: ["buildings-void-legion"], amount: 399 },
    { owned: ["flag-void-legion", "ancillaries-void-plate"], amount: 400 },
    { owned: ["flag-void-legion", "buildings-void-legion"], amount: 99 },
    { owned: ["ancillaries-void-plate", "buildings-void-legion"], amount: 300 }
  ])("charges the set's missing pieces only: owning $owned costs $amount cents", async ({ owned, amount }) => {
    const h = await createShopHarness();
    h.gateway.give("buyer", ...owned);
    const result = await h.shop.createOrder(account("buyer"), SET, COSMETIC_CONSENT);
    if (!result.ok) throw new Error(result.code);
    expect(result.order.amountCents).toBe(amount);
    expect(h.orders.get(result.order.orderId)?.amountCents).toBe(amount);
    expect(h.payment.checkouts).toEqual([{ orderId: result.order.orderId, productId: SET, amountCents: amount }]);
  });

  it("refuses the set when every piece is already owned", async () => {
    const h = await createShopHarness();
    h.gateway.give("buyer", "flag-void-legion", "ancillaries-void-plate", "buildings-void-legion");
    expect(await h.shop.createOrder(account("buyer"), SET, COSMETIC_CONSENT)).toMatchObject({ ok: false, code: "ALREADY_OWNED" });
    expect(h.payment.checkouts).toEqual([]);
  });

  it("still grants every piece of a partly owned set, and confirms the amount actually paid", async () => {
    const h = await createShopHarness();
    h.gateway.give("buyer", "flag-void-legion");
    const result = await h.shop.createOrder(account("buyer"), SET, COSMETIC_CONSENT);
    if (!result.ok) throw new Error(result.code);
    await h.shop.handlePaymentEvent({ eventId: "evt-set", kind: "paid", cosmeticOrderId: result.order.orderId });
    await h.pass();
    expect(h.gateway.grants).toEqual([{ accountUid: "buyer", productId: SET, grantRef: result.order.orderId }]);
    const mail = h.mail.sent.find((message) => message.idempotencyKey === cosmeticConfirmationKey(result.order.orderId));
    expect(mail?.text).toContain("USD 4.99");
    expect(mail?.text).not.toContain("USD 7.99");
  });

  it("keeps the Void plate on sale alone at its own price, even to an owner of other set pieces", async () => {
    const h = await createShopHarness();
    h.gateway.give("buyer", "flag-void-legion");
    const result = await h.shop.createOrder(account("buyer"), "ancillaries-void-plate", COSMETIC_CONSENT);
    if (!result.ok) throw new Error(result.code);
    expect(result.order.amountCents).toBe(99);
  });

  it("creates no order and no checkout when the gateway cannot say what the account owns", async () => {
    const h = await createShopHarness();
    h.gateway.failOwnership = true;
    const result = await h.shop.createOrder(account("buyer"), SET, COSMETIC_CONSENT);
    expect(result).toMatchObject({ ok: false, code: "PAYMENT_UNAVAILABLE" });
    if (!result.ok) expect(result.message).toMatch(/Nothing was charged.*try again/);
    expect(h.payment.checkouts).toEqual([]);
    expect(h.orders.listForAccount("buyer")).toEqual([]);
    expect(h.alerts.map((entry) => entry.kind)).toContain("cosmetic_ownership_unknown");
    // Once the gateway answers again, the order goes through.
    h.gateway.failOwnership = false;
    expect(await h.shop.createOrder(account("buyer"), SET, COSMETIC_CONSENT)).toMatchObject({ ok: true });
  });

  it("creates no order and no checkout when the gateway does not answer in time", async () => {
    const h = await createShopHarness({ ownershipTimeoutMs: 20 });
    h.gateway.hangOwnership = true;
    expect(await h.shop.createOrder(account("buyer"), "crest-nova", COSMETIC_CONSENT)).toMatchObject({ ok: false, code: "PAYMENT_UNAVAILABLE" });
    expect(h.payment.checkouts).toEqual([]);
    expect(h.orders.listForAccount("buyer")).toEqual([]);
  });
});
