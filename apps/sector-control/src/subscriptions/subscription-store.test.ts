import { createRequire } from "node:module";
import type { DatabaseSync as Database } from "node:sqlite";

import { describe, expect, it } from "vitest";

import { SqliteSubscriptionStore, type SubscriptionChange } from "./subscription-store.js";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as { DatabaseSync: new (path: string) => Database };

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

const makeStore = (): SqliteSubscriptionStore => {
  const store = new SqliteSubscriptionStore(new DatabaseSync(":memory:"));
  store.applySchema();
  store.applySchema();
  return store;
};

const change = (overrides: Partial<SubscriptionChange> = {}): SubscriptionChange => ({
  accountUid: "a", customerId: "cus_a", subscriptionId: "sub_1", status: "active", currentPeriodEnd: NOW + 30 * DAY, cancelAtPeriodEnd: false, eventAt: NOW, ...overrides
});

describe("subscription store", () => {
  it("counts active and trialing subscriptions while their period lasts", () => {
    const store = makeStore();
    store.applyChange(change(), NOW);
    store.applyChange(change({ accountUid: "b", customerId: "cus_b", subscriptionId: "sub_b", status: "trialing" }), NOW);
    store.applyChange(change({ accountUid: "c", customerId: "cus_c", subscriptionId: "sub_c", status: "past_due" }), NOW);
    store.applyChange(change({ accountUid: "d", customerId: "cus_d", subscriptionId: "sub_d", currentPeriodEnd: NOW - 1 }), NOW);
    expect(store.isActive("a", NOW)).toBe(true);
    expect(store.isActive("b", NOW)).toBe(true);
    expect(store.isActive("c", NOW)).toBe(false);
    expect(store.isActive("d", NOW)).toBe(false);
    expect(store.isActive("nobody", NOW)).toBe(false);
    expect(store.countActive(NOW)).toBe(2);
    // The period ends: no longer active, without any event.
    expect(store.isActive("a", NOW + 30 * DAY)).toBe(false);
    expect(store.countActive(NOW + 30 * DAY)).toBe(0);
  });

  it("keeps a cancelled subscription active until its period ends", () => {
    const store = makeStore();
    store.applyChange(change({ cancelAtPeriodEnd: true }), NOW);
    expect(store.get("a")).toMatchObject({ cancelAtPeriodEnd: true, status: "active" });
    expect(store.isActive("a", NOW + DAY)).toBe(true);
  });

  it("never lets an older event overwrite a newer one", () => {
    const store = makeStore();
    store.applyChange(change({ status: "canceled", eventAt: NOW + 10 }), NOW);
    expect(store.applyChange(change({ status: "active", eventAt: NOW }), NOW)).toBe(false);
    expect(store.get("a")?.status).toBe("canceled");
  });

  it("cannot order two events of the same second by time: the later-arriving one is not applied, but a fetched state is", () => {
    const store = makeStore();
    // updated (active) arrives first; created (incomplete) in the same second arrives after it.
    store.applyChange(change({ status: "active", eventAt: NOW }), NOW);
    expect(store.applyChange(change({ status: "incomplete", eventAt: NOW }), NOW)).toBe(false);
    expect(store.get("a")?.status).toBe("active");
    // The provider's current state, fetched at the same time, is applied.
    expect(store.applyChange(change({ status: "past_due", eventAt: NOW, fetched: true }), NOW)).toBe(true);
    expect(store.get("a")?.status).toBe("past_due");
  });

  it("records when a checkout started, and clears it, without touching the status", () => {
    const store = makeStore();
    store.setCheckoutStartedAt("a", NOW, NOW);
    expect(store.get("a")).toMatchObject({ status: "none", checkoutStartedAt: NOW });
    store.setCheckoutStartedAt("a", undefined, NOW + 1);
    expect(store.get("a")?.checkoutStartedAt).toBeUndefined();
  });

  it("ignores the end of an earlier subscription while a newer one is active", () => {
    const store = makeStore();
    store.applyChange(change({ subscriptionId: "sub_2", eventAt: NOW + 5 }), NOW);
    expect(store.applyChange(change({ subscriptionId: "sub_1", status: "canceled", eventAt: NOW + 6 }), NOW)).toBe(false);
    expect(store.isActive("a", NOW)).toBe(true);
    // A new subscription replaces an ended one.
    store.applyChange(change({ subscriptionId: "sub_2", status: "canceled", eventAt: NOW + 7 }), NOW);
    expect(store.applyChange(change({ subscriptionId: "sub_3", eventAt: NOW + 8 }), NOW)).toBe(true);
    expect(store.get("a")).toMatchObject({ subscriptionId: "sub_3", status: "active" });
  });

  it("links a customer and keeps consent without making the account active", () => {
    const store = makeStore();
    store.recordConsent("a", { at: NOW, termsVersion: "v1", text: "agreed" }, NOW);
    store.linkCustomer("a", "cus_a", "sub_1", NOW);
    expect(store.get("a")).toMatchObject({ status: "none", customerId: "cus_a", subscriptionId: "sub_1", consent: { at: NOW, termsVersion: "v1", text: "agreed" } });
    expect(store.findByCustomer("cus_a")?.accountUid).toBe("a");
    expect(store.isActive("a", NOW)).toBe(false);
    // Linking again does not replace a subscription already known.
    store.linkCustomer("a", "cus_a", "sub_other", NOW);
    expect(store.get("a")?.subscriptionId).toBe("sub_1");
  });
});
