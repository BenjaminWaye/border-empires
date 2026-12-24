import { describe, expect, it } from "vitest";

import { account } from "../hosting-test-support.js";
import { COSMETIC_CONSENT, createShopHarness } from "./cosmetic-shop-test-support.js";

const SET = "set-void-legion";
const PLATE = "ancillaries-void-plate";

const buy = async (h: Awaited<ReturnType<typeof createShopHarness>>, productId: string) => {
  const result = await h.shop.createOrder(account("buyer"), productId, COSMETIC_CONSENT);
  return result;
};

// Review of PR #3378: an open checkout was handed back before ownership was
// asked again, and pieces in other orders not yet granted were charged twice.
describe("cosmetic shop: open checkouts and overlapping orders", () => {
  it("does not hand back an open checkout for a look found since; a late payment for it is refunded", async () => {
    const h = await createShopHarness();
    const first = await buy(h, "flag-aether-circuit");
    if (!first.ok) throw new Error(first.code);
    h.gateway.give("buyer", "flag-aether-circuit");
    expect(await buy(h, "flag-aether-circuit")).toMatchObject({ ok: false, code: "ALREADY_OWNED" });
    expect(h.orders.get(first.order.orderId)?.state).toBe("cancelled");
    // The old Stripe tab is paid anyway: the money goes back.
    await h.shop.handlePaymentEvent({ eventId: "evt-late", kind: "paid", cosmeticOrderId: first.order.orderId, paymentRef: `fake-cosmetic-${first.order.orderId}` });
    expect(h.payment.refunded).toContain(`fake-cosmetic-${first.order.orderId}`);
  });

  it("prices an open set checkout again when a piece was found since", async () => {
    const h = await createShopHarness();
    const first = await buy(h, SET);
    if (!first.ok) throw new Error(first.code);
    expect(first.order.amountCents).toBe(799);
    h.gateway.give("buyer", "flag-void-legion");
    const second = await buy(h, SET);
    if (!second.ok) throw new Error(second.code);
    expect(second.order.orderId).not.toBe(first.order.orderId);
    expect(second.order.amountCents).toBe(499);
    expect(h.orders.get(first.order.orderId)?.state).toBe("cancelled");
  });

  it("still hands back the same checkout while nothing changed", async () => {
    const h = await createShopHarness();
    const first = await buy(h, SET);
    const second = await buy(h, SET);
    if (!first.ok || !second.ok) throw new Error("order refused");
    expect(second.order.orderId).toBe(first.order.orderId);
    expect(h.payment.checkouts).toHaveLength(1);
  });

  it("counts a paid but not yet granted Void plate, so the set does not charge for it twice", async () => {
    const h = await createShopHarness();
    const plate = await buy(h, PLATE);
    if (!plate.ok) throw new Error(plate.code);
    await h.shop.handlePaymentEvent({ eventId: "evt-plate", kind: "paid", cosmeticOrderId: plate.order.orderId });
    expect(h.orders.get(plate.order.orderId)?.state).toBe("paid");
    const set = await buy(h, SET);
    if (!set.ok) throw new Error(set.code);
    expect(set.order.amountCents).toBe(700);
  });

  it("asks to finish an open checkout that shares a piece before starting another", async () => {
    const h = await createShopHarness();
    expect(await buy(h, PLATE)).toMatchObject({ ok: true });
    const set = await buy(h, SET);
    expect(set).toMatchObject({ ok: false, code: "PAYMENT_UNAVAILABLE" });
    if (set.ok) throw new Error("unexpected order");
    expect(set.message).toContain("Void plate ancillaries");
    expect(h.payment.checkouts).toHaveLength(1);
    // Products that share nothing are unaffected.
    expect(await buy(h, "crest-nova")).toMatchObject({ ok: true });
  });
});
