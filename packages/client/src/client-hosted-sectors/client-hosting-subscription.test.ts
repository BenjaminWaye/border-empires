// @vitest-environment happy-dom
// The hosting subscription in "My sectors" (docs/hosting-subscriptions-plan.md, owner 2026-12-08).
import { afterEach, describe, expect, it, vi } from "vitest";

import type { HostedSectorSummary, HostingApiResult, HostingSubscriptionStatus } from "./client-hosted-sectors-api.js";
import { createHostedSectorsPanel, type HostedSectorsPanelDeps } from "./client-hosted-sectors-panel.js";
import { rememberPendingInvite, subscriptionBlockHtml, subscriptionReturnNotice, takePendingInvite } from "./client-hosting-subscription.js";

vi.mock("./client-hosted-sectors.css", () => ({}));

const sector = (overrides: Partial<HostedSectorSummary> = {}): HostedSectorSummary => ({
  sectorId: "s-abc", state: "open", role: "member", options: { mapStyle: "continents", mapSize: "standard" }, members: 3, humanPlaces: 40, delayed: false, visibility: "private", ...overrides
});

const memoryStorage = () => {
  const values = new Map<string, string>();
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
};

const makeDeps = (status: HostingSubscriptionStatus) => {
  const fail = async (): Promise<HostingApiResult<never>> => ({ ok: false, code: "UNUSED", message: "unused" });
  const api = {
    listSectors: vi.fn(async (): Promise<HostingApiResult<{ sectors: HostedSectorSummary[] }>> => ({ ok: true, sectors: [] })),
    getSubscription: vi.fn(async (): Promise<HostingApiResult<{ status: HostingSubscriptionStatus }>> => ({ ok: true, status })),
    startSubscription: vi.fn(async (_consent: unknown): Promise<HostingApiResult<{ checkoutUrl: string }>> => ({ ok: true, checkoutUrl: "https://checkout.stripe.com/c/pay/sub1" })),
    openSubscriptionPortal: vi.fn(async (): Promise<HostingApiResult<{ portalUrl: string }>> => ({ ok: true, portalUrl: "https://billing.stripe.com/p/session/abc" })),
    createOrder: vi.fn(async (_options: HostedSectorSummary["options"], _consent: unknown, _visibility: string): Promise<HostingApiResult<{ sector: HostedSectorSummary }>> => ({ ok: true, sector: sector({ state: "creating", role: "host" }) })),
    acceptInvite: vi.fn(async (_code: string): Promise<HostingApiResult<{ sector: HostedSectorSummary }>> => ({ ok: false, code: "SUBSCRIPTION_REQUIRED", message: "Subscribe to play in hosted sectors." })),
    issueTicket: fail, createInvite: fail, openFundingBar: fail, contribute: fail, quoteWithdrawal: fail, withdraw: fail
  };
  const navigate = vi.fn();
  const storage = memoryStorage();
  const deps: HostedSectorsPanelDeps = { api, isSignedIn: () => true, navigate, storage, pageIsLocal: false, shareOrigin: "https://play.borderempires.com", refreshMs: 0 };
  return { deps, api, navigate, storage };
};

const flush = async (): Promise<void> => { await new Promise((resolve) => setTimeout(resolve, 0)); };
const click = (selector: string): void => document.querySelector<HTMLElement>(selector)?.click();
const tick = (): void => {
  document.querySelectorAll<HTMLInputElement>('[data-hosting-subscription] input[type="checkbox"]').forEach((box) => { box.checked = true; });
};

afterEach(() => { document.body.innerHTML = ""; });

describe("the subscription line", () => {
  it("is absent while the service still sells one-time sectors", () => {
    expect(subscriptionBlockHtml(undefined)).toBe("");
    expect(subscriptionBlockHtml({ enabled: false, active: false, hostingFull: false })).toBe("");
  });

  it("offers Subscribe without one, and Manage with one", () => {
    expect(subscriptionBlockHtml({ enabled: true, active: false, hostingFull: false })).toContain("data-hosting-subscription-start");
    const active = subscriptionBlockHtml({ enabled: true, active: true, renewsAt: Date.UTC(2027, 0, 12), hostingFull: true });
    expect(active).toContain("data-hosting-subscription-manage");
    expect(active).toContain("Renews");
    expect(active).toContain("Every hosting slot is in use");
    expect(subscriptionBlockHtml({ enabled: true, active: true, cancelsAt: Date.UTC(2027, 0, 12), hostingFull: false })).toContain("Ends");
  });
});

describe("My sectors with subscriptions", () => {
  it("asks for a subscription before hosting, and subscribes only with both boxes ticked", async () => {
    const h = makeDeps({ enabled: true, active: false, hostingFull: false });
    await createHostedSectorsPanel(h.deps).openList();
    expect(document.querySelector("[data-hosted-sector-host]")).toBeNull();
    click("[data-hosting-subscription-start]");
    await flush();
    expect(h.api.startSubscription).not.toHaveBeenCalled();
    expect(document.querySelector("[data-hosted-sectors-error]")?.textContent).toContain("Tick both boxes");
    tick();
    click("[data-hosting-subscription-start]");
    await flush();
    expect(h.navigate).toHaveBeenCalledWith("https://checkout.stripe.com/c/pay/sub1");
  });

  it("sends a Sector Map star to the subscription first when there is none", async () => {
    const h = makeDeps({ enabled: true, active: false, hostingFull: false });
    await createHostedSectorsPanel(h.deps).openHostForm(412);
    await flush();
    expect(document.querySelector("[data-hosted-sector-form]")).toBeNull();
    expect(document.querySelector("[data-hosting-subscription-start]")).not.toBeNull();
  });

  it("hosts without a payment page for a subscriber", async () => {
    const h = makeDeps({ enabled: true, active: true, hostingFull: false });
    await createHostedSectorsPanel(h.deps).openList();
    click("[data-hosted-sector-host]");
    const form = document.querySelector<HTMLFormElement>("[data-hosted-sector-form]");
    expect(form?.querySelector('input[name="payMode"]')).toBeNull();
    expect(form?.querySelector('button[type="submit"]')?.textContent).toBe("Host");
    form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await flush();
    expect(h.api.createOrder).toHaveBeenCalledTimes(1);
    expect(h.navigate).not.toHaveBeenCalled();
    expect(document.querySelector(".hosted-sector-notice")?.textContent).toContain("5 players");
  });

  it("offers no hosting, and no old payment form, when the subscription cannot be read", async () => {
    const h = makeDeps({ enabled: true, active: true, hostingFull: false });
    h.api.getSubscription.mockImplementation(async () => ({ ok: false, code: "NETWORK", message: "offline" }));
    const panel = createHostedSectorsPanel(h.deps);
    await panel.openList();
    expect(document.querySelector("[data-hosted-sector-host]")).toBeNull();
    expect(document.body.textContent).toContain("Couldn't load your subscription");
    await panel.openHostForm(412);
    await flush();
    expect(document.querySelector("[data-hosted-sector-form]")).toBeNull();
  });

  it("does not offer hosting while every slot is in use", async () => {
    const h = makeDeps({ enabled: true, active: true, hostingFull: true });
    await createHostedSectorsPanel(h.deps).openList();
    expect(document.querySelector("[data-hosted-sector-host]")).toBeNull();
  });

  it("opens Stripe's page to manage the subscription", async () => {
    const h = makeDeps({ enabled: true, active: true, hostingFull: false });
    await createHostedSectorsPanel(h.deps).openList();
    click("[data-hosting-subscription-manage]");
    await flush();
    expect(h.navigate).toHaveBeenCalledWith("https://billing.stripe.com/p/session/abc");
  });

  it("keeps an invite that needs a subscription, to accept it after subscribing", async () => {
    const h = makeDeps({ enabled: true, active: false, hostingFull: false });
    await createHostedSectorsPanel(h.deps).openInvite("invite1");
    expect(document.querySelector("[data-hosting-subscription-start]")).not.toBeNull();
    expect(takePendingInvite(h.storage)).toBe("invite1");
    expect(takePendingInvite(h.storage)).toBeUndefined();
  });
});

describe("the pending invite", () => {
  it("survives blocked storage", () => {
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => undefined };
    expect(() => rememberPendingInvite(blocked, "x")).not.toThrow();
    expect(takePendingInvite(blocked)).toBeUndefined();
  });
});

describe("Landing in an open sector under subscriptions", () => {
  it("asks for a ticket, which makes the player a member", async () => {
    const h = makeDeps({ enabled: true, active: true, hostingFull: false });
    const ticket = vi.fn(async (_sectorId: string) => ({ ok: false as const, code: "SUBSCRIPTION_REQUIRED", message: "Subscribe to play in hosted sectors." }));
    h.deps.api.issueTicket = ticket;
    expect(await createHostedSectorsPanel(h.deps).enterOpenSector("open-1")).toBe(true);
    expect(ticket).toHaveBeenCalledWith("open-1");
    // Refused: "My sectors" says why, with Subscribe.
    await vi.waitFor(() => expect(document.querySelector(".hosted-sector-notice")?.textContent).toContain("Subscribe to play"));
  });

  it("lands directly in an open sector hosted before subscriptions, whose server takes no ticket", async () => {
    const h = makeDeps({ enabled: true, active: true, hostingFull: false });
    h.deps.api.issueTicket = vi.fn(async (_sectorId: string) => ({ ok: false as const, code: "NOT_MEMBER", message: "You are not a member of this sector." }));
    expect(await createHostedSectorsPanel(h.deps).enterOpenSector("legacy-1")).toBe(false);
    expect(document.querySelector(".hosted-sector-notice")).toBeNull();
  });

  it("leaves landing to the sector's server while subscriptions are off", async () => {
    const h = makeDeps({ enabled: false, active: false, hostingFull: false });
    expect(await createHostedSectorsPanel(h.deps).enterOpenSector("open-1")).toBe(false);
  });
});

describe("coming back from Stripe", () => {
  it("opens My sectors after subscribing, cancelling or managing, and not for other pages", () => {
    expect(subscriptionReturnNotice("subscribed")).toContain("Subscribed");
    expect(subscriptionReturnNotice("subscription-cancelled")).toContain("Nothing was charged");
    expect(subscriptionReturnNotice("subscription")).toBe("");
    expect(subscriptionReturnNotice(null)).toBeUndefined();
  });
});
