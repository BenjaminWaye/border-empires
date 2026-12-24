// The two outside systems the hosting service depends on, as interfaces, so
// the order logic can be built and tested without money or servers. The real
// implementations (Stripe, Hetzner) arrive in later PRs; see
// docs/hosted-sectors-plan.md, section 15.
import type { HostedSectorOptions } from "@border-empires/shared";

export type CheckoutStatus = "open" | "paid" | "expired";
/** A share of a split-funded sector: the card is only held until the bar fills. */
/** "released": the hold was cancelled. "expired": the checkout closed unpaid. */
export type ContributionStatus = "open" | "held" | "captured" | "released" | "expired";

export interface PaymentProvider {
  /** Must be safe to repeat for the same sector id (one checkout per sector). */
  createCheckout(input: { sectorId: string; accountUid: string; amountCents: number; currency: string; options: HostedSectorOptions; createdAt: number }): Promise<{ paymentRef: string; checkoutUrl: string }>;
  /** Asked when a webhook may have been missed. */
  getCheckoutStatus(paymentRef: string): Promise<CheckoutStatus>;
  /**
   * Refunds the payment: all of it, or `amountCents` of it (a withdrawal keeps
   * a part for the days used). Must be safe to repeat with the same
   * `idempotencyKey`, which a partial refund must give.
   */
  refund(paymentRef: string, partial?: { amountCents: number; idempotencyKey: string }): Promise<void>;

  /**
   * Split funding (plan section 12). A checkout that only places a hold on
   * the card. Safe to repeat for the same contribution id.
   */
  createContributionCheckout(input: {
    contributionId: string; sectorId: string; accountUid: string; amountCents: number; currency: string; options: HostedSectorOptions; createdAt: number;
  }): Promise<{ paymentRef: string; checkoutUrl: string }>;
  getContributionStatus(paymentRef: string): Promise<ContributionStatus>;
  /**
   * Takes `amountCents` of the held money (at most the hold; the rest of the
   * hold is released). Safe to repeat; throws when the hold can no longer be
   * captured, or when the answer is lost, so callers ask for the status.
   */
  capture(paymentRef: string, amountCents: number): Promise<void>;
  /** Releases a hold, or closes an unpaid checkout, so nothing is charged. Safe to repeat. */
  release(paymentRef: string): Promise<void>;
}

/**
 * Hosting subscriptions (docs/hosting-subscriptions-plan.md): a monthly
 * subscription bought in the provider's checkout and managed in its customer
 * portal. A webhook says that a subscription changed; its current state is
 * then fetched (getSubscription), since events can arrive out of order.
 */
export interface SubscriptionProvider {
  /**
   * A checkout for the monthly subscription. `customerId` reuses the account's customer from an earlier
   * subscription. The checkout can no longer be completed after `expiresAt` (ms).
   */
  createSubscriptionCheckout(input: { accountUid: string; email?: string; customerId?: string; now: number; expiresAt: number }): Promise<{ checkoutUrl: string }>;
  /** The provider's portal, where the subscriber cancels or changes their card. */
  createPortalSession(input: { customerId: string }): Promise<{ portalUrl: string }>;
  /** A subscription's state now, as the provider holds it. Throws when it cannot be read. */
  getSubscription(subscriptionId: string): Promise<SubscriptionState>;
}

/** A subscription as the provider reports it. Times in ms. `accountUid` is the one our checkout put on it, if any. */
export type SubscriptionState = {
  subscriptionId: string;
  customerId: string;
  status: string;
  currentPeriodEnd?: number;
  cancelAtPeriodEnd: boolean;
  cancelAt?: number;
  accountUid?: string;
};

export interface ServerProvider {
  /**
   * Requests a server for the sector. Must be safe to repeat: a second call
   * for the same sector id returns the existing server instead of a new one.
   */
  /** `visibility: "open"` makes a server anyone may land on, guests included; absent is private (tickets only). */
  createServer(input: { sectorId: string; options: HostedSectorOptions; visibility?: "open" }): Promise<{ serverRef: string; hostname: string }>;
  /** True once the sector's game server answers as healthy. */
  isHealthy(hostname: string): Promise<boolean>;
  /**
   * Whether the sector's contest has ended, and when a human last visited
   * (undefined if no human has yet). AI Houses playing do not count. The
   * game server must keep the visit time in its database: a value lost in a
   * restart would read as "never visited" and close a sector in play.
   */
  getContestStatus(hostname: string): Promise<{ ended: boolean; lastHumanVisitAt?: number }>;
  /** The sector server's public contest summary (GET /hq/summary), read before the server is deleted. */
  getContestSummary(hostname: string): Promise<unknown>;
  /**
   * The crowning with each House's account (GET /admin/hosted/crowning), for
   * galaxy credit; undefined before there is one. Throws
   * CrowningRouteMissingError when the server has no such route at all.
   */
  getCrowning(hostname: string): Promise<unknown>;
  /** Deletes the server and its DNS record. Must be safe to repeat. */
  deleteServer(serverRef: string): Promise<void>;
}

export type HostingAlertKind =
  | "sector_creation_failing"
  | "sector_refunded_automatically"
  | "sector_refund_failed"
  | "sector_running_count"
  | "sector_closed_idle"
  /** Five players in three days (subscriptions): an open sector that did not fill in time was closed. */
  | "sector_closed_underfilled"
  /** A subscription event named no account we know (a subscription made outside our checkout). */
  | "subscription_event_unmatched"
  | "sector_unreachable"
  | "contribution_refunded"
  | "contribution_capture_failed"
  | "sector_teardown_failed"
  | "payment_dispute"
  | "payment_dispute_closed"
  | "partial_refund"
  /** An email to a player could not be sent and was given up (hosting-email). */
  | "email_failed"
  /** A sector's results could not be read before teardown; its server is kept until they are (plan section 10). */
  | "results_export_failed"
  /** Results could not be read for RESULTS_EXPORT_GRACE_MS; the server was deleted without them. */
  | "results_export_abandoned"
  | "withdrawal"
  | "payment_for_unknown_sector"
  /** An open sector's crowning could not be credited to the galaxy; the creditor keeps trying. */
  | "galaxy_credit_failed"
  /** The credit was still failing GALAXY_CREDIT_GRACE_MS after the look-around; the server was deleted without it. */
  | "galaxy_credit_abandoned"
  /** A cosmetic payment named no order we know, or arrived for one already closed (and was refunded). */
  | "cosmetic_payment_unknown"
  /** The gateway could not say what an account owns, so a cosmetic order was refused before any checkout (nothing charged). */
  | "cosmetic_ownership_unknown"
  /** A paid cosmetic could not be handed over by the gateway; the reconciler keeps trying until the 24-hour refund. */
  | "cosmetic_delivery_failing"
  /** A cosmetic was still not delivered 24 hours after payment and was refunded in full (Terms of Sale 7a). */
  | "cosmetic_refunded_undelivered"
  /** A refunded or lost-dispute cosmetic could not be taken back by the gateway; the reconciler keeps trying. */
  | "cosmetic_revoke_failing"
  /** The payment provider could not be asked about an unpaid cosmetic order past its checkout; the reconciler keeps asking, with backoff. */
  | "cosmetic_status_failing";

/** Tells the owner. Must never throw. */
export type HostingAlert = (kind: HostingAlertKind, details: Record<string, string | number>) => void;

/** The sector server has no crowning route (a build from before it): it will never answer, so waiting is pointless. */
export class CrowningRouteMissingError extends Error {
  constructor(hostname: string) {
    super(`crowning of ${hostname} answered 404 (no crowning route)`);
    this.name = "CrowningRouteMissingError";
  }
}
