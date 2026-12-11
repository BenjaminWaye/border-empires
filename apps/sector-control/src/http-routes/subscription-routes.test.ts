// The subscription routes' contract, as the client is written against it.
import Fastify from "fastify";
import { afterEach, describe, expect, it } from "vitest";

import { account, CONSENT, createHostingHarness } from "../hosting-test-support.js";
import type { SubscriptionEvent } from "../subscriptions/subscription-service.js";
import { registerHostingRoutes } from "./hosting-routes.js";

describe("subscription HTTP routes", () => {
  const apps: Array<{ close: () => Promise<unknown> }> = [];
  afterEach(async () => { while (apps.length > 0) await apps.pop()?.close(); });

  const start = async (withSubscriptions = true) => {
    const h = await createHostingHarness({ subscriptionsEnabled: true });
    const app = Fastify();
    apps.push(app);
    registerHostingRoutes(app, {
      service: h.service,
      verifyIdToken: async (token) => (token.startsWith("token-") ? account(token.slice(6)) : undefined),
      parsePaymentWebhook: async (rawBody) => JSON.parse(rawBody) as SubscriptionEvent,
      ...(withSubscriptions ? { subscriptions: h.subscriptions } : {})
    });
    const call = (method: "GET" | "POST", url: string, uid?: string, payload?: unknown) =>
      app.inject({ method, url, ...(uid ? { headers: { authorization: `Bearer token-${uid}` } } : {}), ...(payload !== undefined ? { payload: payload as object } : {}) });
    const webhook = (event: SubscriptionEvent) => app.inject({ method: "POST", url: "/hosting/payment-webhook", payload: JSON.stringify(event), headers: { "content-type": "application/json" } });
    return { h, call, webhook };
  };

  it("requires a signed-in account", async () => {
    const { call } = await start();
    for (const [method, url] of [["GET", "/hosting/subscription"], ["POST", "/hosting/subscription/checkout"], ["POST", "/hosting/subscription/portal"]] as const) {
      expect((await call(method, url)).statusCode, `${method} ${url}`).toBe(401);
    }
  });

  it("subscribes through checkout and the webhook, then manages through the portal", async () => {
    const { h, call, webhook } = await start();
    expect((await call("GET", "/hosting/subscription", "a")).json()).toEqual({ ok: true, enabled: true, subscription: { active: false }, hostingFull: true });
    expect((await call("POST", "/hosting/subscription/portal", "a")).json()).toMatchObject({ ok: false, code: "NO_SUBSCRIPTION" });
    expect((await call("POST", "/hosting/subscription/portal", "a")).statusCode).toBe(404);
    const unconsented = await call("POST", "/hosting/subscription/checkout", "a", {});
    expect(unconsented.statusCode).toBe(400);
    expect(unconsented.json()).toMatchObject({ ok: false, code: "CONSENT_REQUIRED" });
    expect((await call("POST", "/hosting/subscription/checkout", "a", { consent: CONSENT })).json()).toEqual({ ok: true, checkoutUrl: "https://checkout.invalid/subscribe-a" });

    expect((await webhook({ eventId: "e1", kind: "subscription_checkout_completed", accountUid: "a", customerId: "cus_a", subscriptionId: "sub_a" })).statusCode).toBe(200);
    const periodEnd = h.clock.now + 1_000_000;
    await webhook({ eventId: "e2", kind: "subscription_changed", accountUid: "a", customerId: "cus_a", subscriptionId: "sub_a", status: "active", currentPeriodEnd: periodEnd, cancelAtPeriodEnd: false, eventAt: h.clock.now });
    expect((await call("GET", "/hosting/subscription", "a")).json()).toEqual({ ok: true, enabled: true, subscription: { active: true, renewsAt: periodEnd }, hostingFull: false });
    expect((await call("POST", "/hosting/subscription/portal", "a")).json()).toEqual({ ok: true, portalUrl: "https://billing.invalid/cus_a" });
    expect((await call("POST", "/hosting/subscription/checkout", "a", { consent: CONSENT })).statusCode).toBe(409);
  });

  it("hosts without checkout, and answers the gate and the cap with their codes", async () => {
    const { h, call } = await start();
    const order = { mapStyle: "continents", mapSize: "standard", visibility: "open" };
    const refused = await call("POST", "/hosting/orders", "a", order);
    expect(refused.statusCode).toBe(403);
    expect(refused.json()).toMatchObject({ ok: false, code: "SUBSCRIPTION_REQUIRED" });
    h.subscribe("a");
    const hosted = await call("POST", "/hosting/orders", "a", order);
    expect(hosted.json()).toMatchObject({ ok: true, sector: { state: "creating", visibility: "open" } });
    expect((await call("POST", "/hosting/orders", "a", order)).json()).toMatchObject({ code: "ALREADY_HOSTING" });
    // Two subscriptions per server (rounded up): a third subscription makes c a slot.
    h.subscribe("b");
    h.subscribe("c");
    expect((await call("POST", "/hosting/orders", "c", order)).statusCode).toBe(200);
    // a's payment fails while a's sector runs: two live servers, and with d three active subscriptions, two slots.
    h.subscriptionStore.applyChange({ accountUid: "a", customerId: "cus-a", subscriptionId: "sub-a", status: "past_due", cancelAtPeriodEnd: false, eventAt: h.clock.now + 1 }, h.clock.now);
    h.subscribe("d");
    const full = await call("POST", "/hosting/orders", "d", order);
    expect(full.statusCode).toBe(409);
    expect(full.json()).toEqual({ ok: false, code: "HOSTING_FULL", message: "Every hosting slot is in use. Try again later." });
    expect((await call("GET", "/hosting/subscription", "d")).json()).toMatchObject({ hostingFull: true });
    const sectorId = (hosted.json() as { sector: { sectorId: string } }).sector.sectorId;
    expect((await call("POST", `/hosting/sectors/${sectorId}/ticket`, "stranger")).json()).toMatchObject({ code: "NOT_MEMBER" });
  });

  it("answers 'not enabled' when the service has no subscriptions", async () => {
    const { call } = await start(false);
    expect((await call("GET", "/hosting/subscription", "a")).json()).toEqual({ ok: true, enabled: false, subscription: { active: false }, hostingFull: false });
    expect((await call("POST", "/hosting/subscription/checkout", "a", { consent: CONSENT })).json()).toMatchObject({ ok: false, code: "SALES_CLOSED" });
  });
});
