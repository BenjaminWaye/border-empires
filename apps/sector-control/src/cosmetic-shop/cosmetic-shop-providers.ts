// The two outside systems a cosmetic purchase depends on, as interfaces so the
// order logic can be tested without money or a game server: the payment
// provider (Stripe Checkout) and the game gateway that keeps who owns what
// (apps/realtime-gateway/src/account-cosmetics).
import {
  HOSTED_COSMETIC_GRANT_AUDIENCE,
  HOSTED_COSMETIC_GRANT_PATH,
  HOSTED_SECTOR_TICKET_ALGORITHM,
  HOSTED_SECTOR_TICKET_ISSUER,
  type CosmeticGrantInstruction,
  type CosmeticProduct
} from "@border-empires/shared";
import { importPKCS8, SignJWT } from "jose";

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
  /** Hands over everything the product includes, under the order id. Idempotent; throws when the gateway did not confirm. */
  grantProduct(accountUid: string, productId: string, grantRef: string): Promise<void>;
  /** Takes back what the order granted, and nothing the account owned otherwise. Idempotent; throws when the gateway did not confirm. */
  revokeProduct(accountUid: string, productId: string, grantRef: string): Promise<void>;
}

/** Ten minutes: the gateway accepts an instruction for at most an hour, and a new one is signed on every try. */
const INSTRUCTION_TTL_SECONDS = 600;

/** Signs instructions with the ticket key; the main gateway checks them with HOSTED_GALAXY_CREDIT_PUBLIC_KEY. */
export const createCosmeticGrantSigner = (privateKeyPem: string, now: () => number) => {
  const key = importPKCS8(privateKeyPem, HOSTED_SECTOR_TICKET_ALGORITHM);
  key.catch(() => undefined);
  return async (instruction: CosmeticGrantInstruction): Promise<string> => {
    const issuedAt = Math.floor(now() / 1000);
    return new SignJWT({ instruction })
      .setProtectedHeader({ alg: HOSTED_SECTOR_TICKET_ALGORITHM })
      .setIssuer(HOSTED_SECTOR_TICKET_ISSUER)
      .setAudience(HOSTED_COSMETIC_GRANT_AUDIENCE)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + INSTRUCTION_TTL_SECONDS)
      .sign(await key);
  };
};

type GatewayFetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; json: () => Promise<unknown> }>;

/**
 * Posts signed instructions to the main gateway's POST /cosmetic-grants
 * (realtime-gateway account-cosmetics/hosted-cosmetic-grant-route.ts). The
 * buyer is named by uid; the gateway finds its own player id for it.
 */
export const createGatewayCosmeticGrants = (deps: {
  gatewayUrl: string;
  sign: (instruction: CosmeticGrantInstruction) => Promise<string>;
  fetchImpl?: GatewayFetch;
}): CosmeticGrantGateway => {
  const url = `${deps.gatewayUrl.replace(/\/+$/, "")}${HOSTED_COSMETIC_GRANT_PATH}`;
  const fetchImpl: GatewayFetch = deps.fetchImpl ?? ((target, init) => fetch(target, { ...init, signal: AbortSignal.timeout(10_000), redirect: "error" }));
  const send = async (instruction: CosmeticGrantInstruction): Promise<void> => {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ instruction: await deps.sign(instruction) })
    });
    const parsed = (await response.json().catch(() => ({}))) as { ok?: unknown; error?: unknown };
    if (response.status !== 200 || parsed.ok !== true) {
      throw new Error(`gateway ${instruction.action} answered ${response.status}${typeof parsed.error === "string" ? `: ${parsed.error}` : ""}`);
    }
  };
  return {
    grantProduct: (accountUid, productId, grantRef) => send({ action: "grant", accountUid, productId, grantRef }),
    revokeProduct: (accountUid, productId, grantRef) => send({ action: "revoke", accountUid, productId, grantRef })
  };
};
