// The two outside systems a cosmetic purchase depends on, as interfaces so the
// order logic can be tested without money or a game server: the payment
// provider (Stripe Checkout) and the game gateway that keeps who owns what
// (apps/realtime-gateway/src/account-cosmetics).
import {
  HOSTED_COSMETIC_GRANT_AUDIENCE,
  HOSTED_COSMETIC_GRANT_PATH,
  HOSTED_COSMETIC_OWNERSHIP_AUDIENCE,
  HOSTED_COSMETIC_OWNERSHIP_PATH,
  HOSTED_SECTOR_TICKET_ALGORITHM,
  HOSTED_SECTOR_TICKET_ISSUER,
  parseCosmeticOwnershipAnswer,
  type CosmeticGrantInstruction,
  type CosmeticProduct
} from "@border-empires/shared";
import { importPKCS8, SignJWT } from "jose";

import type { CheckoutStatus } from "../providers/providers.js";

export interface CosmeticPaymentProvider {
  /**
   * Must be safe to repeat for the same order id (one checkout per order).
   * `amountCents` is what the order costs this account (a set charges only
   * its missing pieces) and is what the buyer pays, never the catalogue price.
   */
  createCheckout(input: { orderId: string; accountUid: string; product: CosmeticProduct; amountCents: number; createdAt: number }): Promise<{ paymentRef: string; checkoutUrl: string }>;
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
  /** What the account owns on the gateway, however it got it. Read-only; throws when the gateway did not answer. */
  listOwned(accountUid: string): Promise<readonly string[]>;
}

/** Ten minutes: the gateway accepts an instruction for at most an hour, and a new one is signed on every try. */
const INSTRUCTION_TTL_SECONDS = 600;

/** One minute: a question is asked once, right before an order, and never stored. */
const OWNERSHIP_QUERY_TTL_SECONDS = 60;

/** How long the shop waits for the gateway's answer before refusing the order (nothing is charged). */
export const OWNERSHIP_LOOKUP_TIMEOUT_MS = 5_000;

const createTicketSigner = (privateKeyPem: string, now: () => number) => {
  const key = importPKCS8(privateKeyPem, HOSTED_SECTOR_TICKET_ALGORITHM);
  key.catch(() => undefined);
  return async (claims: Record<string, unknown>, audience: string, ttlSeconds: number): Promise<string> => {
    const issuedAt = Math.floor(now() / 1000);
    return new SignJWT(claims)
      .setProtectedHeader({ alg: HOSTED_SECTOR_TICKET_ALGORITHM })
      .setIssuer(HOSTED_SECTOR_TICKET_ISSUER)
      .setAudience(audience)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + ttlSeconds)
      .sign(await key);
  };
};

/** Signs instructions with the ticket key; the main gateway checks them with HOSTED_GALAXY_CREDIT_PUBLIC_KEY. */
export const createCosmeticGrantSigner = (privateKeyPem: string, now: () => number) => {
  const sign = createTicketSigner(privateKeyPem, now);
  return (instruction: CosmeticGrantInstruction): Promise<string> => sign({ instruction }, HOSTED_COSMETIC_GRANT_AUDIENCE, INSTRUCTION_TTL_SECONDS);
};

/** Signs "what does this account own?" with the same key, under its own audience (realtime-gateway hosted-cosmetic-ownership-route.ts). */
export const createCosmeticOwnershipSigner = (privateKeyPem: string, now: () => number) => {
  const sign = createTicketSigner(privateKeyPem, now);
  return (accountUid: string): Promise<string> => sign({ query: { accountUid } }, HOSTED_COSMETIC_OWNERSHIP_AUDIENCE, OWNERSHIP_QUERY_TTL_SECONDS);
};

type GatewayFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; timeoutMs: number }
) => Promise<{ status: number; json: () => Promise<unknown> }>;

/**
 * Posts signed instructions to the main gateway's POST /cosmetic-grants
 * (realtime-gateway account-cosmetics/hosted-cosmetic-grant-route.ts), and
 * signed ownership questions to its POST /cosmetic-ownership. The buyer is
 * named by uid; the gateway finds its own player id for it.
 */
export const createGatewayCosmeticGrants = (deps: {
  gatewayUrl: string;
  sign: (instruction: CosmeticGrantInstruction) => Promise<string>;
  signOwnership: (accountUid: string) => Promise<string>;
  fetchImpl?: GatewayFetch;
}): CosmeticGrantGateway => {
  const base = deps.gatewayUrl.replace(/\/+$/, "");
  const url = `${base}${HOSTED_COSMETIC_GRANT_PATH}`;
  const fetchImpl: GatewayFetch = deps.fetchImpl
    ?? ((target, { timeoutMs, ...init }) => fetch(target, { ...init, signal: AbortSignal.timeout(timeoutMs), redirect: "error" }));
  const send = async (instruction: CosmeticGrantInstruction): Promise<void> => {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ instruction: await deps.sign(instruction) }),
      timeoutMs: 10_000
    });
    const parsed = (await response.json().catch(() => ({}))) as { ok?: unknown; error?: unknown };
    if (response.status !== 200 || parsed.ok !== true) {
      throw new Error(`gateway ${instruction.action} answered ${response.status}${typeof parsed.error === "string" ? `: ${parsed.error}` : ""}`);
    }
  };
  return {
    grantProduct: (accountUid, productId, grantRef) => send({ action: "grant", accountUid, productId, grantRef }),
    revokeProduct: (accountUid, productId, grantRef) => send({ action: "revoke", accountUid, productId, grantRef }),
    async listOwned(accountUid) {
      const response = await fetchImpl(`${base}${HOSTED_COSMETIC_OWNERSHIP_PATH}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: await deps.signOwnership(accountUid) }),
        timeoutMs: OWNERSHIP_LOOKUP_TIMEOUT_MS
      });
      const owned = response.status === 200 ? parseCosmeticOwnershipAnswer(await response.json().catch(() => undefined)) : undefined;
      if (!owned) throw new Error(`gateway ownership lookup answered ${response.status}`);
      return owned;
    }
  };
};
