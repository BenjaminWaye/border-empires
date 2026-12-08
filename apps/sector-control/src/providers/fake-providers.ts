// In-memory stand-ins for Stripe and Hetzner, for tests and local development.
// They take no money and create no servers.
import type { SubscriptionStore } from "../subscriptions/subscription-store.js";
import {
  CrowningRouteMissingError, type CheckoutStatus, type ContributionStatus, type PaymentProvider, type ServerProvider, type SubscriptionProvider, type SubscriptionState
} from "./providers.js";

export class FakePaymentProvider implements PaymentProvider {
  readonly statuses = new Map<string, CheckoutStatus>();
  readonly refunded: string[] = [];
  failRefunds = false;

  async createCheckout(input: { sectorId: string }): Promise<{ paymentRef: string; checkoutUrl: string }> {
    const paymentRef = `fake-pay-${input.sectorId}`;
    if (!this.statuses.has(paymentRef)) this.statuses.set(paymentRef, "open");
    return { paymentRef, checkoutUrl: `https://checkout.invalid/${paymentRef}` };
  }

  async getCheckoutStatus(paymentRef: string): Promise<CheckoutStatus> {
    return this.statuses.get(paymentRef) ?? "expired";
  }

  /** Partial refunds by idempotency key: payment ref and amount. */
  readonly partialRefunds = new Map<string, { paymentRef: string; amountCents: number }>();

  async refund(paymentRef: string, partial?: { amountCents: number; idempotencyKey: string }): Promise<void> {
    if (this.failRefunds) throw new Error("fake refund failure");
    if (partial) {
      if (!this.partialRefunds.has(partial.idempotencyKey)) this.partialRefunds.set(partial.idempotencyKey, { paymentRef, amountCents: partial.amountCents });
      return;
    }
    if (!this.refunded.includes(paymentRef)) this.refunded.push(paymentRef);
  }

  /** Contribution checkouts: "open" until a test sets "held" or "expired"; capture and release update it. */
  readonly contributions = new Map<string, ContributionStatus>();
  readonly captured: string[] = [];
  readonly released: string[] = [];
  /** Cents taken by each capture. */
  readonly capturedAmounts = new Map<string, number>();
  /** Payment refs whose capture fails without taking anything. */
  readonly failCaptures = new Set<string>();
  /** Payment refs whose capture takes the money but whose answer is lost (a timeout). */
  readonly loseCaptureAnswers = new Set<string>();
  /** Payment refs whose status cannot be read. */
  readonly failStatus = new Set<string>();

  async createContributionCheckout(input: { contributionId: string }): Promise<{ paymentRef: string; checkoutUrl: string }> {
    const paymentRef = `fake-hold-${input.contributionId}`;
    if (!this.contributions.has(paymentRef)) this.contributions.set(paymentRef, "open");
    return { paymentRef, checkoutUrl: `https://checkout.invalid/${paymentRef}` };
  }

  async getContributionStatus(paymentRef: string): Promise<ContributionStatus> {
    if (this.failStatus.has(paymentRef)) throw new Error("fake status failure");
    return this.contributions.get(paymentRef) ?? "expired";
  }

  async capture(paymentRef: string, amountCents: number): Promise<void> {
    if (this.failCaptures.has(paymentRef)) throw new Error("fake capture failure");
    if (!this.captured.includes(paymentRef)) this.captured.push(paymentRef);
    this.capturedAmounts.set(paymentRef, amountCents);
    this.contributions.set(paymentRef, "captured");
    if (this.loseCaptureAnswers.has(paymentRef)) throw new Error("fake capture timeout");
  }

  async release(paymentRef: string): Promise<void> {
    // As with Stripe, taken money cannot be released, only refunded.
    if (this.contributions.get(paymentRef) === "captured") throw new Error("fake release of captured money");
    if (!this.released.includes(paymentRef)) this.released.push(paymentRef);
    if (this.contributions.get(paymentRef) === "held") this.contributions.set(paymentRef, "released");
  }
}

/**
 * Subscriptions without money. Tests read what was asked. For local runs,
 * `activateIn` makes a checkout subscribe the account at once for
 * FAKE_SUBSCRIPTION_PERIOD_MS, since no webhook will ever arrive.
 */
export const FAKE_SUBSCRIPTION_PERIOD_MS = 30 * 24 * 60 * 60_000;

export class FakeSubscriptionProvider implements SubscriptionProvider {
  readonly checkouts: Array<{ accountUid: string; email?: string; customerId?: string }> = [];
  readonly portals: string[] = [];
  failCheckout = false;
  /** What getSubscription answers, by subscription id. An unknown id throws, as an unreachable provider would. */
  readonly states = new Map<string, SubscriptionState>();

  constructor(private readonly activateIn?: SubscriptionStore) {}

  async createSubscriptionCheckout(input: { accountUid: string; email?: string; customerId?: string; now: number }): Promise<{ checkoutUrl: string }> {
    if (this.failCheckout) throw new Error("fake checkout failure");
    this.checkouts.push({ accountUid: input.accountUid, ...(input.email ? { email: input.email } : {}), ...(input.customerId ? { customerId: input.customerId } : {}) });
    if (this.activateIn) {
      this.activateIn.applyChange({
        accountUid: input.accountUid, customerId: `fake-cus-${input.accountUid}`, subscriptionId: `fake-sub-${input.accountUid}`, status: "active",
        currentPeriodEnd: input.now + FAKE_SUBSCRIPTION_PERIOD_MS, cancelAtPeriodEnd: false, eventAt: input.now
      }, input.now);
    }
    return { checkoutUrl: `https://checkout.invalid/subscribe-${input.accountUid}` };
  }

  async createPortalSession(input: { customerId: string }): Promise<{ portalUrl: string }> {
    this.portals.push(input.customerId);
    return { portalUrl: `https://billing.invalid/${input.customerId}` };
  }

  async getSubscription(subscriptionId: string): Promise<SubscriptionState> {
    const state = this.states.get(subscriptionId);
    if (!state) throw new Error(`fake subscription ${subscriptionId} unavailable`);
    return state;
  }
}

/** A small /hq/summary: two Houses, the first crowned when the contest has ended. */
export const fakeContestSummary = (ended: boolean): Record<string, unknown> => ({
  seasonId: "fake-season", status: ended ? "ended" : "active", startedAt: 1_000, ...(ended ? { endedAt: 2_000, seasonWinner: { playerId: "p1", playerName: "First House" } } : {}),
  overall: [
    { id: "p1", name: "First House", tiles: 40, incomePerMinute: 1, techs: 3, manpowerCap: 10, score: 120, rank: 1 },
    { id: "p2", name: "Second House", tiles: 20, incomePerMinute: 1, techs: 2, manpowerCap: 10, score: 60, rank: 2 }
  ]
});

export class FakeServerProvider implements ServerProvider {
  /** serverRef -> hostname, for every server that exists. */
  readonly servers = new Map<string, string>();
  readonly healthy = new Set<string>();
  readonly ended = new Set<string>();
  readonly lastHumanVisitAt = new Map<string, number>();
  createCalls = 0;
  failCreates = false;
  failDeletes = false;
  failStatus = false;
  /** What getContestSummary answers per hostname; a plain one when unset. */
  readonly summaries = new Map<string, unknown>();
  failSummaries = false;
  /** Runs inside createServer, after the server exists: lets a test change the world mid-request. */
  duringCreate: (() => Promise<void>) | undefined;

  /** sectorId -> the visibility it was created with ("private" when none was asked for). */
  readonly createdVisibility = new Map<string, "open" | "private">();

  async createServer(input: { sectorId: string; visibility?: "open" }): Promise<{ serverRef: string; hostname: string }> {
    this.createCalls += 1;
    if (this.failCreates) throw new Error("fake capacity error");
    const serverRef = `fake-server-${input.sectorId}`;
    const hostname = `${input.sectorId}.sectors.invalid`;
    this.servers.set(serverRef, hostname);
    this.createdVisibility.set(input.sectorId, input.visibility ?? "private");
    await this.duringCreate?.();
    return { serverRef, hostname };
  }

  async isHealthy(hostname: string): Promise<boolean> {
    return this.healthy.has(hostname);
  }

  async getContestStatus(hostname: string): Promise<{ ended: boolean; lastHumanVisitAt?: number }> {
    if (this.failStatus) throw new Error("fake server unreachable");
    const lastHumanVisitAt = this.lastHumanVisitAt.get(hostname);
    return { ended: this.ended.has(hostname), ...(lastHumanVisitAt !== undefined ? { lastHumanVisitAt } : {}) };
  }

  /** What getCrowning answers per hostname; undefined (not crowned) when unset. */
  readonly crownings = new Map<string, unknown>();
  failCrownings = false;
  /** Hosts whose server has no crowning route (a build from before it). */
  readonly missingCrowningRoutes = new Set<string>();

  async getCrowning(hostname: string): Promise<unknown> {
    if (this.failCrownings) throw new Error("fake crowning unavailable");
    if (this.missingCrowningRoutes.has(hostname)) throw new CrowningRouteMissingError(hostname);
    return this.crownings.get(hostname);
  }

  async getContestSummary(hostname: string): Promise<unknown> {
    if (this.failSummaries) throw new Error("fake summary unavailable");
    return this.summaries.get(hostname) ?? fakeContestSummary(this.ended.has(hostname));
  }

  async deleteServer(serverRef: string): Promise<void> {
    if (this.failDeletes) throw new Error("fake delete failure");
    this.servers.delete(serverRef);
  }
}
