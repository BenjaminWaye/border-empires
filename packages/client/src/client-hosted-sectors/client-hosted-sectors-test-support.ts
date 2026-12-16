// Shared by the hosted-sectors panel tests: a fake hosting API, storage and summaries.
import { vi } from "vitest";
import type { HostedSectorSummary, HostedSectorTicket, HostedWithdrawalQuote, HostingApiResult, HostingSubscriptionStatus } from "./client-hosted-sectors-api.js";
import type { HostedSectorsPanelDeps } from "./client-hosted-sectors-panel.js";

export const sector = (overrides: Partial<HostedSectorSummary> = {}): HostedSectorSummary => ({
  sectorId: "s-abc", state: "open", role: "member", options: { mapStyle: "continents", mapSize: "standard" }, members: 3, humanPlaces: 40, delayed: false, visibility: "private", ...overrides
});

export const memoryStorage = () => {
  const values = new Map<string, string>();
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
};

export const makeDeps = (overrides: Partial<HostedSectorsPanelDeps> = {}) => {
  const storage = memoryStorage();
  const api = {
    listSectors: vi.fn(async (): Promise<HostingApiResult<{ sectors: HostedSectorSummary[] }>> => ({ ok: true, sectors: [sector()] })),
    issueTicket: vi.fn(async (_sectorId: string): Promise<HostingApiResult<HostedSectorTicket>> => ({ ok: true, ticket: "t-1", expiresAt: 99, wsUrl: "wss://s-abc.borderempires-sectors.com/ws" })),
    acceptInvite: vi.fn(async (_code: string): Promise<HostingApiResult<{ sector: HostedSectorSummary }>> => ({ ok: true, sector: sector() })),
    createOrder: vi.fn(async (_options: HostedSectorSummary["options"], _consent: unknown, _visibility: string): Promise<HostingApiResult<{ sector: HostedSectorSummary }>> => ({ ok: true, sector: sector({ state: "awaiting_payment", role: "host", checkoutUrl: "https://checkout.stripe.com/c/pay/abc" }) })),
    createInvite: vi.fn(async (_sectorId: string): Promise<HostingApiResult<{ code: string }>> => ({ ok: true, code: "invite1" })),
    openFundingBar: vi.fn(async (_options: HostedSectorSummary["options"], _visibility: string): Promise<HostingApiResult<{ sector: HostedSectorSummary }>> => ({ ok: true, sector: sector({ state: "funding", role: "host" }) })),
    contribute: vi.fn(async (_sectorId: string, _amountCents: number, _consent: unknown): Promise<HostingApiResult<{ checkoutUrl: string }>> => ({ ok: true, checkoutUrl: "https://checkout.stripe.com/c/pay/share1" })),
    quoteWithdrawal: vi.fn(async (_sectorId: string): Promise<HostingApiResult<{ quote: HostedWithdrawalQuote }>> => ({ ok: true, quote: { purchaseKey: "s-abc", paidCents: 2000, daysOpen: 3, deductionCents: 200, refundCents: 1800, deadline: 0 } })),
    withdraw: vi.fn(async (_sectorId: string, _purchaseKey: string): Promise<HostingApiResult<{ refundCents: number; requestedAt: number; refundPending: boolean }>> => ({ ok: true, refundCents: 1800, requestedAt: Date.UTC(2026, 10, 26, 12), refundPending: false })),
    getSubscription: vi.fn(async (): Promise<HostingApiResult<{ status: HostingSubscriptionStatus }>> => ({ ok: true, status: { enabled: false, active: false, hostingFull: false } })),
    startSubscription: vi.fn(async (_consent: unknown): Promise<HostingApiResult<{ checkoutUrl: string }>> => ({ ok: true, checkoutUrl: "https://checkout.stripe.com/c/pay/sub1" })),
    openSubscriptionPortal: vi.fn(async (): Promise<HostingApiResult<{ portalUrl: string }>> => ({ ok: true, portalUrl: "https://billing.stripe.com/p/session/abc" }))
  };
  const navigate = vi.fn();
  const deps: HostedSectorsPanelDeps = { api, isSignedIn: () => true, navigate, storage, pageIsLocal: false, shareOrigin: "https://play.borderempires.com", refreshMs: 0, ...overrides };
  return { deps, api, navigate, storage };
};

export const flush = async (): Promise<void> => { await new Promise((resolve) => setTimeout(resolve, 0)); };
