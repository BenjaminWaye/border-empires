import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { assertNotLiveKey, createStripeApi } from "./stripe-api.js";
import { createStripeSubscriptionProvider } from "./stripe-subscriptions.js";
import { fakeStripeFetch } from "./stripe-test-support.js";
import { createStripeWebhookParser, STRIPE_WEBHOOK_EVENTS } from "./stripe-webhook.js";

const SECRET = "whsec_test_secret";
const NOW = 1_800_000_000_000;
const nowSeconds = NOW / 1000;

const sign = (body: string): string => `t=${nowSeconds},v1=${createHmac("sha256", SECRET).update(`${nowSeconds}.${body}`).digest("hex")}`;
const event = (type: string, object: Record<string, unknown>): string => JSON.stringify({ id: `evt_${type}`, type, livemode: false, created: nowSeconds - 5, data: { object } });

const makeParser = () => {
  const stripe = fakeStripeFetch(() => ({ body: {} }));
  const parse = createStripeWebhookParser({ api: createStripeApi({ secretKey: "sk_test_x", fetchImpl: stripe.fetchImpl }), webhookSecret: SECRET, now: () => NOW });
  return { stripe, parse: (body: string) => parse(body, { "stripe-signature": sign(body) }) };
};

describe("Stripe subscription checkout and portal", () => {
  it("opens Checkout in subscription mode for the price, naming the account on the session and the subscription", async () => {
    const stripe = fakeStripeFetch(() => ({ body: { id: "cs_1", url: "https://checkout.stripe.test/cs_1" } }));
    const provider = createStripeSubscriptionProvider(createStripeApi({ secretKey: "sk_test_x", fetchImpl: stripe.fetchImpl }), { returnOrigin: "https://play.example.test/", priceId: "price_month" });
    expect(await provider.createSubscriptionCheckout({ accountUid: "uid-1", email: "a@example.test", now: NOW, expiresAt: NOW + 31 * 60_000 })).toEqual({ checkoutUrl: "https://checkout.stripe.test/cs_1" });
    const [call] = stripe.calls;
    expect(call?.path).toBe("/checkout/sessions");
    expect(call?.params).toMatchObject({
      mode: "subscription", client_reference_id: "uid-1", "metadata[accountUid]": "uid-1", "subscription_data[metadata][accountUid]": "uid-1",
      "line_items[0][price]": "price_month", "line_items[0][quantity]": "1", customer_email: "a@example.test",
      success_url: "https://play.example.test/?hosted=subscribed",
      // The session cannot be completed once the service's checkout window is over.
      expires_at: String((NOW + 31 * 60_000) / 1000)
    });
    // A lost response, sent again, gets the same session back.
    expect(call?.headers["idempotency-key"]).toBe(`subscription-checkout-uid-1-${NOW}`);

    await provider.createSubscriptionCheckout({ accountUid: "uid-1", email: "a@example.test", customerId: "cus_1", now: NOW, expiresAt: NOW + 31 * 60_000 });
    expect(stripe.calls[1]?.params.customer).toBe("cus_1");
    expect(stripe.calls[1]?.params.customer_email).toBeUndefined();
  });

  it("opens the billing portal for the customer", async () => {
    const stripe = fakeStripeFetch(() => ({ body: { url: "https://billing.stripe.test/p" } }));
    const provider = createStripeSubscriptionProvider(createStripeApi({ secretKey: "sk_test_x", fetchImpl: stripe.fetchImpl }), { returnOrigin: "https://play.example.test", priceId: "price_month" });
    expect(await provider.createPortalSession({ customerId: "cus_1" })).toEqual({ portalUrl: "https://billing.stripe.test/p" });
    expect(stripe.calls[0]).toMatchObject({ path: "/billing_portal/sessions", params: { customer: "cus_1", return_url: "https://play.example.test/?hosted=subscription" } });
  });

  it("reads a subscription's current state from Stripe", async () => {
    const stripe = fakeStripeFetch((call) =>
      call.path === "/subscriptions/sub_1"
        ? { body: { id: "sub_1", customer: { id: "cus_1" }, status: "past_due", cancel_at_period_end: false, metadata: { accountUid: "uid-1" }, items: { data: [{ current_period_end: nowSeconds + 60 }] } } }
        : { status: 404, body: { error: { message: "No such subscription" } } }
    );
    const provider = createStripeSubscriptionProvider(createStripeApi({ secretKey: "sk_test_x", fetchImpl: stripe.fetchImpl }), { returnOrigin: "https://play.example.test", priceId: "price_month" });
    expect(await provider.getSubscription("sub_1")).toEqual({
      subscriptionId: "sub_1", customerId: "cus_1", status: "past_due", cancelAtPeriodEnd: false, accountUid: "uid-1", currentPeriodEnd: NOW + 60_000
    });
    expect(stripe.calls[0]).toMatchObject({ method: "GET", path: "/subscriptions/sub_1" });
    await expect(provider.getSubscription("sub_gone")).rejects.toThrow(/404/);
  });

  it("still refuses live keys", () => {
    expect(() => assertNotLiveKey("sk_live_x")).toThrow(/test mode only/);
  });
});

describe("Stripe subscription webhook events", () => {
  it("links the customer to the account on a completed subscription checkout, never treating it as a sector payment", async () => {
    const { parse } = makeParser();
    expect(await parse(event("checkout.session.completed", { id: "cs_1", mode: "subscription", client_reference_id: "uid-1", customer: "cus_1", subscription: "sub_1", payment_status: "paid" })))
      .toEqual({ eventId: "evt_checkout.session.completed", kind: "subscription_checkout_completed", accountUid: "uid-1", customerId: "cus_1", subscriptionId: "sub_1" });
    expect(await parse(event("checkout.session.expired", { id: "cs_1", mode: "subscription", client_reference_id: "uid-1" }))).toBe("ignored");
  });

  it("reads created, updated and deleted subscriptions, with the period from the items as in API 2025-03-31 and later", async () => {
    const { parse } = makeParser();
    const subscription = {
      id: "sub_1", customer: "cus_1", status: "active", cancel_at_period_end: true, metadata: { accountUid: "uid-1" },
      items: { data: [{ current_period_end: nowSeconds + 100 }] }
    };
    expect(await parse(event("customer.subscription.created", subscription))).toEqual({
      eventId: "evt_customer.subscription.created", kind: "subscription_changed", accountUid: "uid-1", customerId: "cus_1", subscriptionId: "sub_1",
      status: "active", cancelAtPeriodEnd: true, currentPeriodEnd: NOW + 100_000, eventAt: NOW - 5000
    });
    expect(await parse(event("customer.subscription.updated", { ...subscription, items: undefined, current_period_end: nowSeconds + 50, cancel_at: nowSeconds + 40 })))
      .toMatchObject({ currentPeriodEnd: NOW + 50_000, cancelAt: NOW + 40_000 });
    // Deleted means ended, whatever status the object last carried.
    expect(await parse(event("customer.subscription.deleted", { ...subscription, status: "active" }))).toMatchObject({ kind: "subscription_changed", status: "canceled" });
    expect(await parse(event("customer.subscription.updated", { id: "sub_1" }))).toBe("ignored");
  });

  it("subscribes the webhook endpoint to the subscription events", () => {
    expect(STRIPE_WEBHOOK_EVENTS).toEqual(expect.arrayContaining(["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "checkout.session.completed"]));
  });
});
