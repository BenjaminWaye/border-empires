// Hosting subscriptions on Stripe (docs/hosting-subscriptions-plan.md):
// Checkout in subscription mode for the monthly price, the customer portal,
// and the webhook events that keep the subscriptions table current.
//
// The account uid is put on the session (client_reference_id and metadata)
// and on the subscription itself (subscription_data metadata), so every
// subscription event names its account even if it arrives before the
// completed checkout.
import type { SubscriptionEvent } from "../../subscriptions/subscription-service.js";
import type { SubscriptionProvider } from "../providers.js";
import type { StripeApi } from "./stripe-api.js";

export type StripeSubscriptionConfig = {
  /** Where the player returns, e.g. https://play.borderempires.com */
  returnOrigin: string;
  /** The monthly price (STRIPE_SUBSCRIPTION_PRICE_ID), made in the Stripe dashboard. */
  priceId: string;
};

/** Shown above the Subscribe button (plan §3.1 default: the service starts at once). */
export const SUBSCRIPTION_CHECKOUT_TEXT =
  "USD 10 a month, renewed each month until you cancel. Hosting starts as soon as you subscribe: you asked us to start it during the 14-day withdrawal period. Cancel any time from My sectors; it stays active until the end of the month paid for. See the Terms of Sale.";

/** Repeats within this window get the same Checkout Session back (a double press of Subscribe). */
const CHECKOUT_IDEMPOTENCY_WINDOW_MS = 10 * 60_000;

export const createStripeSubscriptionProvider = (api: StripeApi, config: StripeSubscriptionConfig): SubscriptionProvider => {
  const origin = config.returnOrigin.replace(/\/+$/, "");
  return {
    async createSubscriptionCheckout(input) {
      const params: Record<string, string> = {
        mode: "subscription",
        client_reference_id: input.accountUid,
        "metadata[accountUid]": input.accountUid,
        "subscription_data[metadata][accountUid]": input.accountUid,
        "line_items[0][price]": config.priceId,
        "line_items[0][quantity]": "1",
        "automatic_tax[enabled]": "true",
        // Tax depends on where the subscriber is, so their billing address is required.
        billing_address_collection: "required",
        "custom_text[submit][message]": SUBSCRIPTION_CHECKOUT_TEXT,
        success_url: `${origin}/?hosted=subscribed`,
        cancel_url: `${origin}/?hosted=subscription-cancelled`,
        // An earlier subscriber keeps their customer (and card); a new one is created from the email.
        ...(input.customerId ? { customer: input.customerId } : input.email ? { customer_email: input.email } : {})
      };
      const bucket = Math.floor(input.now / CHECKOUT_IDEMPOTENCY_WINDOW_MS);
      const session = await api.post("/checkout/sessions", params, `subscription-checkout-${input.accountUid}-${bucket}`);
      if (typeof session.url !== "string") throw new Error("Stripe returned a Checkout Session without a url");
      return { checkoutUrl: session.url };
    },

    async createPortalSession(input) {
      const session = await api.post("/billing_portal/sessions", { customer: input.customerId, return_url: `${origin}/?hosted=subscription` });
      if (typeof session.url !== "string") throw new Error("Stripe returned a portal session without a url");
      return { portalUrl: session.url };
    }
  };
};

const text = (value: unknown): string | undefined => (typeof value === "string" && value !== "" ? value : undefined);
/** Stripe sends an id, or the expanded object. */
const idOf = (value: unknown): string | undefined => text(value) ?? text((value as { id?: unknown } | null | undefined)?.id);
const seconds = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value * 1000 : undefined);

/** Since API version 2025-03-31 the period lives on each item; older versions keep it on the subscription. */
const periodEnd = (subscription: Record<string, unknown>): number | undefined => {
  const top = seconds(subscription.current_period_end);
  if (top !== undefined) return top;
  const items = ((subscription.items as { data?: unknown } | undefined)?.data ?? []) as Array<Record<string, unknown>>;
  const ends = items.map((item) => seconds(item.current_period_end)).filter((end): end is number => end !== undefined);
  return ends.length > 0 ? Math.max(...ends) : undefined;
};

/** True for the events this module reads; stripe-webhook.ts hands them over before anything else. */
export const isStripeSubscriptionEvent = (type: unknown, object: Record<string, unknown>): boolean =>
  String(type).startsWith("customer.subscription.") || (String(type).startsWith("checkout.session.") && object.mode === "subscription");

export const parseStripeSubscriptionEvent = (eventId: string, type: unknown, object: Record<string, unknown>, createdSeconds: unknown): SubscriptionEvent | "ignored" => {
  const metadata = (object.metadata ?? {}) as Record<string, unknown>;
  if (type === "checkout.session.completed") {
    const accountUid = text(object.client_reference_id) ?? text(metadata.accountUid);
    const customerId = idOf(object.customer);
    const subscriptionId = idOf(object.subscription);
    if (!accountUid || !customerId) return "ignored";
    return { eventId, kind: "subscription_checkout_completed", accountUid, customerId, ...(subscriptionId ? { subscriptionId } : {}) };
  }
  if (type === "customer.subscription.created" || type === "customer.subscription.updated" || type === "customer.subscription.deleted") {
    const subscriptionId = text(object.id);
    const customerId = idOf(object.customer);
    const status = text(object.status);
    const eventAt = seconds(createdSeconds);
    if (!subscriptionId || !customerId || !status || eventAt === undefined) return "ignored";
    const accountUid = text(metadata.accountUid);
    const currentPeriodEnd = periodEnd(object);
    const cancelAt = seconds(object.cancel_at);
    return {
      eventId, kind: "subscription_changed", customerId, subscriptionId,
      // A deleted subscription has ended, whatever status it last had.
      status: type === "customer.subscription.deleted" ? "canceled" : status,
      cancelAtPeriodEnd: object.cancel_at_period_end === true, eventAt,
      ...(accountUid ? { accountUid } : {}),
      ...(currentPeriodEnd !== undefined ? { currentPeriodEnd } : {}),
      ...(cancelAt !== undefined ? { cancelAt } : {})
    };
  }
  // Other subscription-mode session events (expired, async payment): the subscription events say what matters.
  return "ignored";
};

export const STRIPE_SUBSCRIPTION_WEBHOOK_EVENTS = ["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"] as const;
