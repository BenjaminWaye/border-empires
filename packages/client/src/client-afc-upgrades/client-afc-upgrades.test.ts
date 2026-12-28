// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { renderAfcUpgradePanels } from "./client-afc-upgrades.js";

describe("single-level AFC upgrade management", () => {
  beforeEach(() => { document.body.innerHTML = '<div id="panel"></div>'; });
  const setup = () => {
    const state = createInitialState();
    state.me = "me"; state.techIds = ["trade"]; state.gold = 40;
    state.domainCatalog = ["first", "second"].map(id => ({
      id, name: id, tier: 1, requiresTechId: "trade", description: "The headquarters coordinates this programme.",
      mods: {}, effects: { settlementSpeedMult: 2 }, requirements: { gold: 40, resources: {}, canResearch: true }
    }));
    state.domainChoices = ["first", "second"];
    const panel = document.getElementById("panel")!;
    const install = vi.fn();
    renderAfcUpgradePanels(state, panel, install);
    return { state, panel, install };
  };
  // Owner 2026-11-21: the scout drone's charges and next refill live in the AFC menu.
  it("shows the scout drone's charges and when the next one comes back", () => {
    const { panel } = setup();
    expect(panel.querySelector(".afc-scout-charges")?.textContent).toBe("Scout drone · 8/8");
  });

  // Fast playtest run 3, pt-techtree: a permanent pick made without seeing what the later tiers offer.
  it("lists the tiers still ahead to read, with nothing there to install", () => {
    const { state, panel, install } = setup();
    state.domainCatalog.push({ ...state.domainCatalog[0]!, id: "third", name: "Oracle Array", tier: 2 });
    renderAfcUpgradePanels(state, panel, install);
    const later = panel.querySelector<HTMLDetailsElement>('[data-afc-upgrade-later="2"]')!;
    expect(later.textContent).toContain("Oracle Array");
    expect(later.querySelector("button")).toBeNull();
    expect(panel.querySelector('[data-afc-upgrade-later="1"]')).toBeNull();
    // Left open, it stays open when the page is redrawn.
    later.open = true;
    state.gold = 0;
    state.domainIds = ["first"];
    state.domainChoices = [];
    renderAfcUpgradePanels(state, panel, install);
    expect(panel.querySelector<HTMLDetailsElement>('[data-afc-upgrade-later="2"]')!.open).toBe(true);
  });

  it("ticks the refill clock without rebuilding the page", () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const { state, panel, install } = setup();
    state.scoutDroneCharges = { max: 8, refillMs: 14_400_000, usedAt: [10_000, 10_000, 10_000] };
    const card = panel.querySelector('[data-afc-upgrade-card="first"]');
    renderAfcUpgradePanels(state, panel, install);
    expect(panel.querySelector(".afc-scout-charges")?.textContent).toBe("Scout drone · 5/8 · +1 in 4h 00m");
    vi.setSystemTime(10_000 + 61_000);
    renderAfcUpgradePanels(state, panel, install);
    expect(panel.querySelector(".afc-scout-charges")?.textContent).toBe("Scout drone · 5/8 · +1 in 3h 59m");
    expect(panel.querySelector('[data-afc-upgrade-card="first"]')).toBe(card);
    vi.useRealTimers();
  });

  // Regression (first-15 r4, pt-optimiser): "+1 in 4h 00m" stood still for minutes; the line was written only
  // when the HUD happened to re-render.
  it("counts the refill clock down on its own between HUD renders", () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const { state, panel, install } = setup();
    state.scoutDroneCharges = { max: 8, refillMs: 14_400_000, usedAt: [10_000] };
    renderAfcUpgradePanels(state, panel, install);
    expect(panel.querySelector(".afc-scout-charges")?.textContent).toBe("Scout drone · 7/8 · +1 in 4h 00m");
    vi.advanceTimersByTime(2 * 60_000);
    expect(panel.querySelector(".afc-scout-charges")?.textContent).toBe("Scout drone · 7/8 · +1 in 3h 58m");
    panel.remove();
    vi.advanceTimersByTime(60_000);
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });

  it("shows inline details without a sub-tab bar or a second screen", () => {
    const { panel, install } = setup();
    expect(panel.querySelector('[role="tablist"]')).toBeNull();
    expect(panel.querySelector(".afc-upgrade-detail")).toBeNull();
    panel.querySelector<HTMLButtonElement>('[data-afc-upgrade-card="first"]')!.click();
    expect(panel.querySelector('[data-afc-upgrade-card="first"]')?.getAttribute("aria-expanded")).toBe("true");
    expect(panel.querySelectorAll(".afc-upgrade-option")).toHaveLength(2);
    expect(panel.querySelector(".afc-upgrade-detail")?.parentElement?.contains(panel.querySelector('[data-afc-upgrade-card="first"]'))).toBe(true);
    expect(install).not.toHaveBeenCalled();
    panel.querySelector<HTMLButtonElement>('[data-domain-unlock="first"]')!.click();
    expect(install).toHaveBeenCalledTimes(1);
    expect(install).toHaveBeenCalledWith("first");
  });
  it("shows current choices directly without tier browsing or a repeated panel title", () => {
    const { panel } = setup();
    for (const root of [panel]) {
      expect(root.querySelector("select, [data-afc-upgrade-step], [role=tablist]")).toBeNull();
      expect(Array.from(root.querySelectorAll("h1, h2, h3")).some(heading => heading.textContent === "AFC Upgrades")).toBe(false);
      expect(root.querySelectorAll(".afc-upgrade-card")).toHaveLength(2);
      expect(root.querySelector(".afc-upgrade-history")).toBeNull();
    }
  });
  it("lists installed upgrades by tier above only the earliest current choices", () => {
    const { state, panel, install } = setup();
    state.domainCatalog.push({ ...state.domainCatalog[0]!, id: "next", tier: 2 },
      { ...state.domainCatalog[0]!, id: "third", tier: 3 }, { ...state.domainCatalog[0]!, id: "last", tier: 4 });
    state.domainCatalog.reverse();
    state.domainIds = ["next", "first"]; state.domainChoices = ["third", "last"];
    renderAfcUpgradePanels(state, panel, install);
    expect(Array.from(panel.querySelectorAll("[data-afc-upgrade-installed]"), row => row.getAttribute("data-afc-upgrade-installed"))).toEqual(["first", "next"]);
    expect(panel.querySelector(".afc-upgrade-history")?.textContent).toContain("Tier I");
    expect(panel.querySelector(".afc-upgrade-history")?.textContent).toContain("Tier II");
    expect(panel.querySelector(".afc-upgrades")?.children[1]).toBe(panel.querySelector(".afc-upgrade-history"));
    expect(Array.from(panel.querySelectorAll("[data-afc-upgrade-card]"), card => card.getAttribute("data-afc-upgrade-card"))).toEqual(["third"]);
  });
  it("automatically advances after server acknowledgement and moves the selection into history", () => {
    const { state, panel, install } = setup();
    state.domainCatalog.push({ ...state.domainCatalog[0]!, id: "next", tier: 2 });
    renderAfcUpgradePanels(state, panel, install);
    panel.querySelector<HTMLButtonElement>('[data-afc-upgrade-card="first"]')!.click();
    const action = panel.querySelector<HTMLButtonElement>('[data-domain-unlock="first"]')!;
    action.focus(); action.click();
    expect(panel.querySelector('[data-afc-upgrade-installed="first"]')).toBeNull();
    state.domainIds = ["first"]; state.domainChoices = ["next"];
    renderAfcUpgradePanels(state, panel, install);
    expect(panel.querySelector('[data-afc-upgrade-installed="first"]')).not.toBeNull();
    expect(panel.querySelector("[data-afc-upgrade-current-tier]")?.getAttribute("data-afc-upgrade-current-tier")).toBe("2");
    expect(panel.querySelector(".afc-upgrade-detail")).toBeNull();
    expect(document.activeElement).toBe(panel.querySelector("[data-afc-upgrade-current-tier]"));
    expect(install).toHaveBeenCalledTimes(1);
  });
  it("shows the next milestone, then puts completion above the installed upgrades", () => {
    const { state, panel, install } = setup();
    state.domainCatalog.push({ ...state.domainCatalog[0]!, id: "next", tier: 2 });
    state.domainIds = ["first"]; state.domainChoices = [];
    renderAfcUpgradePanels(state, panel, install);
    expect(panel.querySelectorAll(".afc-upgrade-card")).toHaveLength(0);
    expect(panel.textContent).toContain("Next: Upgrade II");
    expect(panel.querySelector(".afc-upgrade-summary")?.textContent).toContain("1 of 2 upgrades installed");
    expect(panel.querySelector(".afc-upgrade-ready-count")?.textContent).toBe("None ready");
    panel.querySelector<HTMLElement>("[data-afc-upgrade-current-tier]")!.focus();
    state.domainIds.push("next");
    renderAfcUpgradePanels(state, panel, install);
    const completion = panel.querySelector("[data-afc-upgrade-complete]");
    expect(completion?.textContent).toBe("2 of 2 upgrades installed");
    expect(document.activeElement).toBe(completion);
    expect(panel.querySelector(".afc-upgrades")?.firstElementChild).toBe(completion?.parentElement);
    expect(panel.querySelector(".afc-upgrade-ready-count, .afc-upgrade-current")).toBeNull();
    expect(panel.textContent).not.toContain("Campaign configuration complete");
    expect(panel.querySelectorAll("[data-afc-upgrade-installed]")).toHaveLength(2);
    expect(panel.querySelectorAll(".afc-upgrade-card")).toHaveLength(0);
  });
  it("moves focus to completion after the final installation is confirmed", () => {
    const { state, panel, install } = setup();
    state.domainCatalog.push({ ...state.domainCatalog[0]!, id: "next", tier: 2 });
    state.domainIds = ["first"]; state.domainChoices = ["next"];
    renderAfcUpgradePanels(state, panel, install);
    panel.querySelector<HTMLButtonElement>('[data-afc-upgrade-card="next"]')!.click();
    const action = panel.querySelector<HTMLButtonElement>('[data-domain-unlock="next"]')!;
    action.focus();
    action.click();

    state.pendingDomainUnlockId = "next";
    renderAfcUpgradePanels(state, panel, install);
    expect(document.activeElement).toBe(panel.querySelector('[data-afc-upgrade-card="next"]'));

    state.pendingDomainUnlockId = "";
    state.domainIds.push("next");
    state.domainChoices = [];
    renderAfcUpgradePanels(state, panel, install);
    expect(document.activeElement).toBe(panel.querySelector("[data-afc-upgrade-complete]"));
    expect(install).toHaveBeenCalledTimes(1);
    expect(install).toHaveBeenCalledWith("next");
  });
  it("keeps delegation and selection through live HUD rerenders, without launching an overlay", () => {
    const { state, panel, install } = setup();
    panel.querySelector<HTMLButtonElement>('[data-afc-upgrade-card="first"]')!.click();
    const mountedDetail = panel.querySelector(".afc-upgrade-detail");
    renderAfcUpgradePanels(state, panel, install);
    expect(panel.querySelector(".afc-upgrade-detail")).toBe(mountedDetail);
    expect(state.domainDetailOpen).toBe(false);
    panel.querySelector<HTMLButtonElement>('[data-domain-unlock="first"]')!.click();
    expect(install).toHaveBeenCalledWith("first");
    state.pendingDomainUnlockId = "first";
    renderAfcUpgradePanels(state, panel, install);
    expect(panel.querySelector<HTMLButtonElement>('[data-domain-unlock="first"]')!.disabled).toBe(true);
    expect(panel.textContent).toContain("Installing");
  });
  it("closes details with Escape and restores focus without closing the management screen", () => {
    const { panel } = setup();
    panel.querySelector<HTMLButtonElement>('[data-afc-upgrade-card="first"]')!.click();
    panel.querySelector(".afc-upgrade-detail")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(panel.querySelector(".afc-upgrade-detail")).toBeNull();
    expect(document.activeElement).toBe(panel.querySelector('[data-afc-upgrade-card="first"]'));
    expect(panel.querySelectorAll(".afc-upgrade-option")).toHaveLength(2);
  });
  it("opens the actual unclaimed tier when the catalogue arrives after the first HUD render", () => {
    const { state, panel, install } = setup();
    const catalogue = state.domainCatalog;
    state.domainCatalog = []; state.domainChoices = [];
    renderAfcUpgradePanels(state, panel, install);
    expect(panel.querySelector(".afc-upgrade-summary")?.textContent).toContain("Loading upgrade choices");
    expect(panel.querySelector("[data-afc-upgrade-complete], .afc-upgrade-ready-count")).toBeNull();
    state.domainCatalog = catalogue.map(upgrade => ({ ...upgrade, tier: 3 }));
    state.domainChoices = ["first", "second"];
    renderAfcUpgradePanels(state, panel, install);
    expect(panel.querySelector("[data-afc-upgrade-current-tier]")?.getAttribute("data-afc-upgrade-current-tier")).toBe("3");
    expect(panel.querySelectorAll(".afc-upgrade-card")).toHaveLength(2);
  });
  it("resets the reviewed tier when INIT changes season or player identity", () => {
    const { state, panel, install } = setup();
    state.domainCatalog.push({ ...state.domainCatalog[0]!, id: "next", tier: 2 });
    state.domainIds = ["first"]; state.domainChoices = ["next"];
    state.joinSeasonId = "next-season";
    renderAfcUpgradePanels(state, panel, install);
    expect(panel.querySelector("[data-afc-upgrade-current-tier]")?.getAttribute("data-afc-upgrade-current-tier")).toBe("2");
    state.domainIds = []; state.domainChoices = ["first", "second"]; state.me = "another-house";
    renderAfcUpgradePanels(state, panel, install);
    expect(panel.querySelector("[data-afc-upgrade-current-tier]")?.getAttribute("data-afc-upgrade-current-tier")).toBe("1");
  });
  it("keeps legacy costs truthful and never offers an alternative from an installed tier", () => {
    const { state, panel, install } = setup();
    panel.querySelector<HTMLButtonElement>('[data-afc-upgrade-card="first"]')!.click();
    expect(panel.textContent).toContain("40 coin");
    expect(panel.textContent).not.toContain("free installation");
    state.domainIds = ["second"];
    renderAfcUpgradePanels(state, panel, install);
    expect(panel.querySelectorAll("[data-afc-upgrade-card], [data-domain-unlock]")).toHaveLength(0);
    expect(panel.querySelector('[data-afc-upgrade-installed="second"]')).not.toBeNull();
    expect(install).not.toHaveBeenCalled();
  });
});
