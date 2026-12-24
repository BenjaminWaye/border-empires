// Stripe Checkout for a cosmetic product (docs/hosted-sectors-plan.md, step 8e).
//
// One Checkout Session per order. The order id is the idempotency key and
// sits on the session and its payment as `cosmeticOrderId`, which is how the
// webhook (stripe-webhook.ts) tells a cosmetic payment from a sector's.
import type { CosmeticPaymentProvider } from "../../cosmetic-shop/cosmetic-shop-providers.js";
import type { CheckoutStatus } from "../providers.js";
import { StripeApiError, type StripeApi } from "./stripe-api.js";

/** Stripe's shortest allowed lifetime is 30 minutes; counted from the order's creation so a repeat sends identical parameters. */
export const COSMETIC_CHECKOUT_LIFETIME_SECONDS = 35 * 60;

/** Shown above the Pay button; the buyer ticked the same request in the game. */
export const COSMETIC_CHECKOUT_CONSENT_TEXT =
  "One single payment, tax included. You asked for this item to be added to your account at once, and you lose your right to withdraw once it is. See the Terms of Sale, section 7a.";

export const createStripeCosmeticCheckout = (api: StripeApi, config: { returnOrigin: string; taxCode: string }): CosmeticPaymentProvider => {
  const origin = config.returnOrigin.replace(/\/+$/, "");
  return {
    async createCheckout(input) {
      const params: Record<string, string> = {
        mode: "payment",
        client_reference_id: input.orderId,
        "metadata[cosmeticOrderId]": input.orderId,
        "metadata[accountUid]": input.accountUid,
        "metadata[productId]": input.product.id,
        "payment_intent_data[metadata][cosmeticOrderId]": input.orderId,
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(input.amountCents),
        // The price includes any tax, as for sectors (plan Q13; cosmetics are taxed the same way).
        "line_items[0][price_data][tax_behavior]": "inclusive",
        // Less than the full price only for a set the buyer partly owns: it completes the set.
        "line_items[0][price_data][product_data][name]": input.amountCents < input.product.priceUsdCents ? `${input.product.name} (completing the set)` : input.product.name,
        "line_items[0][price_data][product_data][tax_code]": config.taxCode,
        "automatic_tax[enabled]": "true",
        billing_address_collection: "required",
        "custom_text[submit][message]": COSMETIC_CHECKOUT_CONSENT_TEXT,
        success_url: `${origin}/?shop=paid&order=${encodeURIComponent(input.orderId)}`,
        cancel_url: `${origin}/?shop=cancelled&order=${encodeURIComponent(input.orderId)}`,
        expires_at: String(Math.floor(input.createdAt / 1000) + COSMETIC_CHECKOUT_LIFETIME_SECONDS)
      };
      const session = await api.post("/checkout/sessions", params, `cosmetic-checkout-${input.orderId}`);
      if (typeof session.id !== "string" || typeof session.url !== "string") throw new Error("Stripe returned a Checkout Session without an id or url");
      return { paymentRef: session.id, checkoutUrl: session.url };
    },

    async getCheckoutStatus(paymentRef): Promise<CheckoutStatus> {
      const session = await api.get(`/checkout/sessions/${encodeURIComponent(paymentRef)}`);
      if (session.status === "complete" && session.payment_status === "paid") return "paid";
      if (session.status === "expired") return "expired";
      return "open";
    },

    async refund(paymentRef) {
      const session = await api.get(`/checkout/sessions/${encodeURIComponent(paymentRef)}`);
      const paymentIntent = typeof session.payment_intent === "string" ? session.payment_intent : undefined;
      if (!paymentIntent) throw new Error(`Checkout Session ${paymentRef} has no payment to refund`);
      try {
        await api.post("/refunds", { payment_intent: paymentIntent, "metadata[cosmeticOrderId]": String(session.client_reference_id ?? "") }, `cosmetic-refund-${paymentRef}`);
      } catch (error) {
        // Refunded already, by hand or by an earlier attempt: the goal is met.
        if (error instanceof StripeApiError && error.code === "charge_already_refunded") return;
        throw error;
      }
    }
  };
};
