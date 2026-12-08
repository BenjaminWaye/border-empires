import { afterEach, describe, expect, it } from "vitest";

import { account, CONSENT, createHostingHarness } from "../hosting-test-support.js";
import { FakeSubscriptionProvider } from "../providers/fake-providers.js";
import { createSectorControlApp } from "./sector-control-app.js";

describe("hosting service app with subscriptions", () => {
  const closers: Array<() => Promise<void>> = [];
  afterEach(async () => { while (closers.length > 0) await closers.pop()?.(); });

  const options = (h: Awaited<ReturnType<typeof createHostingHarness>>) => ({
    store: h.store, payment: h.payment, servers: h.servers, config: h.config, ticketPrivateKeyPem: h.ticketPrivateKeyPem,
    reconcileIntervalMs: 60_000, now: () => h.clock.now, alert: () => undefined,
    verifyIdToken: async (token: string) => (token === "token-host" ? account("host") : undefined),
    parsePaymentWebhook: async () => "ignored" as const
  });

  it("refuses to start with subscriptions on but no subscription store", async () => {
    const h = await createHostingHarness({ subscriptionsEnabled: true });
    expect(() => createSectorControlApp(options(h))).toThrow(/subscription store/);
  });

  it("wires subscribing to hosting: the local fake subscribes at checkout, and the order needs no payment", async () => {
    const h = await createHostingHarness({ subscriptionsEnabled: true });
    const control = createSectorControlApp({ ...options(h), subscriptions: { store: h.subscriptionStore, provider: new FakeSubscriptionProvider(h.subscriptionStore) } });
    closers.push(control.close);
    const auth = { authorization: "Bearer token-host" };
    expect((await control.app.inject({ method: "POST", url: "/hosting/subscription/checkout", headers: auth, payload: { consent: CONSENT } })).json()).toMatchObject({ ok: true });
    expect((await control.app.inject({ method: "GET", url: "/hosting/subscription", headers: auth })).json()).toMatchObject({ ok: true, enabled: true, subscription: { active: true } });
    const ordered = await control.app.inject({ method: "POST", url: "/hosting/orders", headers: auth, payload: { mapStyle: "continents", mapSize: "small" } });
    expect(ordered.json()).toMatchObject({ ok: true, sector: { state: "creating" } });
    expect((await control.app.inject({ method: "GET", url: "/hosting/health" })).json()).toMatchObject({ subscriptionsEnabled: true, sectors: { creating: 1 } });
  });
});
