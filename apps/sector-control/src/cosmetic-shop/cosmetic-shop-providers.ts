// The two outside systems a cosmetic purchase depends on, as interfaces so the
// order logic can be tested without money or a game server: the payment
// provider (Stripe Checkout) and the game gateway that keeps who owns what
// (apps/realtime-gateway/src/account-cosmetics).
import type { CosmeticProduct } from "@border-empires/shared";

import type { CheckoutStatus } from "../providers/providers.js";

export interface CosmeticPaymentProvider {
  /** Must be safe to repeat for the same order id (one checkout per order). */
  createCheckout(input: { orderId: string; accountUid: string; product: CosmeticProduct; createdAt: number }): Promise<{ paymentRef: string; checkoutUrl: string }>;
  /** Asked when a webhook may have been missed. */
  getCheckoutStatus(paymentRef: string): Promise<CheckoutStatus>;
  /** Refunds the whole payment. Safe to repeat. */
  refund(paymentRef: string): Promise<void>;
}

export interface CosmeticGrantGateway {
  /** Hands over everything the product includes. Idempotent; throws when the gateway did not confirm. */
  grantProduct(accountUid: string, productId: string, grantRef: string): Promise<void>;
  /** Takes one cosmetic back. Idempotent; throws when the gateway did not confirm. */
  revoke(accountUid: string, cosmeticId: string): Promise<void>;
}

type GatewayFetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; json: () => Promise<unknown> }>;

/**
 * Calls the gateway's operator routes (account-cosmetics-admin-routes.ts) with
 * its ADMIN_API_TOKEN. The gateway's player id for a signed-in account is its
 * Firebase uid, the same id the hosting service knows the buyer by.
 */
export const createGatewayCosmeticGrants = (deps: { gatewayUrl: string; adminToken: string; fetchImpl?: GatewayFetch }): CosmeticGrantGateway => {
  const base = deps.gatewayUrl.replace(/\/+$/, "");
  const fetchImpl: GatewayFetch = deps.fetchImpl ?? ((url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(10_000) }));
  const post = async (path: string, body: Record<string, string>): Promise<void> => {
    const response = await fetchImpl(`${base}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${deps.adminToken}`, "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    const parsed = (await response.json().catch(() => ({}))) as { ok?: unknown; error?: unknown };
    if (response.status !== 200 || parsed.ok !== true) throw new Error(`gateway ${path} answered ${response.status}${typeof parsed.error === "string" ? `: ${parsed.error}` : ""}`);
  };
  return {
    grantProduct: (accountUid, productId, grantRef) => post("/admin/cosmetics/grant-product", { playerId: accountUid, productId, grantRef }),
    revoke: (accountUid, cosmeticId) => post("/admin/cosmetics/revoke", { playerId: accountUid, cosmeticId })
  };
};
