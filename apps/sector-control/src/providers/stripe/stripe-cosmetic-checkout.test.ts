import { createHmac } from "node:crypto";

import { cosmeticProduct } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { createStripeApi } from "./stripe-api.js";
import { COSMETIC_CHECKOUT_CONSENT_TEXT, createStripeCosmeticCheckout } from "./stripe-cosmetic-checkout.js";
import { fakeStripeFetch } from "./stripe-test-support.js";
import { createStripeWebhookParser } from "./stripe-webhook.js";

const NOW = 1_800_000_000_000;
const SECRET = "whsec_test_secret";
const product = cosmeticProduct("title-count");

describe("Stripe Checkout for a cosmetic", () => {
  it("creates one session per order, tagged with the order id, at the product's price", async () => {
    const stripe = fakeStripeFetch(() => ({ body: { id: "cs_1", url: "https://checkout.stripe.com/c/pay/cs_1" } }));
    const checkout = createStripeCosmeticCheckout(createStripeApi({ secretKey: "sk_test_x", fetchImpl: stripe.fetchImpl }), { returnOrigin: "https://play.example.test/", taxCode: "txcd_10000000" });
    if (!product) throw new Error("product missing");
    const result = await checkout.createCheckout({ orderId: "c-1", accountUid: "uid-1", product, amountCents: 499, createdAt: NOW });
    expect(result).toEqual({ paymentRef: "cs_1", checkoutUrl: "https://checkout.stripe.com/c/pay/cs_1" });
    const call = stripe.calls[0];
    expect(call?.headers["Idempotency-Key"] ?? call?.headers["idempotency-key"]).toBe("cosmetic-checkout-c-1");
    expect(call?.params).toMatchObject({
      "metadata[cosmeticOrderId]": "c-1",
      "payment_intent_data[metadata][cosmeticOrderId]": "c-1",
      "line_items[0][price_data][unit_amount]": "499",
      "line_items[0][price_data][tax_behavior]": "inclusive",
      "line_items[0][price_data][product_data][name]": "Claim the title of Count",
      "custom_text[submit][message]": COSMETIC_CHECKOUT_CONSENT_TEXT,
      success_url: "https://play.example.test/?shop=paid&order=c-1"
    });
    // No sector id: a cosmetic payment must never be read as a sector's.
    expect(Object.keys(call?.params ?? {}).some((key) => key.includes("sectorId"))).toBe(false);
  });

  it("charges the order's own amount, not the catalogue price, and names a partly owned set as completing it", async () => {
    const stripe = fakeStripeFetch(() => ({ body: { id: "cs_2", url: "https://checkout.stripe.com/c/pay/cs_2" } }));
    const checkout = createStripeCosmeticCheckout(createStripeApi({ secretKey: "sk_test_x", fetchImpl: stripe.fetchImpl }), { returnOrigin: "https://play.example.test/", taxCode: "txcd_10000000" });
    const set = cosmeticProduct("set-void-legion");
    if (!set) throw new Error("set missing");
    await checkout.createCheckout({ orderId: "c-2", accountUid: "uid-1", product: set, amountCents: 499, createdAt: NOW });
    expect(stripe.calls[0]?.params).toMatchObject({
      "line_items[0][price_data][unit_amount]": "499",
      "line_items[0][price_data][product_data][name]": "Void Legion set (completing the set)"
    });
  });
});

describe("Stripe webhook: cosmetic orders", () => {
  const sign = (body: string): string => {
    const t = NOW / 1000;
    return `t=${t},v1=${createHmac("sha256", SECRET).update(`${t}.${body}`).digest("hex")}`;
  };
  const parser = () => {
    const stripe = fakeStripeFetch((call) => ({ body: call.path === "/payment_intents/pi_c" ? { id: "pi_c", metadata: { cosmeticOrderId: "c-1" } } : { id: "pi_x", metadata: {} } }));
    const parse = createStripeWebhookParser({ api: createStripeApi({ secretKey: "sk_test_x", fetchImpl: stripe.fetchImpl }), webhookSecret: SECRET, now: () => NOW });
    return (type: string, object: Record<string, unknown>) => {
      const body = JSON.stringify({ id: `evt_${type}`, type, livemode: false, data: { object } });
      return parse(body, { "stripe-signature": sign(body) });
    };
  };

  it("reads a paid, unpaid or expired session as the order's", async () => {
    const parse = parser();
    const session = { id: "cs_1", client_reference_id: "c-1", metadata: { cosmeticOrderId: "c-1" } };
    expect(await parse("checkout.session.completed", { ...session, payment_status: "paid" })).toEqual({ eventId: "evt_checkout.session.completed", kind: "paid", cosmeticOrderId: "c-1", paymentRef: "cs_1" });
    expect(await parse("checkout.session.completed", { ...session, payment_status: "unpaid" })).toBe("ignored");
    expect(await parse("checkout.session.expired", session)).toMatchObject({ kind: "expired", cosmeticOrderId: "c-1" });
  });

  it("reads refunds and disputes on the payment as the order's, with a lost dispute marked", async () => {
    const parse = parser();
    expect(await parse("charge.refunded", { payment_intent: "pi_c", refunded: true })).toMatchObject({ kind: "refunded", cosmeticOrderId: "c-1", fullRefund: true });
    expect(await parse("charge.refunded", { payment_intent: "pi_c", amount: 499, amount_refunded: 100 })).toMatchObject({ kind: "refunded", fullRefund: false });
    expect(await parse("charge.dispute.created", { id: "dp_1", payment_intent: "pi_c" })).toMatchObject({ kind: "disputed", cosmeticOrderId: "c-1", disputeId: "dp_1" });
    expect(await parse("charge.dispute.closed", { id: "dp_1", payment_intent: "pi_c", status: "lost" })).toMatchObject({ kind: "dispute_closed", lost: true });
    expect(await parse("charge.dispute.closed", { id: "dp_1", payment_intent: "pi_c", status: "won" })).toMatchObject({ kind: "dispute_closed", lost: false });
  });
});
