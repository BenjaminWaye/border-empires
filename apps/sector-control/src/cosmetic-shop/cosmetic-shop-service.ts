// Buying a cosmetic product in the web shop (docs/hosted-sectors-plan.md,
// step 8e): the order, the payment events, and what the shop shows. Handing
// the cosmetic over happens later, in cosmetic-shop-reconciler.ts, once the
// confirmation email has gone out (Terms of Sale section 7a).
import {
  COSMETIC_CONSENT_DELIVER_NOW,
  COSMETIC_CONSENT_TERMS,
  HOSTED_SECTOR_TERMS_VERSION,
  checkCosmeticConsent,
  sellableCosmeticProduct,
  type CosmeticOrderState
} from "@border-empires/shared";

import type { HostingEmailOutbox } from "../hosting-email/hosting-email-outbox.js";
import type { HostingAccount } from "../hosting-service/hosting-service.js";
import { PURCHASES_PAUSED_MESSAGE } from "../hosting-service/hosting-disputes.js";
import { TERMS_OUTDATED_MESSAGE } from "../hosting-service/hosting-consent.js";
import type { HostingStore } from "../hosting-store/hosting-store.js";
import type { HostingAlert } from "../providers/providers.js";
import { cosmeticConfirmationEmail } from "./cosmetic-email-content.js";
import type { CosmeticOrderRecord, CosmeticOrderStore } from "./cosmetic-order-store.js";
import { priceCosmeticOrder } from "./cosmetic-shop-pricing.js";
import { OWNERSHIP_LOOKUP_TIMEOUT_MS, type CosmeticPaymentProvider } from "./cosmetic-shop-providers.js";

/** A payment event about a cosmetic order, from the payment webhook. */
export type CosmeticPaymentEvent =
  | { eventId: string; kind: "paid" | "expired"; cosmeticOrderId: string; paymentRef?: string }
  | { eventId: string; kind: "refunded"; cosmeticOrderId: string; fullRefund: boolean }
  | { eventId: string; kind: "disputed"; cosmeticOrderId: string; disputeId: string }
  /** `lost`: the bank sided with the buyer and the money is gone, so the cosmetic is taken back. */
  | { eventId: string; kind: "dispute_closed"; cosmeticOrderId: string; disputeId: string; lost: boolean };

/** What the shop shows of an order. Never a payment reference. `amountCents`: what this order costs (a set charges only its missing pieces). */
export type CosmeticOrderView = {
  orderId: string; productId: string; state: CosmeticOrderState; amountCents: number; createdAt: number; deliveredAt?: number; checkoutUrl?: string;
};

export type CosmeticShopErrorCode =
  | "SALES_CLOSED" | "ACCOUNT_REQUIRED" | "EMAIL_NOT_VERIFIED" | "PURCHASES_PAUSED" | "NOT_FOUND"
  | "ALREADY_OWNED" | "CONSENT_REQUIRED" | "TERMS_OUTDATED" | "PAYMENT_UNAVAILABLE";

export type CosmeticShopDeps = {
  orders: CosmeticOrderStore;
  /** For the payment-event log and disputes, shared with sector purchases. */
  hosting: Pick<HostingStore, "hasPaymentEvent" | "recordPaymentEvent" | "openDispute" | "closeDispute" | "hasOpenDispute">;
  payment: CosmeticPaymentProvider;
  /**
   * What the account owns on the game gateway, however it got it (a waystation
   * find, an earlier order). Asked before every new order; throws when the
   * gateway cannot answer, and then no order is made (owner decision 2026-12-23).
   */
  ownedCosmetics: (accountUid: string) => Promise<readonly string[]>;
  /** How long to wait for `ownedCosmetics` before refusing the order. Default OWNERSHIP_LOOKUP_TIMEOUT_MS. */
  ownershipTimeoutMs?: number;
  outbox: HostingEmailOutbox;
  appUrl: string;
  alert: HostingAlert;
  /** False while sales are switched off or no gateway is configured to hand cosmetics over. */
  salesOpen: () => boolean;
  now: () => number;
  newId: (length: number) => string;
  rememberAddress?: (account: HostingAccount) => void;
};

/** The confirmation's outbox key: the reconciler hands the cosmetic over once this email is sent. */
export const cosmeticConfirmationKey = (orderId: string): string => `cosmetic:${orderId}`;

export type CosmeticShopResult<T> = ({ ok: true } & T) | { ok: false; code: CosmeticShopErrorCode; message: string };

const CONSENT_REQUIRED_MESSAGE = "Tick both boxes to continue: accepting the Terms of Sale, and asking for the item to be added to your account now.";

const OWNERSHIP_UNKNOWN_MESSAGE = "We couldn't check what you already own. Nothing was charged; please try again in a moment.";

/** The gateway's answer within `timeoutMs`, or undefined: never sell without knowing what the account owns. */
const ownedWithin = async (lookup: () => Promise<readonly string[]>, timeoutMs: number): Promise<readonly string[] | undefined> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), timeoutMs); });
  try {
    return await Promise.race([lookup().catch(() => undefined), timeout]);
  } finally {
    clearTimeout(timer);
  }
};

const fail = (code: CosmeticShopErrorCode, message: string): { ok: false; code: CosmeticShopErrorCode; message: string } => ({ ok: false, code, message });

const view = (order: CosmeticOrderRecord): CosmeticOrderView => ({
  orderId: order.orderId, productId: order.productId, state: order.state, amountCents: order.amountCents, createdAt: order.createdAt,
  ...(order.deliveredAt !== undefined ? { deliveredAt: order.deliveredAt } : {}),
  ...(order.state === "awaiting_payment" && order.checkoutUrl ? { checkoutUrl: order.checkoutUrl } : {})
});

export const createCosmeticShopService = (deps: CosmeticShopDeps) => {
  const { orders } = deps;

  /** Writes the confirmation; the reconciler sends it, then hands the cosmetic over. Safe to repeat. */
  const writeConfirmation = (order: CosmeticOrderRecord, paidAt: number): void => {
    const product = sellableCosmeticProduct(order.productId);
    if (!product) return;
    deps.outbox.enqueue({
      emailKey: cosmeticConfirmationKey(order.orderId), kind: "cosmetic_confirmation", accountUid: order.accountUid, attachTermsVersion: order.consent.termsVersion,
      ...cosmeticConfirmationEmail(deps.appUrl, { orderId: order.orderId, product, amountCents: order.amountCents, currency: order.currency, paidAt, consent: order.consent })
    }, deps.now());
  };

  /** Marks an order paid and writes its confirmation; refunds money that arrived for an order already closed. */
  const markPaid = async (order: CosmeticOrderRecord, paymentRef: string | undefined): Promise<boolean> => {
    const now = deps.now();
    if (orders.transition(order.orderId, ["awaiting_payment"], { state: "paid", paidAt: now, attempts: 0, nextAttemptAt: null, lastError: null }, now)) {
      writeConfirmation(order, now);
      return true;
    }
    if (order.state === "cancelled") {
      const ref = paymentRef ?? order.paymentRef;
      // Thrown on, so the provider redelivers the event and the refund is tried again.
      if (!ref) throw new Error(`cosmetic order ${order.orderId} was paid after it closed and has no payment to refund`);
      await deps.payment.refund(ref);
      deps.alert("cosmetic_payment_unknown", { cosmeticOrderId: order.orderId, kind: "paid_while_cancelled_refunded" });
    }
    return false;
  };

  /** The answer when the account's live order for the product rules out a new one, or undefined to go on (no order, or an open checkout to price again). */
  const blockingOrderAnswer = (existing: CosmeticOrderRecord | undefined): CosmeticShopResult<{ order: CosmeticOrderView }> | undefined => {
    // A bought item cannot be bought again (Terms 7a).
    if (existing && existing.state !== "awaiting_payment") return fail("ALREADY_OWNED", "You already own this.");
    // A press while the first one's checkout is still being made.
    if (existing && !existing.checkoutUrl) return fail("PAYMENT_UNAVAILABLE", "Payment is being started. Try again in a moment.");
    return undefined;
  };

  return {
    async createOrder(account: HostingAccount, productId: unknown, consent: unknown): Promise<CosmeticShopResult<{ order: CosmeticOrderView }>> {
      if (!deps.salesOpen()) return fail("SALES_CLOSED", "The shop is not open right now.");
      if (account.isGuest) return fail("ACCOUNT_REQUIRED", "Sign in with an account to buy from the shop.");
      if (!account.emailVerified) return fail("EMAIL_NOT_VERIFIED", "Verify your email address to buy from the shop.");
      const product = sellableCosmeticProduct(productId);
      if (!product) return fail("NOT_FOUND", "No such item.");
      if (deps.hosting.hasOpenDispute(account.uid)) return fail("PURCHASES_PAUSED", PURCHASES_PAUSED_MESSAGE);
      const checked = checkCosmeticConsent(consent);
      if (checked === "missing") return fail("CONSENT_REQUIRED", CONSENT_REQUIRED_MESSAGE);
      if (checked === "outdated") return fail("TERMS_OUTDATED", TERMS_OUTDATED_MESSAGE);
      const before = blockingOrderAnswer(orders.liveOrderFor(account.uid, product.id));
      if (before) return before;
      // Owned however it came, a waystation find included: nothing to sell. A set charges only its missing pieces.
      const owned = await ownedWithin(() => deps.ownedCosmetics(account.uid), deps.ownershipTimeoutMs ?? OWNERSHIP_LOOKUP_TIMEOUT_MS);
      if (!owned) {
        deps.alert("cosmetic_ownership_unknown", { productId: product.id });
        return fail("PAYMENT_UNAVAILABLE", OWNERSHIP_UNKNOWN_MESSAGE);
      }
      // Read again: another press may have made the order while this one waited for the gateway.
      const existing = orders.liveOrderFor(account.uid, product.id);
      const after = blockingOrderAnswer(existing);
      if (after) return after;
      const price = priceCosmeticOrder(product, owned, orders.listForAccount(account.uid));
      if (price.kind === "overlapping_checkout") {
        return fail("PAYMENT_UNAVAILABLE", `Your open checkout for ${price.productName} includes part of this. Finish or close that payment first; nothing was charged.`);
      }
      // A second press of Buy gets the same checkout back, unless what the account owns changed since it was made.
      if (existing && price.kind === "price" && price.amountCents === existing.amountCents) return { ok: true, order: view(existing) };
      // Its price is out of date (a piece was found meanwhile): close it. Money that still arrives for it is refunded (markPaid).
      if (existing && !orders.transition(existing.orderId, ["awaiting_payment"], { state: "cancelled", lastError: "repriced: ownership changed" }, deps.now())) {
        return fail("PAYMENT_UNAVAILABLE", "Payment is being updated. Try again in a moment.");
      }
      if (price.kind === "owned") return fail("ALREADY_OWNED", "You already own this.");
      const amountCents = price.amountCents;

      const now = deps.now();
      const orderId = `c-${deps.newId(12)}`;
      orders.insert({
        orderId, accountUid: account.uid, productId: product.id, state: "awaiting_payment", amountCents, currency: "usd",
        consent: { at: now, termsVersion: HOSTED_SECTOR_TERMS_VERSION, text: `${COSMETIC_CONSENT_TERMS}\n${COSMETIC_CONSENT_DELIVER_NOW}` },
        createdAt: now, updatedAt: now, attempts: 0
      });
      try {
        const checkout = await deps.payment.createCheckout({ orderId, accountUid: account.uid, product, amountCents, createdAt: now });
        orders.transition(orderId, ["awaiting_payment"], { paymentRef: checkout.paymentRef, checkoutUrl: checkout.checkoutUrl }, deps.now());
      } catch (error) {
        orders.transition(orderId, ["awaiting_payment"], { state: "cancelled", lastError: error instanceof Error ? error.message : String(error) }, deps.now());
        return fail("PAYMENT_UNAVAILABLE", "Payment could not be started. Nothing was charged; please try again.");
      }
      deps.rememberAddress?.(account);
      const order = orders.get(orderId);
      if (!order) throw new Error(`cosmetic order ${orderId} vanished after insert`);
      return { ok: true, order: view(order) };
    },

    /** The account's orders, newest first. */
    listOrders: (account: HostingAccount): CosmeticOrderView[] => orders.listForAccount(account.uid).map(view),

    /** Applies a verified payment event. Safe to repeat: every change is guarded by the state it expects. */
    async handlePaymentEvent(event: CosmeticPaymentEvent): Promise<{ applied: boolean }> {
      if (deps.hosting.hasPaymentEvent(event.eventId)) return { applied: false };
      const now = deps.now();
      const order = orders.get(event.cosmeticOrderId);
      let applied = false;
      if (!order) {
        deps.alert("cosmetic_payment_unknown", { cosmeticOrderId: event.cosmeticOrderId, kind: event.kind });
      } else if (event.kind === "paid") {
        applied = await markPaid(order, event.paymentRef);
      } else if (event.kind === "expired") {
        applied = orders.transition(order.orderId, ["awaiting_payment"], { state: "cancelled" }, now);
      } else if (event.kind === "refunded" && !event.fullRefund) {
        deps.alert("partial_refund", { cosmeticOrderId: order.orderId, state: order.state });
      } else if (event.kind === "refunded") {
        // Refunded in full: the cosmetic and any title it gave are taken back (Terms 7a), by the reconciler.
        applied = orders.transition(order.orderId, ["awaiting_payment", "paid", "delivered"], { state: "refunded", attempts: 0, nextAttemptAt: null }, now);
      } else if (event.kind === "disputed") {
        applied = deps.hosting.openDispute({ disputeId: event.disputeId, accountUid: order.accountUid, sectorId: `cosmetic:${order.orderId}`, openedAt: now });
        deps.alert("payment_dispute", { cosmeticOrderId: order.orderId, state: order.state });
      } else if (event.kind === "dispute_closed") {
        applied = deps.hosting.closeDispute(event.disputeId, now);
        if (event.lost) orders.transition(order.orderId, ["paid", "delivered"], { state: "revoked", attempts: 0, nextAttemptAt: null }, now);
        deps.alert("payment_dispute_closed", { cosmeticOrderId: order.orderId, lost: event.lost ? 1 : 0 });
      }
      deps.hosting.recordPaymentEvent(event.eventId, now);
      return { applied };
    },

    /** For the reconciler: an order whose webhook was missed is settled by asking the provider. */
    markPaid,
    writeConfirmation
  };
};

export type CosmeticShopService = ReturnType<typeof createCosmeticShopService>;
