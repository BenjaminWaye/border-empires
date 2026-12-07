// The web shop as the app wires it: when it opens, and that its pass runs
// whatever the hosting pass does.
import { afterEach, describe, expect, it } from "vitest";

import { SqliteCosmeticOrderStore } from "../cosmetic-shop/cosmetic-order-store.js";
import { COSMETIC_CONSENT, PRODUCT } from "../cosmetic-shop/cosmetic-shop-test-support.js";
import { FakeCosmeticGrantGateway, FakeCosmeticPaymentProvider } from "../cosmetic-shop/fake-cosmetic-payment.js";
import { termsAttachment } from "../hosting-email/hosting-mailer.js";
import { account, createHostingHarness, TERMS_HTML } from "../hosting-test-support.js";
import { createSectorControlApp } from "./sector-control-app.js";

describe("hosting service app: web shop", () => {
  const closers: Array<() => Promise<void>> = [];
  afterEach(async () => { while (closers.length > 0) await closers.pop()?.(); });

  const start = async (email: { canSend: boolean }) => {
    const h = await createHostingHarness();
    const orders = new SqliteCosmeticOrderStore(h.db);
    orders.applySchema();
    const payment = new FakeCosmeticPaymentProvider();
    const gateway = new FakeCosmeticGrantGateway();
    const sent: string[] = [];
    const control = createSectorControlApp({
      store: h.store, payment: h.payment, servers: h.servers, config: h.config, ticketPrivateKeyPem: h.ticketPrivateKeyPem,
      reconcileIntervalMs: 60_000, now: () => h.clock.now, alert: (kind, details) => { h.alerts.push({ kind, details }); },
      verifyIdToken: async (token) => (token === "token-buyer" ? account("buyer") : undefined),
      parsePaymentWebhook: async (rawBody) => JSON.parse(rawBody) as { eventId: string; kind: "paid"; cosmeticOrderId: string },
      cosmeticShop: { orders, payment, gateway },
      email: {
        outbox: h.outbox, appUrl: "https://play.example.test", terms: termsAttachment(TERMS_HTML),
        ...(email.canSend ? { transport: { send: async (message: { to: string }) => { sent.push(message.to); } } } : {})
      }
    });
    closers.push(control.close);
    const shop = async () => (await control.app.inject({ method: "GET", url: "/hosting/shop", headers: { authorization: "Bearer token-buyer" } })).json() as { salesOpen: boolean };
    const webhook = (payload: Record<string, unknown>) =>
      control.app.inject({ method: "POST", url: "/hosting/payment-webhook", headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) });
    return { h, control, orders, gateway, shop, webhook };
  };

  it("stays shut while no confirmation email could be sent, since nothing could then be handed over", async () => {
    expect((await (await start({ canSend: false })).shop()).salesOpen).toBe(false);
    expect((await (await start({ canSend: true })).shop()).salesOpen).toBe(true);
  });

  it("takes a refunded bundle back even while the hosting pass keeps failing", async () => {
    const { h, control, orders, gateway, webhook } = await start({ canSend: true });
    const ordered = await control.app.inject({ method: "POST", url: "/hosting/shop/orders", headers: { authorization: "Bearer token-buyer" }, payload: { productId: PRODUCT, consent: COSMETIC_CONSENT } });
    const { orderId } = (ordered.json() as { order: { orderId: string } }).order;
    await webhook({ eventId: "evt-paid", kind: "paid", cosmeticOrderId: orderId });
    await control.runReconcilerOnce();
    expect(orders.get(orderId)?.state).toBe("delivered");

    h.store.prunePaymentEvents = () => { throw new Error("database is locked"); };
    await webhook({ eventId: "evt-refund", kind: "refunded", cosmeticOrderId: orderId, fullRefund: true });
    await control.runReconcilerOnce();
    expect(gateway.revokes).toEqual([{ accountUid: "buyer", productId: PRODUCT, grantRef: orderId }]);
    expect(orders.get(orderId)?.revokedAt).toBeDefined();
  });
});
