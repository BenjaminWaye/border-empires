// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { townListSort } from "../client-town-list/client-town-list.js";
import type { Tile, TileMenuView } from "../client-types.js";
import { screen, SCREEN_HOST_ID, type HudV2Deps } from "./client-hud-v2-context.js";
import { closeScreen, openScreen, screenClick } from "./client-hud-v2-screens.js";
import { closeTownScreen, forgetMyTowns, townOnMenuView } from "./client-hud-v2-town-runtime.js";
import { announceTownCapture, hasUnreadTownCapture, resetUnreadTownCapturesForTests } from "../client-town-capture/client-town-capture-pending.js";
import type { TownCaptureInfo } from "../client-town-capture/client-town-capture.js";

const showCaptureCard = vi.hoisted(() => vi.fn());
vi.mock("../client-town-capture/client-town-capture.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../client-town-capture/client-town-capture.js")>()),
  showTownCaptureOverlay: showCaptureCard
}));

const view: TileMenuView = { title: "Town", subtitle: "", tabs: ["overview"], overviewLines: [], actions: [], buildings: [], crystal: [] };
const town = (x: number, name: string, goldPerMinute: number, extra: Partial<Tile> = {}): Tile => ({
  x, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", detailLevel: "full",
  town: {
    name, type: "FARMING", terrainProfile: "GRASS", coastal: false, populationTier: "TOWN",
    population: 25000, maxPopulation: 100000, populationGrowthPerMinute: 10,
    baseGoldPerMinute: goldPerMinute, goldPerMinute, cap: 0, supportCurrent: 0, supportMax: 8, isFed: true,
    connectedTownCount: 0, connectedTownBonus: 0, hasManufactory: false, manufactoryActive: false,
    hasIncubationEngine: false, incubationEngineActive: false
  },
  ...extra
});

const setup = () => {
  document.body.innerHTML = `<div id="${SCREEN_HOST_ID}"></div>`;
  forgetMyTowns();
  const state = createInitialState();
  state.me = "me";
  state.tiles.set("5,5", town(5, "Alder", 1));
  // A town with your muster flag on it: a map press needs a second tap to open its screen.
  state.tiles.set("20,5", town(20, "Birch", 3, { muster: { ownerId: "me", amount: 10, mode: "HOLD", updatedAt: 0 } }));
  const openSingleTileActionMenu = vi.fn((tile: Tile) => { townOnMenuView(deps, view, `${tile.x},${tile.y}`); });
  const deps: HudV2Deps = {
    state, renderHud: vi.fn(), requestViewRefresh: vi.fn(), wrapX: (x) => x, wrapY: (y) => y,
    setActivePanel: vi.fn(), sendGameMessage: () => true, ownerColor: () => "#888",
    actionFlow: {
      chooseTech: vi.fn(), cancelOngoingCapture: vi.fn(), handleTileAction: vi.fn(), hideTileActionMenu: vi.fn(),
      requestTileDetailIfNeeded: vi.fn(), tileMenuViewForTile: () => view, openSingleTileActionMenu
    }
  };
  closeScreen(deps, { toMap: true }); // a previous test may have left a screen open
  openScreen(deps, "towns");
  const row = (key: string): HTMLElement => document.querySelector<HTMLElement>(`[data-v2-towns-open="${key}"]`)!;
  return { state, deps, row, openSingleTileActionMenu };
};

describe("HUD v2 Towns screen", () => {
  afterEach(() => {
    closeTownScreen();
    document.body.innerHTML = "";
  });

  // Review of #3331: the header counted myTowns() while the table skips fogged towns, so the two could disagree.
  it("counts the table's rows in the header and keeps biota there current while the table is kept", async () => {
    const { deps, state } = setup();
    const { renderTownsScreen } = await import("./client-hud-v2-towns-runtime.js");
    forgetMyTowns();
    state.tiles.set("40,5", town(40, "Cedar", 2, { fogged: true }));
    renderTownsScreen(deps, { force: true });
    const head = (): string => document.getElementById("v2s-head-right")?.textContent ?? "";
    expect(document.querySelectorAll("[data-v2-towns-open]")).toHaveLength(2);
    expect(head()).toContain("2 towns");
    state.resourceSlots = { ...state.resourceSlots, bonusSupply: { supply: { LUXURY_BIOTA: 2, PRECURSOR_SALVAGE: 0 }, used: { LUXURY_BIOTA: 0, PRECURSOR_SALVAGE: 0 } } };
    renderTownsScreen(deps);
    expect(head()).toContain("2 towns");
    expect(head()).toContain("Biota 4 spare");
  });

  it("opens the town screen for a town with a muster flag on it", () => {
    const { deps, state, row } = setup();
    expect(screen.id).toBe("towns");
    screenClick(deps, row("20,5"));
    expect(screen.id).toBe("town");
    expect(state.camX).toBe(20);
  });

  // UI review: the Towns row is the keyboard and screen-reader way to an unread capture report.
  it("opens an unread capture's card from its row instead of the town screen", () => {
    resetUnreadTownCapturesForTests();
    announceTownCapture({ x: 5, y: 5, townName: "Alder", destroyed: false } as TownCaptureInfo, { show: vi.fn(), storage: { getItem: () => "1", setItem: () => {} } });
    showCaptureCard.mockClear();
    const { deps, row } = setup();
    screenClick(deps, row("5,5"));
    expect(showCaptureCard).toHaveBeenCalledWith(expect.objectContaining({ townName: "Alder" }));
    expect(screen.id).not.toBe("town");
    expect(hasUnreadTownCapture("5,5")).toBe(false);
  });

  // Owner, 2026-12-27: the list showed every town's population but not which town could be upgraded.
  it("marks the towns that can upgrade, and asks with the price before upgrading from the list", async () => {
    const { deps, state } = setup();
    const grown = (x: number, name: string): Tile => town(x, name, 1, { town: { ...town(x, name, 1).town!, populationTier: "CITY", population: 9_993_618 } });
    state.tiles.set("20,5", grown(20, "Birch"));
    state.tiles.set("30,5", { ...grown(30, "Cedar"), ownershipState: "FRONTIER" });
    state.gold = 1_000;
    state.resourceSlots.supply.FOOD = 1;
    state.resourceSlots.demand.FOOD = 0;
    const show = (): void => { forgetMyTowns(); closeScreen(deps, { toMap: true }); openScreen(deps, "towns"); };
    const marks = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>("[data-v2-towns-upgrade]"));
    show();
    expect(marks().map((mark) => mark.dataset.v2TownsUpgrade)).toEqual(["20,5"]);
    expect(marks()[0]!.textContent).toContain("Great City");
    expect(marks()[0]!.textContent).not.toContain("coin");
    expect(document.getElementById("v2s-head-right")?.textContent).toContain("1 upgrade affordable");
    expect(document.querySelector('[data-v2-towns-open="20,5"]')?.textContent).toContain("9.99M/ 1M");

    const send = vi.fn(() => true);
    deps.sendGameMessage = send;
    const sheet = (): HTMLElement | null => document.querySelector<HTMLElement>("[data-sheet]");
    screenClick(deps, marks()[0]!);
    expect(sheet()?.textContent).toContain("80 coin");
    expect(sheet()?.textContent).toContain("Unruly");
    expect(send).not.toHaveBeenCalled();
    sheet()!.querySelector<HTMLElement>("[data-pact-go]")!.click();
    expect(send).toHaveBeenCalledWith({ type: "UPGRADE_TOWN_TIER", x: 20, y: 5 });
    expect(screen.id).toBe("towns");

    // Sent: the row says so and can't be sent again (a repeat would buy the next tier too), even with the pointer on it.
    expect(marks()[0]!.textContent).toBe("Upgrading…");
    expect(document.getElementById("v2s-head-right")?.textContent).not.toContain("affordable");
    screenClick(deps, marks()[0]!);
    expect(sheet()).toBeNull();
    const { renderTownsScreen } = await import("./client-hud-v2-towns-runtime.js");
    const hover = vi.spyOn(document, "querySelector").mockImplementation((selector: string) =>
      selector === ".v2l-table:hover" ? document.body : document.querySelectorAll(selector)[0] ?? null);
    state.tiles.set("20,5", { ...grown(20, "Birch"), town: { ...grown(20, "Birch").town!, populationTier: "GREAT_CITY" } });
    renderTownsScreen(deps);
    hover.mockRestore();
    expect(marks()[0]!.textContent).toContain("Monumental City");
    state.tiles.set("20,5", grown(20, "Birch"));

    state.resourceSlots.demand.FOOD = 1;
    show();
    expect(marks()[0]!.classList.contains("v2lu-blocked")).toBe(true);
    expect(document.getElementById("v2s-head-right")?.textContent).not.toContain("affordable");

    send.mockClear();
    screenClick(deps, marks()[0]!);
    expect(sheet()?.textContent).toContain("Birch can't upgrade yet");
    expect(sheet()?.textContent).toContain("Need a free FOOD slot");
    sheet()!.querySelector<HTMLElement>("[data-pact-go]")!.click();
    expect(send).not.toHaveBeenCalled();
  });

  // QA of PR 3400: each town was checked alone, so one free FOOD slot read "2 can upgrade".
  it("counts only the upgrades your coin and FOOD slots cover together, and names everything missing", () => {
    const { deps, state } = setup();
    for (const [x, name] of [[5, "Alder"], [20, "Birch"]] as const) state.tiles.set(`${x},5`, town(x, name, 1, { town: { ...town(x, name, 1).town!, population: 992_590 } }));
    state.resourceSlots.demand.FOOD = 0;
    const header = (coin: number, food: number): string => {
      state.gold = coin;
      state.resourceSlots.supply.FOOD = food;
      forgetMyTowns(); closeScreen(deps, { toMap: true }); openScreen(deps, "towns");
      return document.getElementById("v2s-head-right")?.textContent ?? "";
    };
    expect(header(1_000, 2)).toContain("2 upgrades affordable");
    expect(document.querySelector('[data-v2-towns-open="20,5"]')?.textContent).toContain("992K/ 100K");
    expect(header(1_000, 1)).toContain("1 upgrade affordable");
    expect(header(50, 2)).toContain("1 upgrade affordable");
    expect(header(0, 0)).not.toContain("affordable");
    screenClick(deps, document.querySelector<HTMLElement>("[data-v2-towns-upgrade]")!);
    expect(document.querySelector("[data-sheet]")?.textContent).toContain("Need 40 coin · Need a free FOOD slot");
    document.querySelector<HTMLElement>("[data-pact-cancel]")!.click();
  });

  it("still needs the second tap when the flagged town is pressed on the map", () => {
    const { deps } = setup();
    closeScreen(deps);
    townOnMenuView(deps, view, "20,5", 1);
    expect(screen.id).toBeNull();
  });

  it("keeps the list open when a row's town is no longer yours", () => {
    const { deps, state, row, openSingleTileActionMenu } = setup();
    state.tiles.set("5,5", { ...town(5, "Alder", 1), ownerId: "rival" });
    screenClick(deps, row("5,5"));
    expect(screen.id).toBe("towns");
    expect(openSingleTileActionMenu).not.toHaveBeenCalled();
    expect(document.querySelector('[data-v2-towns-open="5,5"]')).toBeNull();
  });

  // Playtest 2026-11-16: a fed town without its coin figure read 0.0 until you opened it.
  it("shows … for a town whose coin figure is missing and asks the server for it", () => {
    document.body.innerHTML = `<div id="${SCREEN_HOST_ID}"></div>`;
    const { deps, state } = setup();
    const { goldPerMinute: _missing, ...withoutCoin } = town(30, "Auriyrcrown", 0).town!;
    state.tiles.set("30,5", { ...town(30, "Auriyrcrown", 0), town: withoutCoin as NonNullable<Tile["town"]> });
    closeScreen(deps, { toMap: true });
    forgetMyTowns();
    openScreen(deps, "towns");
    const cell = document.querySelector('[data-v2-towns-open="30,5"] .v2l-name + .v2l-num');
    expect(cell?.textContent).toBe("…");
    expect(deps.actionFlow.requestTileDetailIfNeeded).toHaveBeenCalledWith(state.tiles.get("30,5"));
    expect(deps.actionFlow.requestTileDetailIfNeeded).not.toHaveBeenCalledWith(state.tiles.get("5,5"));
  });

  it("re-sorts on a header press and keeps the list's scroll position", () => {
    const { deps } = setup();
    const before = townListSort();
    screenClick(deps, document.querySelector<HTMLElement>(`[data-v2-towns-sort="${before.key}"]`)!);
    expect(townListSort()).toEqual({ key: before.key, descending: !before.descending });
    expect(document.querySelector(".v2l-table")?.getAttribute("data-v2-scroll")).toBe("towns");
  });

  it("previews a focus on tap and switches only on ✓, which then locks the row", () => {
    const { deps, state } = setup();
    const send = vi.fn(() => true);
    deps.sendGameMessage = send;
    screenClick(deps, document.querySelector<HTMLElement>('[data-v2-towns-focus="5,5"][data-focus="LEVY"]')!);
    expect(send).not.toHaveBeenCalled();
    expect(document.querySelector('[data-v2-towns-focus="5,5"][data-focus="LEVY"]')?.classList.contains("v2lf-picked")).toBe(true);
    screenClick(deps, document.querySelector<HTMLElement>('[data-v2-towns-focus-confirm="5,5"]')!);
    expect(send).toHaveBeenCalledWith({ type: "SET_TOWN_FOCUS", tiles: [{ x: 5, y: 5 }], focus: "LEVY" });
    expect(state.tiles.get("5,5")?.town?.pendingFocus).toBe("LEVY");
    expect(document.querySelector('[data-v2-towns-focus="5,5"][data-focus="LEVY"]')?.classList.contains("v2lf-active")).toBe(true);
    expect(document.querySelectorAll('[data-v2-towns-focus="5,5"][disabled]')).toHaveLength(4);
    expect(screen.id).toBe("towns");
  });

  it("needs a second press before setting every town's focus", () => {
    const { deps } = setup();
    const send = vi.fn(() => true);
    deps.sendGameMessage = send;
    const allButton = (): HTMLElement => document.querySelector<HTMLElement>('[data-v2-towns-focus-all="COMMERCE"]')!;
    screenClick(deps, allButton());
    expect(send).not.toHaveBeenCalled();
    expect(allButton().textContent).toContain("Again: 2");
    screenClick(deps, allButton());
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: "SET_TOWN_FOCUS", focus: "COMMERCE", tiles: expect.arrayContaining([{ x: 5, y: 5 }, { x: 20, y: 5 }]) }));
    expect(allButton().hasAttribute("disabled")).toBe(true);
  });

  // Review of PR #2996: the list was built from the cached town list, so a pick left the row's MP at the old focus.
  it("updates a town's MP at once on preview and confirm, without moving the rows", () => {
    const { deps } = setup();
    deps.sendGameMessage = vi.fn(() => true);
    const order = (): string[] => Array.from(document.querySelectorAll<HTMLElement>("[data-v2-towns-open]")).map((r) => r.dataset.v2TownsOpen!);
    const mp = (key: string): string => document.querySelector(`[data-v2-towns-open="${key}"]`)!.querySelectorAll(".v2l-num")[1]!.textContent!;
    const before = { order: order(), mp: mp("5,5") };
    screenClick(deps, document.querySelector<HTMLElement>('[data-v2-towns-focus="5,5"][data-focus="LEVY"]')!);
    // The preview already shows the row at Levy; confirming keeps it there.
    expect(Number.parseInt(mp("5,5"))).toBeGreaterThan(Number.parseInt(before.mp));
    screenClick(deps, document.querySelector<HTMLElement>('[data-v2-towns-focus-confirm="5,5"]')!);
    expect(Number.parseInt(mp("5,5"))).toBeGreaterThan(Number.parseInt(before.mp));
    expect(order()).toEqual(before.order);
  });

  it("clears the set-every-town confirm when its window ends, so a late press only arms again", () => {
    vi.useFakeTimers();
    try {
      const { deps } = setup();
      const send = vi.fn(() => true);
      deps.sendGameMessage = send;
      const allButton = (): HTMLElement => document.querySelector<HTMLElement>('[data-v2-towns-focus-all="LEVY"]')!;
      screenClick(deps, allButton());
      expect(allButton().textContent).toContain("Again");
      vi.advanceTimersByTime(11_000);
      expect(allButton().textContent).not.toContain("Again");
      screenClick(deps, allButton());
      expect(send).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives an ungarrisoned town no focus icons", () => {
    const { deps, state } = setup();
    state.tiles.set("5,5", { ...town(5, "Alder", 1), ownershipState: "FRONTIER" });
    forgetMyTowns();
    closeScreen(deps, { toMap: true });
    openScreen(deps, "towns");
    expect(document.querySelector('[data-v2-towns-focus="5,5"]')).toBeNull();
    expect(document.querySelector('[data-v2-towns-focus="20,5"]')).not.toBeNull();
  });

  // Playtest 2026-11-26: after a focus switch the town's Coin/day stayed at the old focus, because the server's
  // figure trails the change by up to a minute.
  it("shows a town's Coin/day at its newly confirmed focus before the server catches up", () => {
    const { deps, state } = setup();
    state.tiles.set("5,5", town(5, "Alder", 1, { town: { ...town(5, "Alder", 1).town!, pendingFocus: "COMMERCE", pendingFocusAt: 0 } }));
    forgetMyTowns();
    closeScreen(deps, { toMap: true });
    openScreen(deps, "towns");
    const coin = document.querySelector('[data-v2-towns-open="5,5"]')!.querySelectorAll(".v2l-num")[0]!.textContent;
    expect(coin).toBe((1 * 1.2 * 1440).toFixed(1));
  });
});

