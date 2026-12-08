import { describe, expect, it } from "vitest";

import { account, CONSENT, createHostingHarness, DAY } from "../hosting-test-support.js";

const changed = (overrides: Record<string, unknown> = {}) => ({
  eventId: "evt-1", kind: "subscription_changed" as const, accountUid: "a", customerId: "cus_a", subscriptionId: "sub_a", status: "active",
  currentPeriodEnd: 1_800_000_000_000 + 30 * DAY, cancelAtPeriodEnd: false, eventAt: 1_800_000_000_000, ...overrides
});

describe("subscription service", () => {
  it("shows the account's subscription, renewing or cancelling", async () => {
    const h = await createHostingHarness({ subscriptionsEnabled: true });
    expect(h.subscriptions.view(account("a"))).toEqual({ ok: true, enabled: true, subscription: { active: false }, hostingFull: true });
    await h.subscriptions.handleEvent(changed());
    expect(h.subscriptions.view(account("a"))).toEqual({ ok: true, enabled: true, subscription: { active: true, renewsAt: h.clock.now + 30 * DAY }, hostingFull: false });
    await h.subscriptions.handleEvent(changed({ eventId: "evt-2", cancelAtPeriodEnd: true, eventAt: h.clock.now + 1 }));
    expect(h.subscriptions.view(account("a")).subscription).toEqual({ active: true, cancelsAt: h.clock.now + 30 * DAY });
    h.clock.now += 30 * DAY;
    expect(h.subscriptions.view(account("a")).subscription).toEqual({ active: false });
  });

  it("applies each event once, links checkouts to accounts, and finds the account of an event by its customer", async () => {
    const h = await createHostingHarness({ subscriptionsEnabled: true });
    expect(await h.subscriptions.handleEvent({ eventId: "evt-c", kind: "subscription_checkout_completed", accountUid: "a", customerId: "cus_a", subscriptionId: "sub_a" })).toEqual({ applied: true });
    expect(await h.subscriptions.handleEvent({ eventId: "evt-c", kind: "subscription_checkout_completed", accountUid: "a", customerId: "cus_a" })).toEqual({ applied: false });
    const { accountUid: _omit, ...withoutAccount } = changed();
    expect(await h.subscriptions.handleEvent(withoutAccount)).toEqual({ applied: true });
    expect(h.subscriptionStore.isActive("a", h.clock.now)).toBe(true);
    // A subscription nobody here started is reported, not guessed at.
    expect(await h.subscriptions.handleEvent({ ...withoutAccount, eventId: "evt-x", customerId: "cus_unknown", subscriptionId: "sub_x" })).toEqual({ applied: false });
    expect(h.alerts.map((alert) => alert.kind)).toContain("subscription_event_unmatched");
  });

  it("starts a checkout only for a signed-in, verified account with consent and no active subscription", async () => {
    const h = await createHostingHarness({ subscriptionsEnabled: true });
    expect(await h.subscriptions.checkout(account("a", { isGuest: true }), CONSENT)).toMatchObject({ ok: false, code: "ACCOUNT_REQUIRED" });
    expect(await h.subscriptions.checkout(account("a", { emailVerified: false }), CONSENT)).toMatchObject({ ok: false, code: "EMAIL_NOT_VERIFIED" });
    expect(await h.subscriptions.checkout(account("a"), undefined)).toMatchObject({ ok: false, code: "CONSENT_REQUIRED" });
    expect(await h.subscriptions.checkout(account("a"), CONSENT)).toEqual({ ok: true, checkoutUrl: "https://checkout.invalid/subscribe-a" });
    expect(h.subscriptionProvider.checkouts).toEqual([{ accountUid: "a", email: "a@example.test" }]);
    expect(h.subscriptionStore.get("a")?.consent?.at).toBe(h.clock.now);
    h.subscribe("a");
    expect(await h.subscriptions.checkout(account("a"), CONSENT)).toMatchObject({ ok: false, code: "ALREADY_SUBSCRIBED" });
    h.subscriptionProvider.failCheckout = true;
    expect(await h.subscriptions.checkout(account("b"), CONSENT)).toMatchObject({ ok: false, code: "PAYMENT_UNAVAILABLE" });
  });

  it("is closed while subscriptions or sales are off", async () => {
    const off = await createHostingHarness();
    expect(await off.subscriptions.checkout(account("a"), CONSENT)).toMatchObject({ ok: false, code: "SALES_CLOSED" });
    expect(off.subscriptions.view(account("a")).enabled).toBe(false);
    const closed = await createHostingHarness({ subscriptionsEnabled: true, salesEnabled: false });
    expect(await closed.subscriptions.checkout(account("a"), CONSENT)).toMatchObject({ ok: false, code: "SALES_CLOSED" });
  });

  it("opens the portal for an account with a customer, and refuses one without", async () => {
    const h = await createHostingHarness({ subscriptionsEnabled: true });
    expect(await h.subscriptions.portal(account("a"))).toMatchObject({ ok: false, code: "NO_SUBSCRIPTION" });
    h.subscribe("a");
    expect(await h.subscriptions.portal(account("a"))).toEqual({ ok: true, portalUrl: "https://billing.invalid/cus-a" });
  });
});
