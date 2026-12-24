// Calls to the web shop in the hosting service (apps/sector-control,
// cosmetic-shop/). Always the main API origin; payment happens on Stripe's page.
import { COSMETIC_ORDER_STATES, type CosmeticConsent, type CosmeticOrderState } from "@border-empires/shared";

import { rallyApiOrigin } from "../client-rally-links/client-rally-links.js";

/** `amountCents`: what the order charges (a partly owned set costs only its missing pieces). */
export type ShopOrder = { orderId: string; productId: string; state: CosmeticOrderState; amountCents?: number; checkoutUrl?: string };
export type ShopFailure = { ok: false; code: string; message: string };
export type ShopResult<T> = ({ ok: true } & T) | ShopFailure;

export type ShopApiDeps = { wsUrl: string; getIdToken: () => Promise<string | undefined>; fetchImpl?: typeof fetch };

const parseOrder = (value: unknown): ShopOrder | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.orderId !== "string" || typeof record.productId !== "string") return undefined;
  if (typeof record.state !== "string" || !(COSMETIC_ORDER_STATES as readonly string[]).includes(record.state)) return undefined;
  return {
    orderId: record.orderId, productId: record.productId, state: record.state as CosmeticOrderState,
    ...(typeof record.amountCents === "number" && Number.isInteger(record.amountCents) && record.amountCents > 0 ? { amountCents: record.amountCents } : {}),
    ...(typeof record.checkoutUrl === "string" ? { checkoutUrl: record.checkoutUrl } : {})
  };
};

const failure = (body: unknown, fallback: string): ShopFailure => {
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  return { ok: false, code: typeof record.code === "string" ? record.code : "UNAVAILABLE", message: typeof record.message === "string" ? record.message : fallback };
};

export const createShopApi = (deps: ShopApiDeps) => {
  const fetchImpl = deps.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const call = async (method: "GET" | "POST", path: string, json?: unknown): Promise<{ status: number; body: unknown } | ShopFailure> => {
    const token = await deps.getIdToken();
    if (!token) return { ok: false, code: "UNAUTHORIZED", message: "Sign in to continue." };
    try {
      const response = await fetchImpl(`${rallyApiOrigin(deps.wsUrl)}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(json !== undefined ? { "content-type": "application/json" } : {}) },
        ...(json !== undefined ? { body: JSON.stringify(json) } : {})
      });
      return { status: response.status, body: await response.json().catch(() => undefined) };
    } catch {
      return { ok: false, code: "UNAVAILABLE", message: "Couldn't reach the shop. Try again." };
    }
  };

  return {
    async load(): Promise<ShopResult<{ salesOpen: boolean; orders: ShopOrder[] }>> {
      const reply = await call("GET", "/hosting/shop");
      if ("ok" in reply) return reply;
      const body = reply.body as Record<string, unknown> | undefined;
      if (reply.status !== 200 || !body || body.ok !== true || !Array.isArray(body.orders)) return failure(reply.body, "Couldn't load the shop.");
      return { ok: true, salesOpen: body.salesOpen === true, orders: body.orders.map(parseOrder).filter((order): order is ShopOrder => order !== undefined) };
    },

    async buy(productId: string, consent: CosmeticConsent): Promise<ShopResult<{ order: ShopOrder }>> {
      const reply = await call("POST", "/hosting/shop/orders", { productId, consent });
      if ("ok" in reply) return reply;
      const body = reply.body as Record<string, unknown> | undefined;
      const order = body?.ok === true ? parseOrder(body.order) : undefined;
      return order ? { ok: true, order } : failure(reply.body, "Payment could not be started. Nothing was charged.");
    }
  };
};

export type ShopApi = ReturnType<typeof createShopApi>;
