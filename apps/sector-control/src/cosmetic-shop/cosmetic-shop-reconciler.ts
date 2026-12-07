// What happens to a cosmetic order without the buyer (plan step 8e), run after
// each hosting reconciler pass, which is also when the email outbox is sent:
//
// - A paid order is handed over (the main gateway's signed cosmetic-grants route) once its
//   confirmation email has been sent: delivery before the confirmation would
//   leave the buyer a right to withdraw (Terms of Sale 7a).
// - A paid order still not handed over 24 hours after payment is refunded in
//   full, as section 7a promises.
// - A refunded or lost-dispute order whose cosmetics may have been handed over
//   has them taken back, with the title they gave.
// - An order still awaiting payment past its checkout's lifetime asks the
//   provider, in case a webhook was missed.
import { sellableCosmeticProduct } from "@border-empires/shared";

import type { HostingEmailOutbox } from "../hosting-email/hosting-email-outbox.js";
import type { HostingAlert } from "../providers/providers.js";
import { COSMETIC_CHECKOUT_LIFETIME_SECONDS } from "../providers/stripe/stripe-cosmetic-checkout.js";
import type { CosmeticOrderRecord, CosmeticOrderStore } from "./cosmetic-order-store.js";
import type { CosmeticGrantGateway, CosmeticPaymentProvider } from "./cosmetic-shop-providers.js";
import { cosmeticConfirmationKey, type CosmeticShopService } from "./cosmetic-shop-service.js";

const MINUTE = 60_000;
/** Terms of Sale 7a: a cosmetic not added within 24 hours of payment is refunded in full. */
export const COSMETIC_DELIVERY_DEADLINE_MS = 24 * 60 * MINUTE;
/** Past the checkout's lifetime, with a margin, an unpaid order is settled by asking the provider. */
const STALE_CHECKOUT_MS = COSMETIC_CHECKOUT_LIFETIME_SECONDS * 1000 + 5 * MINUTE;

/** Gateway retries: 1, 2, 4 ... minutes, at most 30. */
export const cosmeticRetryDelayMs = (attempts: number): number => Math.min(30 * MINUTE, 2 ** Math.max(0, attempts - 1) * MINUTE);

export type CosmeticShopReconcilerDeps = {
  orders: CosmeticOrderStore;
  shop: Pick<CosmeticShopService, "markPaid" | "writeConfirmation">;
  payment: CosmeticPaymentProvider;
  gateway: CosmeticGrantGateway;
  outbox: Pick<HostingEmailOutbox, "get">;
  alert: HostingAlert;
  now: () => number;
};

export type CosmeticPassResult = { delivered: number; refunded: number; revoked: number; settled: number; failures: number };

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export const createCosmeticShopReconciler = (deps: CosmeticShopReconcilerDeps) => {
  const { orders } = deps;
  const due = (order: CosmeticOrderRecord, now: number): boolean => order.nextAttemptAt === undefined || order.nextAttemptAt <= now;

  const failLater = (order: CosmeticOrderRecord, fromState: CosmeticOrderRecord["state"], error: unknown, now: number): void => {
    const attempts = order.attempts + 1;
    orders.transition(order.orderId, [fromState], { attempts, nextAttemptAt: now + cosmeticRetryDelayMs(attempts), lastError: errorText(error) }, now);
  };

  const refundUndelivered = async (order: CosmeticOrderRecord, now: number): Promise<boolean> => {
    if (!order.paymentRef) return false;
    await deps.payment.refund(order.paymentRef);
    // The refund's own webhook then finds the order refunded already and changes nothing.
    const refunded = orders.transition(order.orderId, ["paid"], { state: "refunded", attempts: 0, nextAttemptAt: null }, now);
    if (refunded) deps.alert("cosmetic_refunded_undelivered", { cosmeticOrderId: order.orderId, lastError: order.lastError ?? "confirmation email not sent" });
    return refunded;
  };

  const deliver = async (order: CosmeticOrderRecord, now: number, result: CosmeticPassResult): Promise<void> => {
    if (order.paidAt !== undefined && now - order.paidAt >= COSMETIC_DELIVERY_DEADLINE_MS) {
      if (await refundUndelivered(order, now)) result.refunded += 1;
      return;
    }
    const email = deps.outbox.get(cosmeticConfirmationKey(order.orderId));
    // Written again if a crash lost it between marking paid and writing it.
    if (!email) deps.shop.writeConfirmation(order, order.paidAt ?? now);
    if (email?.sentAt === undefined || !due(order, now)) return;
    const product = sellableCosmeticProduct(order.productId);
    if (!product) throw new Error(`cosmetic order ${order.orderId} names unknown product ${order.productId}`);
    if (order.grantStartedAt === undefined) orders.transition(order.orderId, ["paid"], { grantStartedAt: now }, now);
    await deps.gateway.grantProduct(order.accountUid, product.id, order.orderId);
    if (orders.transition(order.orderId, ["paid"], { state: "delivered", deliveredAt: deps.now(), attempts: 0, nextAttemptAt: null, lastError: null }, deps.now())) result.delivered += 1;
  };

  const revoke = async (order: CosmeticOrderRecord, now: number, result: CosmeticPassResult): Promise<void> => {
    if (!due(order, now)) return;
    await deps.gateway.revokeProduct(order.accountUid, order.productId, order.orderId);
    if (orders.transition(order.orderId, ["refunded", "revoked"], { revokedAt: deps.now(), nextAttemptAt: null, lastError: null }, deps.now())) result.revoked += 1;
  };

  const settleStale = async (order: CosmeticOrderRecord, now: number, result: CosmeticPassResult): Promise<void> => {
    if (now - order.createdAt < STALE_CHECKOUT_MS || !due(order, now)) return;
    const status = order.paymentRef ? await deps.payment.getCheckoutStatus(order.paymentRef) : "expired";
    if (status === "paid" && (await deps.shop.markPaid(order, order.paymentRef))) result.settled += 1;
    else if (status === "expired" && orders.transition(order.orderId, ["awaiting_payment"], { state: "cancelled" }, now)) result.settled += 1;
    // Completed but not yet paid (a slower payment method): its webhook settles it; ask again later, not every pass.
    else if (status === "open") failLater(order, "awaiting_payment", "checkout complete, payment not yet confirmed", now);
  };

  return {
    async runOnce(): Promise<CosmeticPassResult> {
      const now = deps.now();
      const result: CosmeticPassResult = { delivered: 0, refunded: 0, revoked: 0, settled: 0, failures: 0 };
      for (const order of orders.listInStates(["paid"])) {
        try {
          await deliver(order, now, result);
        } catch (error) {
          result.failures += 1;
          if (order.attempts === 0) deps.alert("cosmetic_delivery_failing", { cosmeticOrderId: order.orderId, error: errorText(error) });
          failLater(order, "paid", error, now);
        }
      }
      for (const order of orders.listToRevoke()) {
        try {
          await revoke(order, now, result);
        } catch (error) {
          result.failures += 1;
          if (order.attempts === 0) deps.alert("cosmetic_revoke_failing", { cosmeticOrderId: order.orderId, error: errorText(error) });
          failLater(order, order.state, error, now);
        }
      }
      for (const order of orders.listInStates(["awaiting_payment"])) {
        try {
          await settleStale(order, now, result);
        } catch (error) {
          // The provider could not be asked: ask again later, and tell the owner once.
          result.failures += 1;
          if (order.attempts === 0) deps.alert("cosmetic_status_failing", { cosmeticOrderId: order.orderId, error: errorText(error) });
          failLater(order, "awaiting_payment", error, now);
        }
      }
      return result;
    }
  };
};

export type CosmeticShopReconciler = ReturnType<typeof createCosmeticShopReconciler>;
