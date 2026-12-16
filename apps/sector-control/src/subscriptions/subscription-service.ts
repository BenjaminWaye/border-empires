// Hosting subscriptions (docs/hosting-subscriptions-plan.md): subscribing,
// managing a subscription, the provider's events that keep it current, and
// the two questions the rest of the hosting service asks: is this account
// subscribed, and is there a free hosting slot.
import type { HostingAccount, HostingResult } from "../hosting-service/hosting-service.js";
import type { HostingConfig } from "../hosting-service/hosting-config.js";
import { consentRecord } from "../hosting-service/hosting-consent.js";
import { PURCHASES_PAUSED_MESSAGE } from "../hosting-service/hosting-disputes.js";
import type { HostingStore } from "../hosting-store/hosting-store.js";
import type { HostingAlert, SubscriptionProvider, SubscriptionState } from "../providers/providers.js";
import { isActiveSubscription, RESUBSCRIBABLE_STATUSES, type SubscriptionRecord, type SubscriptionStore } from "./subscription-store.js";

/**
 * What the payment webhook reports about subscriptions. A completed checkout
 * ties the provider's customer to the account; a change is the subscription's
 * state as of `eventAt` (created, renewed, cancelled, ended).
 */
export type SubscriptionEvent =
  | { eventId: string; kind: "subscription_checkout_completed"; accountUid: string; customerId: string; subscriptionId?: string }
  | {
      eventId: string; kind: "subscription_changed"; accountUid?: string; customerId: string; subscriptionId: string; status: string;
      currentPeriodEnd?: number; cancelAtPeriodEnd: boolean; cancelAt?: number; eventAt: number;
    };

export type SubscriptionView = { active: boolean; renewsAt?: number; cancelsAt?: number };

/** What hosting, joining and entering ask (hosting-service.ts). */
export type SubscriptionGate = {
  isActive(accountUid: string): boolean;
  /** True while live hosted servers (sectors creating or open) are fewer than hostingSlots(active subscriptions). */
  hasFreeSlot(): boolean;
};

export type SubscriptionServiceDeps = {
  store: HostingStore;
  subscriptions: SubscriptionStore;
  /** Absent: nobody can subscribe or manage a subscription (checkout answers PAYMENT_UNAVAILABLE). */
  provider?: SubscriptionProvider;
  config: HostingConfig;
  alert: HostingAlert;
  now: () => number;
  rememberAddress?: (account: HostingAccount) => void;
};

export const SUBSCRIPTION_REQUIRED_MESSAGE = "Subscribe to host or play in hosted sectors.";
export const HOSTING_FULL_MESSAGE = "Every hosting slot is in use. Try again later.";
export const ALREADY_SUBSCRIBED_MESSAGE = "Your subscription is already set up or being set up. Manage it from My sectors.";

/**
 * How long a started checkout can be completed: the provider's checkout expires
 * then (Stripe's shortest is 30 minutes, so a minute is added for the clock),
 * and until then no second checkout is started, which would make a second
 * subscription.
 */
export const SUBSCRIPTION_CHECKOUT_WINDOW_MS = 31 * 60_000;

/** True while the account holds a subscription, or one is being set up, or a checkout may still be completed. */
const subscriptionUnderway = (record: SubscriptionRecord | undefined, now: number): boolean =>
  record !== undefined &&
  (!(RESUBSCRIBABLE_STATUSES as readonly string[]).includes(record.status) ||
    (record.checkoutStartedAt !== undefined && now - record.checkoutStartedAt < SUBSCRIPTION_CHECKOUT_WINDOW_MS));

const fail = <C extends string>(code: C, message: string): { ok: false; code: C; message: string } => ({ ok: false, code, message });

export const subscriptionView = (record: SubscriptionRecord | undefined, now: number): SubscriptionView => {
  if (!record || !isActiveSubscription(record, now)) return { active: false };
  const { currentPeriodEnd, cancelAt } = record;
  if (record.cancelAtPeriodEnd && currentPeriodEnd !== undefined) return { active: true, cancelsAt: currentPeriodEnd };
  if (cancelAt !== undefined) return { active: true, cancelsAt: cancelAt };
  return { active: true, ...(currentPeriodEnd !== undefined ? { renewsAt: currentPeriodEnd } : {}) };
};

/**
 * One live server per two active subscriptions, rounded up (owner, 2026-12-11, with the price cut to USD 5 a
 * month): two subscriptions pay for a server (about EUR 6 a month), and rounding up lets a lone subscriber open
 * the first sector, which closes within 3 days unless 5 players join.
 */
export const SUBSCRIPTIONS_PER_SERVER = 2;
export const hostingSlots = (activeSubscriptions: number): number => Math.ceil(activeSubscriptions / SUBSCRIPTIONS_PER_SERVER);

export const createSubscriptionService = (deps: SubscriptionServiceDeps) => {
  const { store, subscriptions, config } = deps;

  const liveServers = (): number => {
    const counts = store.countSectorsByState();
    return counts.creating + counts.open;
  };
  const hostingFull = (now: number): boolean => liveServers() >= hostingSlots(subscriptions.countActive(now));

  /** The provider's current state of a subscription, or undefined when it cannot be read (the event's own data is used then). */
  const fetchSubscription = async (subscriptionId: string): Promise<SubscriptionState | undefined> => {
    if (!deps.provider) return undefined;
    try {
      return await deps.provider.getSubscription(subscriptionId);
    } catch {
      return undefined;
    }
  };

  const gate: SubscriptionGate = {
    isActive: (accountUid) => subscriptions.isActive(accountUid, deps.now()),
    hasFreeSlot: () => !hostingFull(deps.now())
  };

  return {
    gate,

    /** GET /hosting/subscription. */
    view(account: HostingAccount): { ok: true; enabled: boolean; subscription: SubscriptionView; hostingFull: boolean } {
      const now = deps.now();
      return { ok: true, enabled: config.subscriptionsEnabled, subscription: subscriptionView(subscriptions.get(account.uid), now), hostingFull: hostingFull(now) };
    },

    /** Starts the provider's checkout for the monthly subscription. `consent` is checked as for an order. */
    async checkout(account: HostingAccount, consent: unknown): Promise<HostingResult<{ checkoutUrl: string }>> {
      if (!config.subscriptionsEnabled || !config.salesEnabled) return fail("SALES_CLOSED", "Subscriptions are not on sale right now.");
      if (account.isGuest) return fail("ACCOUNT_REQUIRED", "Sign in with an account to subscribe.");
      if (!account.emailVerified) return fail("EMAIL_NOT_VERIFIED", "Verify your email address to subscribe.");
      if (store.hasOpenDispute(account.uid)) return fail("PURCHASES_PAUSED", PURCHASES_PAUSED_MESSAGE);
      const now = deps.now();
      const agreed = consentRecord(consent, now);
      if (!agreed.ok) return fail(agreed.code, agreed.message);
      const existing = subscriptions.get(account.uid);
      if (subscriptionUnderway(existing, now)) return fail("ALREADY_SUBSCRIBED", ALREADY_SUBSCRIBED_MESSAGE);
      if (!deps.provider) return fail("PAYMENT_UNAVAILABLE", "Subscribing is not available right now. Nothing was charged.");
      subscriptions.recordConsent(account.uid, agreed.record, now);
      // Claimed before the provider is asked, so a second press arriving meanwhile is refused.
      subscriptions.setCheckoutStartedAt(account.uid, now, now);
      try {
        const { checkoutUrl } = await deps.provider.createSubscriptionCheckout({
          accountUid: account.uid, now, expiresAt: now + SUBSCRIPTION_CHECKOUT_WINDOW_MS,
          ...(account.email ? { email: account.email } : {}),
          ...(existing?.customerId ? { customerId: existing.customerId } : {})
        });
        deps.rememberAddress?.(account);
        return { ok: true, checkoutUrl };
      } catch {
        // No checkout exists, so nothing can be completed: the next press may start one.
        subscriptions.setCheckoutStartedAt(account.uid, existing?.checkoutStartedAt, deps.now());
        return fail("PAYMENT_UNAVAILABLE", "Payment could not be started. Nothing was charged; please try again.");
      }
    },

    /** The provider's portal, to cancel or change the card. Needs a subscription that got as far as a customer. */
    async portal(account: HostingAccount): Promise<HostingResult<{ portalUrl: string }>> {
      const customerId = subscriptions.get(account.uid)?.customerId;
      if (!customerId) return fail("NO_SUBSCRIPTION", "You have no subscription to manage.");
      if (!deps.provider) return fail("PAYMENT_UNAVAILABLE", "Managing subscriptions is not available right now.");
      try {
        const { portalUrl } = await deps.provider.createPortalSession({ customerId });
        return { ok: true, portalUrl };
      } catch {
        return fail("PAYMENT_UNAVAILABLE", "The subscription page could not be opened. Please try again.");
      }
    },

    /**
     * Applies a verified event. A repeat changes nothing. A change is not
     * taken from the event: events arrive out of order, and created and
     * updated often carry the same second, so the subscription's current
     * state is fetched from the provider and stored. If that fails, the
     * event's own state is stored only when strictly newer than the last
     * (subscription-store.ts).
     */
    async handleEvent(event: SubscriptionEvent): Promise<{ applied: boolean }> {
      if (store.hasPaymentEvent(event.eventId)) return { applied: false };
      let applied = false;
      if (event.kind === "subscription_checkout_completed") {
        subscriptions.linkCustomer(event.accountUid, event.customerId, event.subscriptionId, deps.now());
        applied = true;
      } else {
        // Taken before the fetch, so a fetch started earlier never overwrites one started later.
        const fetchedAt = deps.now();
        const current = await fetchSubscription(event.subscriptionId);
        const state: SubscriptionState = current ?? event;
        // Our checkout puts the account on the subscription; the customer is the fallback.
        const accountUid = event.accountUid ?? state.accountUid ?? subscriptions.findByCustomer(state.customerId)?.accountUid;
        if (accountUid) {
          applied = subscriptions.applyChange({
            accountUid, customerId: state.customerId, subscriptionId: state.subscriptionId, status: state.status, cancelAtPeriodEnd: state.cancelAtPeriodEnd,
            ...(current ? { eventAt: Math.max(fetchedAt, event.eventAt), fetched: true } : { eventAt: event.eventAt }),
            ...(state.currentPeriodEnd !== undefined ? { currentPeriodEnd: state.currentPeriodEnd } : {}),
            ...(state.cancelAt !== undefined ? { cancelAt: state.cancelAt } : {})
          }, deps.now());
        } else {
          deps.alert("subscription_event_unmatched", { subscriptionId: event.subscriptionId, status: state.status });
        }
      }
      const now = deps.now();
      store.recordPaymentEvent(event.eventId, now);
      return { applied };
    }
  };
};

export type SubscriptionService = ReturnType<typeof createSubscriptionService>;
