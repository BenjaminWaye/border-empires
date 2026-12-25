// Wiring for the web shop's tests: the hosting harness (real SQLite in memory,
// a fake email provider, a controllable clock) plus the shop and its fakes.
import { COSMETIC_CONSENT_WORDING, HOSTED_SECTOR_TERMS_VERSION } from "@border-empires/shared";

import { account, createHostingHarness } from "../hosting-test-support.js";
import { SqliteCosmeticOrderStore } from "./cosmetic-order-store.js";
import { createCosmeticShopReconciler } from "./cosmetic-shop-reconciler.js";
import { createCosmeticShopService } from "./cosmetic-shop-service.js";
import { FakeCosmeticGrantGateway, FakeCosmeticPaymentProvider } from "./fake-cosmetic-payment.js";

/** Both boxes ticked in the shop, for the current Terms of Sale and wording. */
export const COSMETIC_CONSENT = { termsVersion: HOSTED_SECTOR_TERMS_VERSION, wording: COSMETIC_CONSENT_WORDING, acceptedTerms: true, requestedDelivery: true } as const;

export const PRODUCT = "title-count";

export const createShopHarness = async (options: { salesOpen?: boolean; ownershipTimeoutMs?: number } = {}) => {
  const hosting = await createHostingHarness();
  const orders = new SqliteCosmeticOrderStore(hosting.db);
  orders.applySchema();
  const payment = new FakeCosmeticPaymentProvider();
  const gateway = new FakeCosmeticGrantGateway();
  const sales = { open: options.salesOpen ?? true };
  let nextId = 0;
  const now = (): number => hosting.clock.now;
  const alert = (kind: Parameters<typeof hosting.alerts.push>[0]["kind"], details: Record<string, string | number>): void => { hosting.alerts.push({ kind, details }); };
  const shop = createCosmeticShopService({
    orders, hosting: hosting.store, payment, outbox: hosting.outbox, appUrl: "https://play.example.test", alert,
    ownedCosmetics: (uid) => gateway.listOwned(uid), ...(options.ownershipTimeoutMs !== undefined ? { ownershipTimeoutMs: options.ownershipTimeoutMs } : {}),
    salesOpen: () => sales.open, now, newId: (length) => `o${String((nextId += 1)).padStart(length - 1, "0")}`,
    rememberAddress: hosting.mailer.rememberAddress
  });
  const reconciler = createCosmeticShopReconciler({ orders, shop, payment, gateway, outbox: hosting.outbox, alert, now });

  /** Orders the Count bundle and returns the order id. */
  const order = async (uid = "buyer"): Promise<string> => {
    const result = await shop.createOrder(account(uid), PRODUCT, COSMETIC_CONSENT);
    if (!result.ok) throw new Error(`order failed: ${result.code}`);
    return result.order.orderId;
  };
  /** Orders and pays; the confirmation is written but not yet sent. */
  const paid = async (uid = "buyer"): Promise<string> => {
    const orderId = await order(uid);
    await shop.handlePaymentEvent({ eventId: `evt-paid-${orderId}`, kind: "paid", cosmeticOrderId: orderId });
    return orderId;
  };
  /** One reconciler pass as the app runs it: the email outbox first, then the shop. */
  const pass = async () => {
    await hosting.mailer.runOnce();
    return reconciler.runOnce();
  };
  return { ...hosting, orders, payment, gateway, sales, shop, shopReconciler: reconciler, order, paid, pass };
};
