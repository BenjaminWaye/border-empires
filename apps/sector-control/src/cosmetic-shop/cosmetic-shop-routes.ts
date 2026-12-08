// The web shop's HTTP surface, next to the hosting routes under /hosting on
// the API host. Both need a Firebase ID token; the payment itself comes back
// through the shared payment webhook (hosting-routes.ts).
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import type { HostingAccount } from "../hosting-service/hosting-service.js";
import type { CosmeticShopErrorCode, CosmeticShopService } from "./cosmetic-shop-service.js";

const STATUS_BY_CODE: Record<CosmeticShopErrorCode, number> = {
  SALES_CLOSED: 503, ACCOUNT_REQUIRED: 403, EMAIL_NOT_VERIFIED: 403, PURCHASES_PAUSED: 403, NOT_FOUND: 404,
  ALREADY_OWNED: 409, CONSENT_REQUIRED: 400, TERMS_OUTDATED: 409, PAYMENT_UNAVAILABLE: 502
};

export const registerCosmeticShopRoutes = (
  app: FastifyInstance,
  deps: { shop: CosmeticShopService; verifyIdToken: (token: string) => Promise<HostingAccount | undefined>; salesOpen: () => boolean }
): void => {
  const authenticate = async (request: FastifyRequest, reply: FastifyReply): Promise<HostingAccount | undefined> => {
    const header = typeof request.headers.authorization === "string" ? request.headers.authorization : "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    const account = token ? await deps.verifyIdToken(token) : undefined;
    if (!account) void reply.code(401).send({ ok: false, code: "UNAUTHORIZED", message: "Sign in to continue." });
    return account;
  };

  /** Whether Buy can work, and this account's orders (so the shop can say "Owned"). */
  app.get("/hosting/shop", async (request, reply) => {
    const account = await authenticate(request, reply);
    if (!account) return reply;
    return { ok: true, salesOpen: deps.salesOpen(), orders: deps.shop.listOrders(account) };
  });

  app.post("/hosting/shop/orders", async (request, reply) => {
    const account = await authenticate(request, reply);
    if (!account) return reply;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const result = await deps.shop.createOrder(account, body.productId, body.consent);
    if (!result.ok) void reply.code(STATUS_BY_CODE[result.code]);
    return result;
  });
};
