// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSectorListRows, type SectorBoard } from "../client-sector-list/client-sector-list.js";
import { registerHostedSectorListSource } from "../client-sector-list/client-sector-list-loader.js";
import { placeSectorMarkers, sectorMapShown, selectedSectorRow } from "./client-sector-map-model.js";
import { sectorCardHtml } from "./client-sector-map-card.js";
import { renderJoinSeasonOverlay } from "../client-join-season-overlay.js";
import { LAND_INTENT_STORAGE_KEY, readLandIntent, resetPageLandIntent, writeLandIntent } from "../client-sector-land-intent/client-sector-land-intent.js";
import { createSectorMapOverlay } from "./client-sector-map-overlay.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const board = (overrides: Partial<SectorBoard> = {}): SectorBoard => ({ status: "active", houses: 3, maxHouses: 40, full: false, noLandingSite: false, ...overrides });

// This page on the public sector, plus one hosted sector the player belongs to, with its board read.
const twoSectors = () => buildSectorListRows({
  publicBoard: board({ seasonId: "season-9" }),
  hostedSectors: [{ sectorId: "s1", state: "open", title: "Islands, standard map" }],
  hostedBoards: new Map([["s1", board({ seasonId: "hosted-1", startedAt: Date.now() - 2 * DAY_MS, leaderTiles: 620, standings: [{ rank: 1, name: "<b>House Vaer</b>", score: 1234 }] })]])
});

const makeState = (overrides: Record<string, unknown> = {}) => ({
  needsSeasonJoin: true, joinSeasonOverlayOpen: true, joinSeasonId: "season-9", joinSeasonPending: false, joinSeasonWaiting: false,
  seasonPending: false, seasonPendingScheduledStartAt: 0, seasonLobbyWaitingCount: 0, seasonLobbyMaxPlayers: 0, seasonLobbyRoster: [],
  profileSetupRequired: false, seasonStartedAt: 0, singleContest: false, joinSeasonClosedMessage: "", sectorListRows: twoSectors(), sectorListLoadedFor: "",
  sectorMapSelectedKey: "", authIsGuest: false, authEmail: "house@example.com", me: "me-1", playerColors: new Map(),
  leaderboard: { overall: [] as unknown[], selfOverall: undefined as unknown, byTiles: [], byIncome: [], byTechs: [] },
  ...overrides
});

const mount = (state: ReturnType<typeof makeState>, joinSeason: () => boolean = () => true) => {
  const overlayEl = document.createElement("div");
  document.body.appendChild(overlayEl);
  const renderHud = vi.fn(() => renderJoinSeasonOverlay({ state: state as never, overlayEl, renderHud, joinSeason }));
  renderHud();
  return { overlayEl, renderHud };
};

afterEach(() => {
  resetPageLandIntent();
  window.sessionStorage.clear();
  document.body.innerHTML = "";
  document.body.classList.remove("season-lobby-active");
});

describe("Sector Map model", () => {
  it("is shown only with a choice of two or more sectors, one of them this page's", () => {
    expect(sectorMapShown(twoSectors())).toBe(true);
    expect(sectorMapShown(buildSectorListRows({ publicBoard: board() }))).toBe(false);
    // The public board failed to load: no row for this page, so the plain list stays.
    expect(sectorMapShown(buildSectorListRows({ hostedSectors: [{ sectorId: "a", state: "open", title: "A" }, { sectorId: "b", state: "open", title: "B" }] }))).toBe(false);
  });

  it("is shown with this page's sector alone where funding is offered, never without that sector", () => {
    expect(sectorMapShown(buildSectorListRows({ publicBoard: board() }), true)).toBe(true);
    expect(sectorMapShown(buildSectorListRows({ hostedSectors: [{ sectorId: "a", state: "open", title: "A" }] }), true)).toBe(false);
  });

  it("selects this page's sector unless another was picked", () => {
    const rows = twoSectors();
    expect(selectedSectorRow(rows, "")?.key).toBe("public");
    expect(selectedSectorRow(rows, "hosted:s1")?.key).toBe("hosted:s1");
    expect(selectedSectorRow(rows, "gone")?.key).toBe("public");
  });

  it("places markers at stable spots inside the map", () => {
    const first = placeSectorMarkers(["public", "hosted:s1"]);
    expect(placeSectorMarkers(["public", "hosted:s1", "hosted:s2"]).slice(0, 2).map((p) => p.key)).toEqual(["public", "hosted:s1"]);
    for (const place of first) {
      expect(place.left).toBeGreaterThanOrEqual(10);
      expect(place.left).toBeLessThanOrEqual(90);
      expect(place.top).toBeGreaterThanOrEqual(10);
      expect(place.top).toBeLessThanOrEqual(90);
    }
    expect(placeSectorMarkers(["public"])).toEqual(placeSectorMarkers(["public"]));
  });

  it("keeps markers well apart so their labels do not collide", () => {
    // Regression: raw hashed spots put public, s1 and s2 on top of each other (checked in the browser 2026-11-29).
    const places = placeSectorMarkers(["public", "hosted:s1", "hosted:s2", "fund-new-sector"]);
    for (const [i, a] of places.entries()) {
      for (const b of places.slice(i + 1)) expect(Math.hypot(a.left - b.left, a.top - b.top)).toBeGreaterThan(30);
    }
  });
});

describe("sector card", () => {
  it("states another sector's day, landing manpower and standings from its board, names escaped", () => {
    const hosted = twoSectors()[1]!;
    const html = sectorCardHtml(hosted, Date.now());
    expect(html).toContain("day 3");
    expect(html).toContain("extra manpower");
    expect(html).toContain("&#60;b&#62;House Vaer&#60;/b&#62;");
    expect(html).not.toContain("<b>House Vaer");
    expect(html).toContain('data-hosted-sectors-enter="s1"');
    expect(html).toContain('data-sector-land="hosted:s1"');
    // This card has no wait button, so it never suggests waiting.
    expect(html).not.toContain("wait for the next");
    // Difficulty by the leader's size, as the join card says it: day 3 with a 620-tile leader is high, not low.
    expect(html).toContain('data-contest-difficulty="high"');
  });

  it("only goes there, without landing on arrival, when the card could not show the warning", () => {
    // Regression: a sector whose board could not be read offered Land here, which landed with no warning at all.
    const [, unread] = buildSectorListRows({ publicBoard: board(), hostedSectors: [{ sectorId: "s1", state: "open", title: "Unread" }] });
    const unreadHtml = sectorCardHtml(unread!, Date.now());
    expect(unreadHtml).toContain(">Go there<");
    expect(unreadHtml).toContain('data-hosted-sectors-enter="s1"');
    expect(unreadHtml).not.toContain("data-sector-land");
    const [, pending] = buildSectorListRows({ publicBoard: board(), hostedSectors: [{ sectorId: "s1", state: "open", title: "Pending" }], hostedBoards: new Map([["s1", board({ status: "pending", seasonId: "h1" })]]) });
    expect(sectorCardHtml(pending!, Date.now())).not.toContain("data-sector-land");
    const [, noSite] = buildSectorListRows({ publicBoard: board(), hostedSectors: [{ sectorId: "s1", state: "open", title: "No site" }], hostedBoards: new Map([["s1", board({ seasonId: "h1", startedAt: 1, noLandingSite: true })]]) });
    expect(sectorCardHtml(noSite!, Date.now())).not.toContain("data-sector-land");
  });

  it("offers no landing on a full sector", () => {
    const [, full] = buildSectorListRows({ publicBoard: board(), hostedSectors: [{ sectorId: "s1", state: "open", title: "Full one" }], hostedBoards: new Map([["s1", board({ full: true })]]) });
    const html = sectorCardHtml(full!, Date.now());
    expect(html).toContain("disabled>Full<");
    expect(html).not.toContain("data-sector-land");
  });
});

describe("join card on the Sector Map", () => {
  it("shows the map with this sector's join card when there is a choice", () => {
    const { overlayEl } = mount(makeState());
    expect(overlayEl.querySelector("[data-sector-map]")).not.toBeNull();
    expect(overlayEl.querySelectorAll("[data-sector-map-select]")).toHaveLength(2);
    expect(overlayEl.querySelector("#join-season-confirm")?.textContent?.trim()).toBe("Land now");
    // The map is the list: no sector list under the card.
    expect(overlayEl.querySelector(".sector-list")).toBeNull();
    expect(overlayEl.querySelectorAll("#join-season-backdrop")).toHaveLength(1);
  });

  it("keeps the plain join card with one sector", () => {
    const { overlayEl } = mount(makeState({ sectorListRows: buildSectorListRows({ publicBoard: board() }) }));
    expect(overlayEl.querySelector("[data-sector-map]")).toBeNull();
    expect(overlayEl.querySelector("#join-season-confirm")).not.toBeNull();
  });

  it("opens another sector's card from its marker, and Land here leaves the note for the next page", () => {
    const state = makeState();
    const { overlayEl } = mount(state);
    (overlayEl.querySelector('[data-sector-map-select="hosted:s1"]') as HTMLButtonElement).click();
    expect(state.sectorMapSelectedKey).toBe("hosted:s1");
    expect(overlayEl.querySelector("#sector-card-title")?.textContent).toBe("Islands, standard map");
    (overlayEl.querySelector("[data-sector-land]") as HTMLButtonElement).click();
    expect(readLandIntent(window.sessionStorage)).toMatchObject({ target: "hosted:s1", seasonId: "hosted-1" });
    // Back returns to this sector's join card, where Land now and Wait live.
    (overlayEl.querySelector('.sector-card [data-sector-map-select="public"]') as HTMLButtonElement).click();
    expect(overlayEl.querySelector("#join-season-confirm")?.textContent?.trim()).toBe("Land now");
  });

  it("keeps the join card's own buttons working on the map", () => {
    const state = makeState();
    const joinSeason = vi.fn(() => true);
    const { overlayEl } = mount(state, joinSeason);
    (overlayEl.querySelector("#join-season-wait") as HTMLButtonElement).click();
    expect(state.joinSeasonWaiting).toBe(true);
    (overlayEl.querySelector("#join-season-confirm") as HTMLButtonElement).click();
    expect(joinSeason).toHaveBeenCalledTimes(1);
    expect(state.joinSeasonPending).toBe(true);
  });

  it("opens on this page's sector again after the card was closed", () => {
    const state = makeState({ sectorMapSelectedKey: "hosted:s1" });
    const { renderHud } = mount(state);
    state.joinSeasonOverlayOpen = false;
    renderHud();
    expect(state.sectorMapSelectedKey).toBe("");
  });

  it("drops the Sectors tab from the waiting view, since the map is the list", () => {
    const { overlayEl } = mount(makeState({ joinSeasonWaiting: true }));
    expect(overlayEl.querySelector("#join-season-title")?.textContent).toBe("Waiting for the next contest");
    expect(overlayEl.querySelector('[data-join-waiting-tab="sectors"]')).toBeNull();
    expect(overlayEl.querySelector('[data-join-waiting-panel="standings"]')?.classList.contains("is-active")).toBe(true);
  });

  it("lands at once after Land here reloaded the page onto this sector", () => {
    writeLandIntent(window.sessionStorage, { target: "public", seasonId: "season-9", createdAt: Date.now() });
    const state = makeState();
    const joinSeason = vi.fn(() => true);
    const { overlayEl } = mount(state, joinSeason);
    expect(joinSeason).toHaveBeenCalledTimes(1);
    expect(state.joinSeasonPending).toBe(true);
    expect(overlayEl.querySelector("#join-season-title")?.textContent).toBe("Entering the Sector");
    expect(window.sessionStorage.getItem(LAND_INTENT_STORAGE_KEY)).toBeNull();
  });

  it("shows the join card as usual when the note is for another contest", () => {
    writeLandIntent(window.sessionStorage, { target: "public", seasonId: "season-8", createdAt: Date.now() });
    const joinSeason = vi.fn(() => true);
    const { overlayEl } = mount(makeState(), joinSeason);
    expect(joinSeason).not.toHaveBeenCalled();
    expect(overlayEl.querySelector("#join-season-confirm")?.textContent?.trim()).toBe("Land now");
  });
});

describe("Funding on the join card's map", () => {
  // Owner, 2026-12-07: a player without a Planet is offered funding only once the public sector is full.
  const rows = (publicFull: boolean) => buildSectorListRows({
    publicBoard: board({ seasonId: "season-9", full: publicFull }),
    hostedSectors: [{ sectorId: "s1", state: "open", title: "Islands" }],
    hostedBoards: new Map([["s1", board({ seasonId: "hosted-1" })]])
  });
  afterEach(() => registerHostedSectorListSource(undefined));

  it("hides Fund while the public sector has room, and shows it once it is full", () => {
    registerHostedSectorListSource(async () => []);
    const open = mount(makeState({ sectorListRows: rows(false) }));
    expect(open.overlayEl.querySelector(".sector-map-marker.is-fund")).toBeNull();
    document.body.innerHTML = "";
    const full = mount(makeState({ sectorListRows: rows(true) }));
    expect(full.overlayEl.querySelector(".sector-map-marker.is-fund")).not.toBeNull();
  });
});

describe("Sectors in game", () => {
  it("opens the map with this sector marked, and steps aside for Land here", async () => {
    const overlay = createSectorMapOverlay({ loadRows: async () => twoSectors(), openHostedList: vi.fn(), canFund: () => false, storage: window.sessionStorage });
    await overlay.open();
    const el = document.getElementById("sector-map-overlay")!;
    expect(el.querySelector("[data-sector-card]")?.textContent).toContain("You are here");
    // The House is already here: no late-join warning on its own card.
    expect(el.querySelector("[data-sector-card]")?.textContent).not.toContain("extra manpower");
    expect(el.querySelector("[data-sector-land]")).toBeNull();
    (el.querySelector('[data-sector-map-select="hosted:s1"]') as HTMLButtonElement).click();
    (el.querySelector("[data-sector-land]") as HTMLButtonElement).click();
    expect(readLandIntent(window.sessionStorage)?.target).toBe("hosted:s1");
    expect(overlay.isOpen()).toBe(false);
  });

  it("shows loading at once and stays closed when closed before the sectors arrive", async () => {
    // Regression: the map popped up after the player had closed it while it loaded.
    let resolve: (rows: ReturnType<typeof twoSectors>) => void = () => undefined;
    const openHostedList = vi.fn();
    const overlay = createSectorMapOverlay({ loadRows: () => new Promise((done) => { resolve = done; }), openHostedList, canFund: () => false });
    const opening = overlay.open();
    expect(document.getElementById("sector-map-overlay")?.textContent).toContain("Loading sectors");
    overlay.close();
    resolve(twoSectors());
    await opening;
    expect(document.getElementById("sector-map-overlay")).toBeNull();
    expect(openHostedList).not.toHaveBeenCalled();
  });

  it("opens the map with only this sector, offering the grey stars, with no Fund marker", async () => {
    // Regression (2026-12-07): with one sector the map never opened. Since 2026-12-11 (owner) the in-game map
    // draws no "Fund a new sector" marker: it read as a spot already picked. The key says a grey star funds.
    const openHostedList = vi.fn();
    const overlay = createSectorMapOverlay({ loadRows: async () => buildSectorListRows({ publicBoard: board() }), openHostedList, canFund: () => true, storage: window.sessionStorage });
    await overlay.open();
    expect(openHostedList).not.toHaveBeenCalled();
    expect(overlay.isOpen()).toBe(true);
    expect(document.querySelector("#sector-map-overlay .sector-map-marker.is-fund")).toBeNull();
    expect(document.querySelector("#sector-map-overlay .sector-map-key")?.textContent).toContain("tap to fund");
    overlay.close();
  });

  it("opens My sectors instead when this page's sector did not load", async () => {
    const openHostedList = vi.fn();
    const overlay = createSectorMapOverlay({ loadRows: async () => buildSectorListRows({ hostedSectors: [{ sectorId: "a", state: "open", title: "A" }] }), openHostedList, canFund: () => true });
    await overlay.open();
    expect(openHostedList).toHaveBeenCalledTimes(1);
    expect(overlay.isOpen()).toBe(false);
  });
});
