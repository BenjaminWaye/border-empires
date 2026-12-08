// One subscription per account (docs/hosting-subscriptions-plan.md §2,
// "Subscribing"): no second checkout while a subscription exists or is being
// set up, and the provider's current state, not the event's, is what is stored.
import { describe, expect, it } from "vitest";

import { account, CONSENT, createHostingHarness, DAY, MINUTE } from "../hosting-test-support.js";
import { ALREADY_SUBSCRIBED_MESSAGE, SUBSCRIPTION_CHECKOUT_WINDOW_MS } from "./subscription-service.js";

const harness = () => createHostingHarness({ subscriptionsEnabled: true });

describe("subscription checkout guard", () => {
  it("refuses a second checkout for every status but the terminal ones", async () => {
    const h = await harness();
    for (const status of ["active", "trialing", "past_due", "unpaid", "incomplete", "paused"]) {
      h.subscriptionStore.applyChange({ accountUid: status, customerId: `cus-${status}`, subscriptionId: `sub-${status}`, status, cancelAtPeriodEnd: false, eventAt: h.clock.now }, h.clock.now);
      expect(await h.subscriptions.checkout(account(status), CONSENT)).toEqual({ ok: false, code: "ALREADY_SUBSCRIBED", message: ALREADY_SUBSCRIBED_MESSAGE });
    }
    expect(h.subscriptionProvider.checkouts).toEqual([]);
  });

  it("allows a new checkout once the subscription has ended", async () => {
    const h = await harness();
    for (const status of ["canceled", "incomplete_expired"]) {
      h.subscriptionStore.applyChange({ accountUid: status, customerId: `cus-${status}`, subscriptionId: `sub-${status}`, status, cancelAtPeriodEnd: false, eventAt: h.clock.now }, h.clock.now);
      expect(await h.subscriptions.checkout(account(status), CONSENT)).toMatchObject({ ok: true });
    }
    // The earlier customer (and card) is reused.
    expect(h.subscriptionProvider.checkouts.map((checkout) => checkout.customerId)).toEqual(["cus-canceled", "cus-incomplete_expired"]);
  });

  it("refuses another checkout while the last one may still be completed, and allows one after", async () => {
    const h = await harness();
    expect(await h.subscriptions.checkout(account("a"), CONSENT)).toMatchObject({ ok: true });
    h.clock.now += SUBSCRIPTION_CHECKOUT_WINDOW_MS - 1;
    expect(await h.subscriptions.checkout(account("a"), CONSENT)).toMatchObject({ ok: false, code: "ALREADY_SUBSCRIBED" });
    h.clock.now += 1;
    expect(await h.subscriptions.checkout(account("a"), CONSENT)).toMatchObject({ ok: true });
    expect(h.subscriptionProvider.checkouts).toHaveLength(2);
    // The window is at least Stripe's shortest checkout life, 30 minutes.
    expect(SUBSCRIPTION_CHECKOUT_WINDOW_MS).toBeGreaterThanOrEqual(30 * MINUTE);
  });

  it("does not block a retry when the checkout could not be started", async () => {
    const h = await harness();
    h.subscriptionProvider.failCheckout = true;
    expect(await h.subscriptions.checkout(account("a"), CONSENT)).toMatchObject({ ok: false, code: "PAYMENT_UNAVAILABLE" });
    h.subscriptionProvider.failCheckout = false;
    expect(await h.subscriptions.checkout(account("a"), CONSENT)).toMatchObject({ ok: true });
  });
});

describe("subscription events", () => {
  const changed = (eventId: string, status: string, eventAt: number) => ({
    eventId, kind: "subscription_changed" as const, accountUid: "a", customerId: "cus_a", subscriptionId: "sub_a", status, cancelAtPeriodEnd: false, eventAt
  });

  it("stores the provider's current state, so an older same-second created event arriving after updated leaves the account active", async () => {
    const h = await harness();
    const second = Math.floor(h.clock.now / 1000) * 1000;
    h.subscriptionProvider.states.set("sub_a", { subscriptionId: "sub_a", customerId: "cus_a", status: "active", cancelAtPeriodEnd: false, currentPeriodEnd: h.clock.now + 30 * DAY });
    expect(await h.subscriptions.handleEvent(changed("evt-updated", "active", second))).toEqual({ applied: true });
    await h.subscriptions.handleEvent(changed("evt-created", "incomplete", second));
    expect(h.subscriptionStore.get("a")).toMatchObject({ status: "active", currentPeriodEnd: h.clock.now + 30 * DAY });
    expect(h.subscriptionStore.isActive("a", h.clock.now)).toBe(true);
  });

  it("falls back to the event when the provider cannot be asked, applying it only when strictly newer", async () => {
    const h = await harness();
    const second = Math.floor(h.clock.now / 1000) * 1000;
    expect(await h.subscriptions.handleEvent(changed("evt-updated", "active", second))).toEqual({ applied: true });
    expect(await h.subscriptions.handleEvent(changed("evt-created", "incomplete", second))).toEqual({ applied: false });
    expect(h.subscriptionStore.get("a")?.status).toBe("active");
    expect(await h.subscriptions.handleEvent(changed("evt-cancelled", "canceled", second + 1000))).toEqual({ applied: true });
    expect(h.subscriptionStore.get("a")?.status).toBe("canceled");
  });
});
