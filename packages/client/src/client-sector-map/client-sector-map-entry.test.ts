// @vitest-environment happy-dom
// The Sector Map in game is Space View zoomed out, Dukes only (owner, 2026-12-07); the join card offers
// funding only once the public sector is full.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSectorListRows, publicSectorFull, sectorListHtml, type SectorBoard } from "../client-sector-list/client-sector-list.js";
import { openSectorMap, refreshSectorMap, registerSectorMapOpener } from "./client-sector-map-entry.js";
import { mountSectorMapOverlay } from "./client-sector-map-overlay.js";
import { strategicPosition } from "../client-space-view/client-strategic-map/client-strategic-map-layout.js";
import { projectToBox, FIT_VIEW } from "./client-sector-map-clusters.js";
import { sectorMapLayerHtml } from "./client-sector-map-layer.js";
import type { SectorMapCourt, SectorMapPlanet } from "./client-sector-map-court.js";
import { NO_COURT_STATUS, type SectorMapCourtStatus } from "./client-sector-map-court-layer.js";

const board = (overrides: Partial<SectorBoard> = {}): SectorBoard => ({ status: "active", houses: 3, maxHouses: 40, full: false, noLandingSite: false, ...overrides });

afterEach(() => {
  registerSectorMapOpener(undefined);
  document.body.innerHTML = "";
});

describe("Sector Map entry", () => {
  it("does nothing in a build without hosted sectors", () => {
    expect(openSectorMap()).toBe(false);
  });

  it("opens the overlay once it is mounted, and not a second time while open", async () => {
    const loadRows = vi.fn(async () => buildSectorListRows({ publicBoard: board() }));
    mountSectorMapOverlay({ loadRows, openHostedList: vi.fn(), canFund: () => true, storage: window.sessionStorage });
    expect(openSectorMap()).toBe(true);
    expect(document.getElementById("sector-map-overlay")).not.toBeNull();
    await Promise.resolve();
    openSectorMap();
    expect(loadRows).toHaveBeenCalledTimes(1);
  });
});

describe("Sector Map entry guard", () => {
  const mount = () => mountSectorMapOverlay({ loadRows: vi.fn(async () => buildSectorListRows({ publicBoard: board() })), openHostedList: vi.fn(), canFund: () => true, storage: window.sessionStorage });
  it("opens over the Shop, which shares the My sectors panel class", () => {
    // Regression (review of PR 3217): the guard matched .hosted-sectors-panel, so an open Shop blocked the map.
    const shop = document.createElement("section");
    shop.className = "hosted-sectors-panel";
    shop.innerHTML = '<button type="button" data-shop-close>x</button>';
    document.body.appendChild(shop);
    mount();
    openSectorMap();
    expect(document.getElementById("sector-map-overlay")).not.toBeNull();
  });

  it("does not open over My sectors, which the map falls back to", () => {
    const list = document.createElement("section");
    list.className = "hosted-sectors-panel";
    list.innerHTML = '<button type="button" data-hosted-sectors-close>x</button>';
    document.body.appendChild(list);
    mount();
    // Regression (review of PR 3270): it said it had opened, so Space View's zoom out waited on a map that never came.
    expect(openSectorMap()).toBe(false);
    expect(document.getElementById("sector-map-overlay")).toBeNull();
  });

  it("keeps My sectors visible while Space View hides the HUD around it", () => {
    // Regression (review of PR 3217): the panel sits in #hud, which Space View hides with visibility.
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../client-hosted-sectors/client-hosted-sectors.css"), "utf8");
    expect(css).toMatch(/\.hosted-sectors-panel\s*\{[^}]*visibility:\s*visible/);
  });
});

describe("One galaxy map: the Court map merged into the Sector Map (owner, 2026-12-11)", () => {
  const planets: SectorMapPlanet[] = [
    { seasonId: "season-41", label: "season-41", state: "owned" },
    { seasonId: "platinus", label: "Platinus", state: "other" }
  ];
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  };
  const openWithCourt = async (loadRows = vi.fn(async () => buildSectorListRows({ publicBoard: board() }))) => {
    const openHostedList = vi.fn();
    mountSectorMapOverlay({ loadRows, openHostedList, canFund: () => true, storage: window.sessionStorage });
    const court: SectorMapCourt = { planets: () => planets, onSelectCourt: vi.fn(), onSelectPlanet: vi.fn() };
    const onClose = vi.fn();
    openSectorMap(onClose, court);
    await flush();
    return { court, onClose, openHostedList, overlay: () => document.getElementById("sector-map-overlay") };
  };

  it("draws the Court and every Planet when Space View opens it, and no Fund marker", async () => {
    const { overlay } = await openWithCourt();
    const el = overlay()!;
    expect(el.querySelector("[data-sector-map-court]")?.textContent).toBe("The Court");
    expect(el.querySelector('[data-sector-map-planet="season-41"]')).not.toBeNull();
    expect(el.querySelector('[data-sector-map-planet="platinus"]')).not.toBeNull();
    // Regression: "Fund a new sector" was drawn as if a spot had been picked for the player.
    expect(el.querySelector(".sector-map-marker.is-fund")).toBeNull();
  });

  it("closes onto the system when a Planet is pressed, and onto the Court panel when the Court is", async () => {
    const first = await openWithCourt();
    first.overlay()!.querySelector<HTMLElement>('[data-sector-map-planet="season-41"]')!.click();
    expect(first.overlay()).toBeNull();
    expect(first.onClose).toHaveBeenCalledTimes(1);
    expect(first.court.onSelectPlanet).toHaveBeenCalledWith("season-41");

    registerSectorMapOpener(undefined);
    document.body.innerHTML = "";
    const second = await openWithCourt();
    second.overlay()!.querySelector<HTMLElement>("[data-sector-map-court]")!.click();
    expect(second.overlay()).toBeNull();
    expect(second.court.onSelectCourt).toHaveBeenCalledTimes(1);
  });

  it("still opens with the Court and Planets when the sectors cannot be read", async () => {
    const { overlay, openHostedList } = await openWithCourt(vi.fn(async () => { throw new Error("offline"); }));
    expect(openHostedList).not.toHaveBeenCalled();
    expect(overlay()!.querySelector('[data-sector-map-planet="platinus"]')).not.toBeNull();
  });

  it("keeps the Core a landmark, with no Planets, when opened from anywhere else", async () => {
    mountSectorMapOverlay({ loadRows: vi.fn(async () => buildSectorListRows({ publicBoard: board() })), openHostedList: vi.fn(), canFund: () => true, storage: window.sessionStorage });
    openSectorMap();
    await flush();
    const el = document.getElementById("sector-map-overlay")!;
    expect(el.querySelector("[data-sector-map-court]")).toBeNull();
    expect(el.querySelector(".sector-map-core")?.textContent).toBe("The Core");
    expect(el.querySelector("[data-sector-map-planet]")).toBeNull();
  });

  it("redraws raids from Space View's latest status while open, but not under a drag", async () => {
    // Regression (review of PR 3270): status was read once at open, so a raid launched later never appeared.
    let status: SectorMapCourtStatus = NO_COURT_STATUS;
    mountSectorMapOverlay({ loadRows: vi.fn(async () => buildSectorListRows({ publicBoard: board() })), openHostedList: vi.fn(), canFund: () => true, storage: window.sessionStorage });
    openSectorMap(undefined, { planets: () => planets, onSelectCourt: vi.fn(), onSelectPlanet: vi.fn(), status: () => status });
    await flush();
    const raider = () => document.querySelector('[data-sector-map-raider="season-41>platinus"]');
    expect(raider()).toBeNull();
    status = { ...NO_COURT_STATUS, raids: [{ fromSeasonId: "season-41", seasonId: "platinus", launchedAt: Date.now(), arrivesAt: Date.now() + 60_000 }] };
    document.getElementById("sector-map-overlay")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    refreshSectorMap();
    expect(raider()).toBeNull();
    window.dispatchEvent(new PointerEvent("pointerup"));
    expect(raider()).not.toBeNull();
  });

  it("puts each Planet where the Court map put it", () => {
    const host = document.createElement("div");
    host.innerHTML = sectorMapLayerHtml({ rows: [], selectedKey: "", canFund: false, fundProminent: false, court: true, planets, view: FIT_VIEW });
    const point = strategicPosition("platinus");
    const place = projectToBox(FIT_VIEW, point.x, point.y);
    const style = host.querySelector<HTMLElement>('[data-sector-map-planet="platinus"]')!.getAttribute("style");
    expect(style).toBe(`left:${place.left}%;top:${place.top}%`);
  });
});

describe("Funding on the join card", () => {
  it("counts no landing site as full, and falls back to every sector full without a public row", () => {
    expect(publicSectorFull(buildSectorListRows({ publicBoard: board({ noLandingSite: true }) }))).toBe(true);
    const hostedOnly = (full: boolean) => buildSectorListRows({ hostedSectors: [{ sectorId: "a", state: "open", title: "A" }], hostedBoards: new Map([["a", board({ full })]]) });
    expect(publicSectorFull(hostedOnly(true))).toBe(true);
    expect(publicSectorFull(hostedOnly(false))).toBe(false);
  });

  it("is offered only once the public sector is full, waiting or not", () => {
    const open = buildSectorListRows({ publicBoard: board() });
    const full = buildSectorListRows({ publicBoard: board({ full: true }) });
    expect(publicSectorFull(open)).toBe(false);
    expect(publicSectorFull(full)).toBe(true);
    expect(publicSectorFull([])).toBe(false);
    expect(sectorListHtml(open, publicSectorFull(open), true)).not.toContain("Fund a new sector");
    expect(sectorListHtml(full, publicSectorFull(full), true)).toContain("Fund a new sector");
  });
});
