// @vitest-environment happy-dom
// Hosting a sector end to end (owner's walkthrough, 2026-12-11): Host picks a star on the Sector Map, the star
// survives subscribing, and the copy says when Enter appears and that every player needs a subscription.
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerSectorMapOpener } from "../client-sector-map/client-sector-map-entry.js";
import { createHostedSectorsPanel, hostedSectorRowHtml } from "./client-hosted-sectors-panel.js";
import { mountHostedSectorsPanel } from "./client-hosted-sectors-mount.js";
import { rememberPendingHost, takePendingHost } from "./client-hosting-subscription.js";
import { hostSectorFormHtml } from "./client-hosted-sector-order.js";
import { flush, makeDeps, memoryStorage, sector } from "./client-hosted-sectors-test-support.js";
import { signedInWithAccount } from "./client-hosted-sector-session.js";

vi.mock("./client-hosted-sectors.css", () => ({}));

const subscribed = { ok: true as const, status: { enabled: true, active: true, hostingFull: false } };

afterEach(() => {
  registerSectorMapOpener(undefined);
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

describe("Host a sector", () => {
  it("opens the Sector Map to pick a star, not the form", async () => {
    // Regression: Host went straight to a form asking for a map type, with no star to pick.
    const opener = vi.fn();
    registerSectorMapOpener(opener);
    const h = makeDeps();
    h.api.getSubscription.mockResolvedValue(subscribed);
    h.api.listSectors.mockResolvedValue({ ok: true, sectors: [] });
    await createHostedSectorsPanel(h.deps).openList();
    document.querySelector<HTMLButtonElement>("[data-hosted-sector-host]")!.click();
    expect(opener).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-hosted-sector-form]")).toBeNull();
    expect(document.querySelector("[data-hosted-sectors-close]")).toBeNull();
  });

  it("falls back to the form when the map cannot show", async () => {
    registerSectorMapOpener((_onClose, _court, onUnavailable) => onUnavailable?.());
    const h = makeDeps();
    h.api.getSubscription.mockResolvedValue(subscribed);
    h.api.listSectors.mockResolvedValue({ ok: true, sectors: [] });
    await createHostedSectorsPanel(h.deps).openList();
    document.querySelector<HTMLButtonElement>("[data-hosted-sector-host]")!.click();
    expect(document.querySelector("[data-hosted-sector-form]")).not.toBeNull();
  });

  it("asks no map type while only one is on sale, and says every player subscribes", () => {
    const host = document.createElement("div");
    host.innerHTML = hostSectorFormHtml(7, true);
    expect(host.textContent).not.toContain("Map type");
    expect(host.querySelector<HTMLInputElement>('input[name="mapStyle"]')?.value).toBe("continents");
    expect(host.textContent).toMatch(/Every player needs their own subscription \(USD 5 a month\)/);
  });
});

describe("Subscribing on the way to hosting", () => {
  it("keeps the picked star, or none, once", () => {
    const storage = memoryStorage();
    rememberPendingHost(storage, 538);
    expect(takePendingHost(storage)).toEqual({ starIndex: 538 });
    expect(takePendingHost(storage)).toBeUndefined();
    rememberPendingHost(storage);
    expect(takePendingHost(storage)).toEqual({});
  });

  it("remembers the star when hosting needs a subscription first", async () => {
    const h = makeDeps();
    h.api.getSubscription.mockResolvedValue({ ok: true, status: { enabled: true, active: false, hostingFull: false } });
    h.api.listSectors.mockResolvedValue({ ok: true, sectors: [] });
    await createHostedSectorsPanel(h.deps).openHostForm(538);
    expect(takePendingHost(h.deps.storage)).toEqual({ starIndex: 538 });
  });

  it("comes back from Stripe to the host form on that star, not the plain list", async () => {
    // Regression: after subscribing the player landed in the Imperial Sector with only the list.
    const h = makeDeps();
    h.api.getSubscription.mockResolvedValue(subscribed);
    h.api.listSectors.mockResolvedValue({ ok: true, sectors: [] });
    rememberPendingHost(h.deps.storage, 538);
    window.history.replaceState(null, "", "/?hosted=subscribed");
    mountHostedSectorsPanel({ ...h.deps, whenAuthReady: async () => undefined });
    await vi.waitFor(() => expect(document.querySelector("[data-hosted-sector-form]")).not.toBeNull());
    expect(document.querySelector<HTMLInputElement>('input[name="starIndex"]')?.value).toBe("538");
    expect(window.location.search).toBe("");
    await flush();
  });
});

describe("Cancelling the subscription checkout", () => {
  it("drops the picked star, so a later subscription does not reopen it", async () => {
    // Regression (review of PR 3270): only a subscribed return took the star, so a cancelled one kept it for later.
    const h = makeDeps();
    h.api.getSubscription.mockResolvedValue(subscribed);
    h.api.listSectors.mockResolvedValue({ ok: true, sectors: [] });
    rememberPendingHost(h.deps.storage, 538);
    window.history.replaceState(null, "", "/?hosted=subscription-cancelled");
    mountHostedSectorsPanel({ ...h.deps, whenAuthReady: async () => undefined });
    await flush();
    expect(takePendingHost(h.deps.storage)).toBeUndefined();
    expect(document.querySelector("[data-hosted-sector-form]")).toBeNull();
  });
});

describe("After hosting", () => {
  it("tells the host when Enter appears while the sector is being prepared", () => {
    const html = hostedSectorRowHtml(sector({ state: "creating", role: "host" }), undefined);
    expect(html).toContain("Enter appears when it opens");
    expect(html).not.toContain("data-hosted-sector-enter");
  });

  it("says next to the invite link that every player needs a subscription", async () => {
    const h = makeDeps();
    h.api.getSubscription.mockResolvedValue(subscribed);
    h.api.listSectors.mockResolvedValue({ ok: true, sectors: [sector({ state: "open", role: "host" })] });
    await createHostedSectorsPanel(h.deps).openList();
    document.querySelector<HTMLButtonElement>("[data-hosted-sector-invite]")!.click();
    await flush();
    const output = document.querySelector<HTMLElement>("[data-hosted-sector-invite-output]")!;
    expect(output.hidden).toBe(false);
    expect(output.textContent).toContain("Each player needs their own subscription (USD 5 a month)");
  });
});

describe("An invite link opened as a guest", () => {
  it("counts a guest as signed out", () => {
    // Regression: a guest counted as signed in, so the invite went to the service and came back a bare error.
    expect(signedInWithAccount({ isAnonymous: true })).toBe(false);
    expect(signedInWithAccount({ isAnonymous: false })).toBe(true);
    expect(signedInWithAccount(null)).toBe(false);
  });

  it("says joining needs an account and a subscription, and which world is behind it", async () => {
    const h = makeDeps({ isSignedIn: () => false });
    await createHostedSectorsPanel(h.deps).openInvite("code-1");
    expect(h.api.acceptInvite).not.toHaveBeenCalled();
    const text = document.querySelector("[data-hosted-sectors-close]")?.closest("section")?.textContent ?? document.body.textContent;
    expect(text).toMatch(/needs an account and a subscription \(USD 5 a month\)/);
    expect(text).toContain("The world behind this is the Imperial Sector");
  });
});
