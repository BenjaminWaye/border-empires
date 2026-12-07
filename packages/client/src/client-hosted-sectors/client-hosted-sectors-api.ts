// Calls to the hosting service (apps/sector-control), which lists the hosted
// sectors an account belongs to and hands out the ticket needed to enter one.
// Always the main API origin, never a sector's own server.
import type { CosmeticPurchaseConsent, HostedSectorConsent, HostedSectorMapSize, HostedSectorMapStyle } from "@border-empires/shared";

import { rallyApiOrigin } from "../client-rally-links/client-rally-links.js";
import { parseHostedSectorResults, type HostedSectorResults } from "./client-hosted-sector-results.js";

export type HostedSectorState = "awaiting_payment" | "funding" | "creating" | "open" | "ended" | "deleted" | "cancelled" | "refunded";

/** A sector friends pay for together (split funding). Amounts in US cents. */
export type HostedSectorFunding = {
  targetCents: number;
  pledgedCents: number;
  pendingCents: number;
  deadline: number;
  minimumCents: number;
  yourCents: number;
  /** This account's unfinished payment, to resume it. */
  yourCheckoutUrl?: string;
};

export type HostedSectorSummary = {
  sectorId: string;
  state: HostedSectorState;
  role: "host" | "member";
  options: { mapStyle: HostedSectorMapStyle; mapSize: HostedSectorMapSize };
  members: number;
  humanPlaces: number;
  delayed: boolean;
  /** Only for the host, only while payment is outstanding. */
  checkoutUrl?: string;
  /** Only while the sector is being split-funded. */
  funding?: HostedSectorFunding;
  /** True while this account can withdraw from what it paid for here. */
  canWithdraw?: boolean;
  /** Once the contest's results are saved. */
  results?: HostedSectorResults;
};

export type HostedWithdrawalQuote = { purchaseKey: string; paidCents: number; daysOpen: number; deductionCents: number; refundCents: number; deadline: number };

export type HostedSectorTicket = { ticket: string; expiresAt: number; wsUrl: string };

export type HostingApiFailure = { ok: false; code: string; message: string };
export type HostingApiResult<T> = ({ ok: true } & T) | HostingApiFailure;

export type HostingApiDeps = {
  /** The main gateway's WebSocket URL; the API origin is derived from it. */
  wsUrl: string;
  getIdToken: () => Promise<string | undefined>;
  fetchImpl?: typeof fetch;
};

const SECTOR_STATES: readonly string[] = ["awaiting_payment", "funding", "creating", "open", "ended", "deleted", "cancelled", "refunded"];

const parseFunding = (value: unknown): HostedSectorFunding | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  const numbers = ["targetCents", "pledgedCents", "pendingCents", "deadline", "minimumCents", "yourCents"] as const;
  if (!numbers.every((key) => typeof record[key] === "number" && Number.isFinite(record[key]))) return undefined;
  return {
    targetCents: record.targetCents as number, pledgedCents: record.pledgedCents as number, pendingCents: record.pendingCents as number,
    deadline: record.deadline as number, minimumCents: record.minimumCents as number, yourCents: record.yourCents as number,
    ...(typeof record.yourCheckoutUrl === "string" ? { yourCheckoutUrl: record.yourCheckoutUrl } : {})
  };
};

const failure = (body: unknown, fallback: string): HostingApiFailure => {
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  return { ok: false, code: typeof record.code === "string" ? record.code : "UNAVAILABLE", message: typeof record.message === "string" ? record.message : fallback };
};

const parseSector = (value: unknown): HostedSectorSummary | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  const options = record.options as Record<string, unknown> | undefined;
  if (typeof record.sectorId !== "string" || typeof record.state !== "string" || !SECTOR_STATES.includes(record.state)) return undefined;
  if (!options || (options.mapStyle !== "continents" && options.mapStyle !== "islands") || (options.mapSize !== "standard" && options.mapSize !== "small")) return undefined;
  if (typeof record.members !== "number" || typeof record.humanPlaces !== "number") return undefined;
  return {
    sectorId: record.sectorId,
    state: record.state as HostedSectorState,
    role: record.role === "host" ? "host" : "member",
    options: { mapStyle: options.mapStyle, mapSize: options.mapSize },
    members: record.members,
    humanPlaces: record.humanPlaces,
    delayed: record.delayed === true,
    ...(typeof record.checkoutUrl === "string" ? { checkoutUrl: record.checkoutUrl } : {}),
    ...(parseFunding(record.funding) ? { funding: parseFunding(record.funding) as HostedSectorFunding } : {}),
    ...(record.canWithdraw === true ? { canWithdraw: true } : {}),
    ...(parseHostedSectorResults(record.results) ? { results: parseHostedSectorResults(record.results) as HostedSectorResults } : {})
  };
};

export const createHostingApi = (deps: HostingApiDeps) => {
  const fetchImpl = deps.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));

  const call = async (method: "GET" | "POST", path: string, json?: unknown): Promise<{ status: number; body: unknown } | HostingApiFailure> => {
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
      return { ok: false, code: "UNAVAILABLE", message: "Couldn't reach the hosting service. Try again." };
    }
  };

  const okBody = (reply: { status: number; body: unknown }): Record<string, unknown> | undefined => {
    const body = reply.body as Record<string, unknown> | undefined;
    return reply.status === 200 && body && body.ok === true ? body : undefined;
  };

  return {
    async listSectors(): Promise<HostingApiResult<{ sectors: HostedSectorSummary[] }>> {
      const reply = await call("GET", "/hosting/sectors");
      if ("ok" in reply) return reply;
      const body = okBody(reply);
      if (!body || !Array.isArray(body.sectors)) return failure(reply.body, "Couldn't load your sectors.");
      return { ok: true, sectors: body.sectors.map(parseSector).filter((sector): sector is HostedSectorSummary => sector !== undefined) };
    },

    async issueTicket(sectorId: string): Promise<HostingApiResult<HostedSectorTicket>> {
      const reply = await call("POST", `/hosting/sectors/${encodeURIComponent(sectorId)}/ticket`);
      if ("ok" in reply) return reply;
      const body = okBody(reply);
      if (!body || typeof body.ticket !== "string" || typeof body.expiresAt !== "number" || typeof body.wsUrl !== "string") return failure(reply.body, "This sector can't be entered right now.");
      return { ok: true, ticket: body.ticket, expiresAt: body.expiresAt, wsUrl: body.wsUrl };
    },

    /** Starts an order. The reply carries the address of the payment page. */
    async createOrder(options: HostedSectorSummary["options"], consent: HostedSectorConsent): Promise<HostingApiResult<{ sector: HostedSectorSummary }>> {
      const reply = await call("POST", "/hosting/orders", { ...options, consent });
      if ("ok" in reply) return reply;
      const sector = parseSector(okBody(reply)?.sector);
      return sector ? { ok: true, sector } : failure(reply.body, "The order could not be started. Nothing was charged.");
    },

    /** Opens a funding bar instead of paying in full: friends chip in, and the sector starts when it is full. */
    async openFundingBar(options: HostedSectorSummary["options"]): Promise<HostingApiResult<{ sector: HostedSectorSummary }>> {
      const reply = await call("POST", "/hosting/funding-bars", options);
      if ("ok" in reply) return reply;
      const sector = parseSector(okBody(reply)?.sector);
      return sector ? { ok: true, sector } : failure(reply.body, "The funding bar could not be opened.");
    },

    /** Pledges a share. The reply carries the address of the payment page, where the card is only held. */
    async contribute(sectorId: string, amountCents: number, consent: HostedSectorConsent): Promise<HostingApiResult<{ checkoutUrl: string }>> {
      const reply = await call("POST", `/hosting/sectors/${encodeURIComponent(sectorId)}/contributions`, { amountCents, consent });
      if ("ok" in reply) return reply;
      const checkoutUrl = okBody(reply)?.checkoutUrl;
      return typeof checkoutUrl === "string" ? { ok: true, checkoutUrl } : failure(reply.body, "Your share could not be started. Nothing was charged.");
    },

    /** The withdrawal's confirmation step: the amounts, and nothing done. */
    async quoteWithdrawal(sectorId: string): Promise<HostingApiResult<{ quote: HostedWithdrawalQuote }>> {
      const reply = await call("GET", `/hosting/sectors/${encodeURIComponent(sectorId)}/withdrawal`);
      if ("ok" in reply) return reply;
      const quote = okBody(reply)?.quote as Record<string, unknown> | undefined;
      const fields = ["paidCents", "daysOpen", "deductionCents", "refundCents", "deadline"] as const;
      return quote && typeof quote.purchaseKey === "string" && fields.every((field) => typeof quote[field] === "number")
        ? { ok: true, quote: quote as unknown as HostedWithdrawalQuote }
        : failure(reply.body, "Withdrawal is not available right now.");
    },

    /** The confirmed withdrawal. */
    async withdraw(sectorId: string, purchaseKey: string): Promise<HostingApiResult<{ refundCents: number; requestedAt: number; refundPending: boolean }>> {
      const reply = await call("POST", `/hosting/sectors/${encodeURIComponent(sectorId)}/withdrawal`, { confirm: true, purchaseKey });
      if ("ok" in reply) return reply;
      const body = okBody(reply);
      const withdrawal = body?.withdrawal as { refundCents?: unknown; requestedAt?: unknown } | undefined;
      return withdrawal && typeof withdrawal.refundCents === "number" && typeof withdrawal.requestedAt === "number"
        ? { ok: true, refundCents: withdrawal.refundCents, requestedAt: withdrawal.requestedAt, refundPending: body?.refundPending === true }
        : failure(reply.body, "Your withdrawal could not be sent. Nothing was changed; please try again.");
    },

    /** The cosmetics shop (plan 8e): starts a checkout for a product. The reply carries the payment page. */
    async createCosmeticOrder(productId: string, consent: CosmeticPurchaseConsent): Promise<HostingApiResult<{ checkoutUrl: string }>> {
      const reply = await call("POST", "/hosting/cosmetics/orders", { productId, consent });
      if ("ok" in reply) return reply;
      const order = okBody(reply)?.order as { checkoutUrl?: unknown } | undefined;
      return typeof order?.checkoutUrl === "string" ? { ok: true, checkoutUrl: order.checkoutUrl } : failure(reply.body, "The purchase could not be started. Nothing was charged.");
    },

    /** Whether anything is on sale. Public: asked without signing in, so the shop stays hidden while sales are off. */
    async salesOpen(): Promise<boolean> {
      try {
        const response = await fetchImpl(`${rallyApiOrigin(deps.wsUrl)}/hosting/health`, { method: "GET" });
        const body = (await response.json().catch(() => undefined)) as { salesEnabled?: unknown } | undefined;
        return response.status === 200 && body?.salesEnabled === true;
      } catch {
        return false;
      }
    },

    async createInvite(sectorId: string): Promise<HostingApiResult<{ code: string }>> {
      const reply = await call("POST", `/hosting/sectors/${encodeURIComponent(sectorId)}/invites`);
      if ("ok" in reply) return reply;
      const invite = okBody(reply)?.invite as { code?: unknown } | undefined;
      return invite && typeof invite.code === "string" ? { ok: true, code: invite.code } : failure(reply.body, "An invite link could not be made.");
    },

    async acceptInvite(code: string): Promise<HostingApiResult<{ sector: HostedSectorSummary }>> {
      const reply = await call("POST", `/hosting/invites/${encodeURIComponent(code)}/accept`);
      if ("ok" in reply) return reply;
      const sector = parseSector(okBody(reply)?.sector);
      return sector ? { ok: true, sector } : failure(reply.body, "This invite link is no longer valid.");
    }
  };
};

export type HostingApi = ReturnType<typeof createHostingApi>;
