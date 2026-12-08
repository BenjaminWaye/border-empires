// Hosting subscriptions on Stripe (docs/hosting-subscriptions-plan.md):
// Checkout in subscription mode for the monthly price, the customer portal,
// and the webhook events that keep the subscriptions table current.
//
// The account uid is put on the session (client_reference_id and metadata)
// and on the subscription itself (subscription_data metadata), so every
// subscription event names its account even if it arrives before the
// completed checkout.
import type { SubscriptionEvent } from "../../subscriptions/subscription-service.js";
import type { SubscriptionProvider, SubscriptionState } from "../providers.js";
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
        // Stripe needs at least 30 minutes; the hosting service refuses another checkout until then (subscription-service.ts).
        expires_at: String(Math.ceil(input.expiresAt / 1000)),
        // An earlier subscriber keeps their customer (and card); a new one is created from the email.
        ...(input.customerId ? { customer: input.customerId } : input.email ? { customer_email: input.email } : {})
      };
      // One key per checkout started: a retry of the same request (lost response) gets the same session back. A
      // second press of Subscribe never gets here, since the service refuses another checkout while one may be open.
      const session = await api.post("/checkout/sessions", params, `subscription-checkout-${input.accountUid}-${input.now}`);
      if (typeof session.url !== "string") throw new Error("Stripe returned a Checkout Session without a url");
      return { checkoutUrl: session.url };
    },

    async createPortalSession(input) {
      const session = await api.post("/billing_portal/sessions", { customer: input.customerId, return_url: `${origin}/?hosted=subscription` });
      if (typeof session.url !== "string") throw new Error("Stripe returned a portal session without a url");
      return { portalUrl: session.url };
    },

    async getSubscription(subscriptionId) {
      const state = subscriptionStateOf(await api.get(`/subscriptions/${encodeURIComponent(subscriptionId)}`));
      if (!state) throw new Error(`Stripe returned subscription ${subscriptionId} without an id, customer or status`);
      return state;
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

/** The subscription object Stripe sends in an event or answers to GET /v1/subscriptions/{id}. */
const subscriptionStateOf = (object: Record<string, unknown>): SubscriptionState | undefined => {
  const subscriptionId = text(object.id);
  const customerId = idOf(object.customer);
  const status = text(object.status);
  if (!subscriptionId || !customerId || !status) return undefined;
  const accountUid = text(((object.metadata ?? {}) as Record<string, unknown>).accountUid);
  const currentPeriodEnd = periodEnd(object);
  const cancelAt = seconds(object.cancel_at);
  return {
    subscriptionId, customerId, status, cancelAtPeriodEnd: object.cancel_at_period_end === true,
    ...(accountUid ? { accountUid } : {}),
    ...(currentPeriodEnd !== undefined ? { currentPeriodEnd } : {}),
    ...(cancelAt !== undefined ? { cancelAt } : {})
  };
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
    const state = subscriptionStateOf(object);
    const eventAt = seconds(createdSeconds);
    if (!state || eventAt === undefined) return "ignored";
    return {
      eventId, kind: "subscription_changed", ...state, eventAt,
      // A deleted subscription has ended, whatever status it last had.
      ...(type === "customer.subscription.deleted" ? { status: "canceled" } : {})
    };
  }
  // Other subscription-mode session events (expired, async payment): the subscription events say what matters.
  return "ignored";
};

export const STRIPE_SUBSCRIPTION_WEBHOOK_EVENTS = ["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"] as const;
