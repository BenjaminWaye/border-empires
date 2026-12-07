import { COSMETIC_CONSENT_DELIVER_NOW, HOSTED_SECTOR_TERMS_VERSION } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { account, HOUR, MINUTE } from "../hosting-test-support.js";
import { cosmeticConfirmationKey } from "./cosmetic-shop-service.js";
import { COSMETIC_CONSENT, PRODUCT, createShopHarness } from "./cosmetic-shop-test-support.js";

describe("cosmetic shop: ordering", () => {
  it("sells nothing while the shop is shut", async () => {
    const h = await createShopHarness({ salesOpen: false });
    const result = await h.shop.createOrder(account("buyer"), PRODUCT, COSMETIC_CONSENT);
    expect(result).toMatchObject({ ok: false, code: "SALES_CLOSED" });
    expect(h.payment.statuses.size).toBe(0);
  });

  it("refuses guests, unverified addresses, unknown products and missing or outdated consent", async () => {
    const h = await createShopHarness();
    expect(await h.shop.createOrder(account("g", { isGuest: true }), PRODUCT, COSMETIC_CONSENT)).toMatchObject({ code: "ACCOUNT_REQUIRED" });
    expect(await h.shop.createOrder(account("u", { emailVerified: false }), PRODUCT, COSMETIC_CONSENT)).toMatchObject({ code: "EMAIL_NOT_VERIFIED" });
    expect(await h.shop.createOrder(account("b"), "no-such-product", COSMETIC_CONSENT)).toMatchObject({ code: "NOT_FOUND" });
    expect(await h.shop.createOrder(account("b"), PRODUCT, { ...COSMETIC_CONSENT, requestedDelivery: false })).toMatchObject({ code: "CONSENT_REQUIRED" });
    // A sector's consent is not a cosmetic's: the second box differs (Terms 7a).
    expect(await h.shop.createOrder(account("b"), PRODUCT, { ...COSMETIC_CONSENT, requestedDelivery: undefined, requestedEarlyStart: true })).toMatchObject({ code: "CONSENT_REQUIRED" });
    expect(await h.shop.createOrder(account("b"), PRODUCT, { ...COSMETIC_CONSENT, wording: "00000000" })).toMatchObject({ code: "TERMS_OUTDATED" });
    expect(h.payment.statuses.size).toBe(0);
  });

  it("stores the consent word for word and returns the same checkout on a second press", async () => {
    const h = await createShopHarness();
    const first = await h.shop.createOrder(account("buyer"), PRODUCT, COSMETIC_CONSENT);
    const second = await h.shop.createOrder(account("buyer"), PRODUCT, COSMETIC_CONSENT);
    expect(first.ok && second.ok && second.order.orderId === first.order.orderId).toBe(true);
    if (!first.ok) return;
    expect(first.order.checkoutUrl).toMatch(/^https:\/\/checkout\.invalid\//);
    const stored = h.orders.get(first.order.orderId);
    expect(stored?.consent.termsVersion).toBe(HOSTED_SECTOR_TERMS_VERSION);
    expect(stored?.consent.text).toContain(COSMETIC_CONSENT_DELIVER_NOW);
    expect(stored?.amountCents).toBe(499);
  });

  it("closes the order when the checkout cannot be started", async () => {
    const h = await createShopHarness();
    h.payment.failCheckout = true;
    expect(await h.shop.createOrder(account("buyer"), PRODUCT, COSMETIC_CONSENT)).toMatchObject({ code: "PAYMENT_UNAVAILABLE" });
    h.payment.failCheckout = false;
    // The failed order holds no slot.
    expect((await h.shop.createOrder(account("buyer"), PRODUCT, COSMETIC_CONSENT)).ok).toBe(true);
  });
});

describe("cosmetic shop: delivery after the confirmation email", () => {
  it("hands the bundle over only once the confirmation has been sent, then refuses a second purchase", async () => {
    const h = await createShopHarness();
    const orderId = await h.paid();
    expect(h.orders.get(orderId)?.state).toBe("paid");
    // The shop pass alone sends nothing: the email has not gone out, so nothing is granted.
    await h.shopReconciler.runOnce();
    expect(h.gateway.grants).toEqual([]);

    await h.pass();
    const email = h.mail.sent.find((message) => message.idempotencyKey === cosmeticConfirmationKey(orderId));
    expect(email?.subject).toContain("Claim the title of Count");
    expect(email?.text).toContain(COSMETIC_CONSENT_DELIVER_NOW);
    expect(email?.attachments?.[0]?.filename).toContain(HOSTED_SECTOR_TERMS_VERSION);
    expect(h.gateway.grants).toEqual([{ accountUid: "buyer", productId: PRODUCT, grantRef: orderId }]);
    expect(h.orders.get(orderId)?.state).toBe("delivered");

    expect(await h.shop.createOrder(account("buyer"), PRODUCT, COSMETIC_CONSENT)).toMatchObject({ ok: false, code: "ALREADY_OWNED" });
    expect(h.shop.listOrders(account("buyer"))).toEqual([expect.objectContaining({ orderId, state: "delivered" })]);
  });

  it("ignores a repeated payment event", async () => {
    const h = await createShopHarness();
    const orderId = await h.paid();
    expect(await h.shop.handlePaymentEvent({ eventId: `evt-paid-${orderId}`, kind: "paid", cosmeticOrderId: orderId })).toEqual({ applied: false });
  });

  it("retries a gateway failure, alerting once", async () => {
    const h = await createShopHarness();
    const orderId = await h.paid();
    h.gateway.failNext = 2;
    await h.pass();
    expect(h.orders.get(orderId)).toMatchObject({ state: "paid", attempts: 1 });
    h.clock.now += MINUTE;
    await h.pass();
    h.clock.now += 2 * MINUTE;
    await h.pass();
    expect(h.orders.get(orderId)?.state).toBe("delivered");
    expect(h.alerts.filter((a) => a.kind === "cosmetic_delivery_failing")).toHaveLength(1);
  });

  it("refunds in full when the bundle is not delivered within 24 hours", async () => {
    const h = await createShopHarness();
    h.mail.failing = true;
    const orderId = await h.paid();
    await h.pass();
    h.clock.now += 23 * HOUR;
    await h.pass();
    expect(h.orders.get(orderId)?.state).toBe("paid");
    h.clock.now += HOUR;
    await h.pass();
    expect(h.orders.get(orderId)?.state).toBe("refunded");
    expect(h.payment.refunded).toEqual([`fake-cosmetic-${orderId}`]);
    expect(h.gateway.grants).toEqual([]);
    expect(h.alerts.some((a) => a.kind === "cosmetic_refunded_undelivered")).toBe(true);
    // Nothing was handed over, so there is nothing to take back.
    expect(h.orders.listToRevoke()).toEqual([]);
  });
});

describe("cosmetic shop: refunds, disputes and missed webhooks", () => {
  it("takes the bundle back after a full refund, but not after a partial one", async () => {
    const h = await createShopHarness();
    const orderId = await h.paid();
    await h.pass();
    await h.shop.handlePaymentEvent({ eventId: "evt-part", kind: "refunded", cosmeticOrderId: orderId, fullRefund: false });
    expect(h.orders.get(orderId)?.state).toBe("delivered");
    expect(h.alerts.some((a) => a.kind === "partial_refund")).toBe(true);

    await h.shop.handlePaymentEvent({ eventId: "evt-full", kind: "refunded", cosmeticOrderId: orderId, fullRefund: true });
    await h.pass();
    expect(h.orders.get(orderId)).toMatchObject({ state: "refunded", revokedAt: h.clock.now });
    expect(h.gateway.revokes).toEqual([{ accountUid: "buyer", productId: PRODUCT, grantRef: orderId }]);
    expect(h.gateway.owned.get("buyer")?.has(`product:${PRODUCT}`)).toBe(false);
    // Refunded, the account may buy it again.
    expect((await h.shop.createOrder(account("buyer"), PRODUCT, COSMETIC_CONSENT)).ok).toBe(true);
  });

  it("pauses purchases during a dispute and takes the bundle back when it is lost", async () => {
    const h = await createShopHarness();
    const orderId = await h.paid();
    await h.pass();
    await h.shop.handlePaymentEvent({ eventId: "evt-dispute", kind: "disputed", cosmeticOrderId: orderId, disputeId: "dp_1" });
    expect(await h.shop.createOrder(account("buyer"), PRODUCT, COSMETIC_CONSENT)).toMatchObject({ code: "PURCHASES_PAUSED" });
    // Hosting a sector is paused too: it is the same account's purchases.
    expect(await h.service.createOrder(account("buyer"), { mapStyle: "continents", mapSize: "standard" }, { termsVersion: "x" })).toMatchObject({ code: "PURCHASES_PAUSED" });

    await h.shop.handlePaymentEvent({ eventId: "evt-dispute-closed", kind: "dispute_closed", cosmeticOrderId: orderId, disputeId: "dp_1", lost: true });
    await h.pass();
    expect(h.orders.get(orderId)?.state).toBe("revoked");
    expect(h.gateway.revokes).toEqual([{ accountUid: "buyer", productId: PRODUCT, grantRef: orderId }]);
    expect(h.gateway.owned.get("buyer")?.has(`product:${PRODUCT}`)).toBe(false);
  });

  it("keeps the bundle when a dispute is won", async () => {
    const h = await createShopHarness();
    const orderId = await h.paid();
    await h.pass();
    await h.shop.handlePaymentEvent({ eventId: "evt-d", kind: "disputed", cosmeticOrderId: orderId, disputeId: "dp_2" });
    await h.shop.handlePaymentEvent({ eventId: "evt-dc", kind: "dispute_closed", cosmeticOrderId: orderId, disputeId: "dp_2", lost: false });
    expect(h.orders.get(orderId)?.state).toBe("delivered");
    expect(h.store.hasOpenDispute("buyer")).toBe(false);
  });

  it("cancels an expired checkout and refunds money that arrives after", async () => {
    const h = await createShopHarness();
    const orderId = await h.order();
    await h.shop.handlePaymentEvent({ eventId: "evt-exp", kind: "expired", cosmeticOrderId: orderId });
    expect(h.orders.get(orderId)?.state).toBe("cancelled");
    await h.shop.handlePaymentEvent({ eventId: "evt-late", kind: "paid", cosmeticOrderId: orderId });
    expect(h.payment.refunded).toEqual([`fake-cosmetic-${orderId}`]);
    expect(h.orders.get(orderId)?.state).toBe("cancelled");
  });

  it("settles an order whose webhook was missed by asking the provider", async () => {
    const h = await createShopHarness();
    const orderId = await h.order();
    h.payment.statuses.set(`fake-cosmetic-${orderId}`, "paid");
    await h.pass();
    expect(h.orders.get(orderId)?.state).toBe("awaiting_payment");
    h.clock.now += 41 * MINUTE;
    await h.pass();
    expect(h.orders.get(orderId)?.state).toBe("paid");
    await h.pass();
    expect(h.orders.get(orderId)?.state).toBe("delivered");
  });

  it("asks about a still-open checkout with backoff, and alerts once when the provider cannot be asked", async () => {
    const h = await createShopHarness();
    const open = await h.order("open-buyer");
    const failing = await h.order("failing-buyer");
    h.payment.statuses.set(`fake-cosmetic-${open}`, "open");
    h.payment.failStatusFor.add(`fake-cosmetic-${failing}`);
    h.clock.now += 41 * MINUTE;
    await h.pass();
    await h.pass();
    expect(h.payment.statusChecks).toBe(2);
    expect(h.orders.get(open)).toMatchObject({ state: "awaiting_payment", attempts: 1 });
    expect(h.alerts.filter((a) => a.kind === "cosmetic_status_failing")).toHaveLength(1);
    // Paid later: delivery is not held back by the earlier backoff.
    await h.shop.handlePaymentEvent({ eventId: "evt-late-paid", kind: "paid", cosmeticOrderId: open });
    expect(h.orders.get(open)).toMatchObject({ state: "paid", attempts: 0 });
    expect(h.orders.get(open)?.nextAttemptAt).toBeUndefined();
  });

  it("tells a second press made while the checkout is still being started to wait, not that the item is owned", async () => {
    const h = await createShopHarness();
    h.payment.holdCheckout = true;
    const first = h.shop.createOrder(account("buyer"), PRODUCT, COSMETIC_CONSENT);
    expect(await h.shop.createOrder(account("buyer"), PRODUCT, COSMETIC_CONSENT)).toMatchObject({ ok: false, code: "PAYMENT_UNAVAILABLE" });
    h.payment.releaseCheckout();
    expect((await first).ok).toBe(true);
  });

  it("alerts on a payment for an order it does not know", async () => {
    const h = await createShopHarness();
    await h.shop.handlePaymentEvent({ eventId: "evt-x", kind: "paid", cosmeticOrderId: "c-unknown" });
    expect(h.alerts.some((a) => a.kind === "cosmetic_payment_unknown")).toBe(true);
  });
});
