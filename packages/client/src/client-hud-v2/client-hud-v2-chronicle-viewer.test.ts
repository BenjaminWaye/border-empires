// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { scoutFindingRingTiles } from "../client-scout-drone/client-scout-finding-highlight.js";
import { screen } from "./client-hud-v2-context.js";
import { screenClick } from "./client-hud-v2-screens.js";
import { CHRONICLE_SHOWING_BAR_HTML, CHRONICLE_SHOWING_CLASS } from "./client-hud-v2-chronicle-show.js";
import { forgetChronicleStop } from "./client-hud-v2-chronicle-viewer.js";

// The list is the fixture below: re-rendering it from a timeline would draw the same rows.
vi.mock("./client-hud-v2-chronicle-runtime.js", async (actual) => ({
  ...(await actual<typeof import("./client-hud-v2-chronicle-runtime.js")>()),
  renderChronicle: vi.fn()
}));
vi.mock("./client-hud-v2-chronicle-scout-chips.js", async (actual) => {
  const chips = await actual<typeof import("./client-hud-v2-chronicle-scout-chips.js")>();
  return { ...chips, chronicleScoutFindClick: (...[deps, target]: Parameters<typeof chips.chronicleScoutFindClick>) => chips.chronicleScoutFindClick(deps, target, () => undefined) };
});

// Playtest 2026-12-12 (phone): after Show the bar only went back to the list. It stayed over the map until the player
// went back and closed the Chronicle by hand, and a run of events took a trip to the list each. The bar now steps
// through the list's places with ‹ › and ✕ stops looking.
const row = (id: string, what: string, x: number, y: number): string =>
  `<div class="v2c-row"><span class="v2c-text"><span class="v2c-what">${what}</span></span>` +
  `<button type="button" class="v2c-show" data-v2-chronicle-show="${id}" data-x="${x}" data-y="${y}">Show</button></div>`;

const find = (id: string, text: string, tiles: string): string =>
  `<div class="v2c-row"><button type="button" class="v2c-find" data-v2-chronicle-find="${id}" data-tiles="${tiles}">${text}</button></div>`;

const LIST =
  row("c1", "Lost 10 tiles to House Kettleford", 10, 20) +
  find("s1", "1 town", "40,41") +
  row("c2", "Lost 3 tiles to House Kettleford", 11, 21) +
  find("s2", "GRAIN (2 tiles)", "50,51;52,53") +
  row("c3", "Took 4 tiles from House Kettleford", 12, 22);

const open = () => {
  document.body.classList.add("hud-v2-compact");
  document.body.innerHTML = `<aside id="v2c-drawer" class="v2c-drawer">${LIST}</aside>${CHRONICLE_SHOWING_BAR_HTML}`;
  screen.id = "chronicle";
  const state = createInitialState();
  const actionFlow = { openSingleTileActionMenu: vi.fn(), hideTileActionMenu: vi.fn() };
  const deps = { state, actionFlow, wrapX: (x: number) => x, wrapY: (y: number) => y, requestViewRefresh: vi.fn(), renderHud: vi.fn() };
  return deps;
};

const click = (deps: ReturnType<typeof open>, selector: string): boolean => screenClick(deps as never, document.querySelector(selector)!);
const pos = (): string => document.querySelector(".v2c-showing-pos")?.textContent ?? "";
const what = (): string => document.querySelector(".v2c-showing-what")?.textContent ?? "";
const step = (dir: -1 | 1): HTMLButtonElement => document.querySelector<HTMLButtonElement>(`[data-v2-chronicle-step='${dir}']`)!;

afterEach(() => {
  forgetChronicleStop();
  document.body.innerHTML = "";
  document.body.className = "";
  screen.id = null;
});

describe("Chronicle viewer bar", () => {
  it("steps through the list's event rows, skipping drone finds, and stops at either end", () => {
    const deps = open();
    click(deps, "[data-v2-chronicle-show='c1']");
    expect(what()).toBe("Lost 10 tiles to House Kettleford");
    expect(pos()).toBe("1 of 3");
    expect(step(-1).disabled).toBe(true);
    expect(step(1).disabled).toBe(false);

    click(deps, "[data-v2-chronicle-step='1']");
    expect(deps.state.camX).toBe(11);
    expect(what()).toBe("Lost 3 tiles to House Kettleford");
    expect(pos()).toBe("2 of 3");
    expect(document.body.classList.contains(CHRONICLE_SHOWING_CLASS)).toBe(true);

    click(deps, "[data-v2-chronicle-step='1']");
    expect(pos()).toBe("3 of 3");
    expect(step(1).disabled).toBe(true);

    click(deps, "[data-v2-chronicle-step='-1']");
    expect(deps.state.camX).toBe(11);
    expect(pos()).toBe("2 of 3");
  });

  it("from a drone find, steps through the drone's finds and rings each one's tiles", () => {
    const deps = open();
    click(deps, "[data-v2-chronicle-find='s1']");
    expect(pos()).toBe("1 of 2");
    click(deps, "[data-v2-chronicle-step='1']");
    expect(what()).toBe("GRAIN (2 tiles)");
    expect(pos()).toBe("2 of 2");
    expect(scoutFindingRingTiles(deps.state, Date.now())).toEqual([{ x: 50, y: 51 }, { x: 52, y: 53 }]);
  });

  it("✕ stops looking: the Chronicle closes and the ring goes in one tap", () => {
    const deps = open();
    click(deps, "[data-v2-chronicle-show='c2']");
    expect(click(deps, "[data-v2-chronicle-stop]")).toBe(true);
    expect(screen.id).toBe(null);
    expect(document.body.classList.contains(CHRONICLE_SHOWING_CLASS)).toBe(false);
    expect(scoutFindingRingTiles(deps.state, Date.now())).toEqual([]);
  });

  it("hides the arrows and count when there is only one place to show", () => {
    const deps = open();
    document.querySelector("#v2c-drawer")!.innerHTML = row("c1", "Lost 2 tiles", 1, 2);
    click(deps, "[data-v2-chronicle-show='c1']");
    expect(pos()).toBe("");
    expect(document.querySelector("#v2c-showing")?.classList.contains("v2c-showing-many")).toBe(false);
  });
});
