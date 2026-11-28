// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { scoutFindingRingTiles } from "../client-scout-drone/client-scout-finding-highlight.js";
import { screen } from "./client-hud-v2-context.js";
import { screenClick, screenEscape } from "./client-hud-v2-screens.js";
import { backToChronicle, CHRONICLE_SHOWING_BAR_HTML, CHRONICLE_SHOWING_CLASS, chronicleRowLabel, showChronicleOnMap } from "./client-hud-v2-chronicle-show.js";

// Playtest 2026-11-28 (phone): Show on a Chronicle row opened the tile's sheet of orders, not the event, and on a
// tile that was not loaded it did nothing visible at all. Show now centres and rings the place, and on a phone the
// Chronicle steps aside for a bar naming the event with the way back.
const ROW = `<div class="v2c-row"><span class="v2c-text"><span class="v2c-what">+4 tiles claimed</span><span class="v2c-where">(101, 292)</span></span>
  <button type="button" class="v2c-show" data-v2-chronicle-show="c1" data-x="101" data-y="292">Show</button></div>`;

const depsFor = () => {
  const state = createInitialState();
  const actionFlow = { openSingleTileActionMenu: vi.fn(), hideTileActionMenu: vi.fn() };
  return { state, actionFlow, wrapX: (x: number) => x, wrapY: (y: number) => y, requestViewRefresh: vi.fn(), renderHud: vi.fn() };
};

afterEach(() => {
  document.body.innerHTML = "";
  document.body.className = "";
  screen.id = null;
});

describe("Chronicle Show", () => {
  it("names the event from its row", () => {
    document.body.innerHTML = ROW;
    expect(chronicleRowLabel(document.querySelector(".v2c-show")!)).toBe("+4 tiles claimed (101, 292)");
  });

  it("centres and rings the place on a phone, steps the Chronicle aside and never opens the tile's orders", () => {
    document.body.classList.add("hud-v2-compact");
    document.body.innerHTML = `<aside id="v2c-drawer" class="v2c-drawer">${ROW}</aside>${CHRONICLE_SHOWING_BAR_HTML}`;
    screen.id = "chronicle";
    const deps = depsFor();
    // Loaded or not, Show does the same visible thing (a fogged tile used to do nothing).
    expect(deps.state.tiles.has("101,292")).toBe(false);
    expect(screenClick(deps as never, document.querySelector(".v2c-show")!)).toBe(true);
    expect(deps.state.camX).toBe(101);
    expect(deps.state.selected).toEqual({ x: 101, y: 292 });
    expect(scoutFindingRingTiles(deps.state, Date.now())).toEqual([{ x: 101, y: 292 }]);
    expect(deps.actionFlow.openSingleTileActionMenu).not.toHaveBeenCalled();
    expect(document.body.classList.contains(CHRONICLE_SHOWING_CLASS)).toBe(true);
    expect(document.querySelector(".v2c-showing-what")?.textContent).toBe("+4 tiles claimed (101, 292)");
  });

  it("goes back to the list from the bar or Esc, dropping the ring; a second Esc closes the Chronicle", () => {
    document.body.classList.add("hud-v2-compact");
    document.body.innerHTML = CHRONICLE_SHOWING_BAR_HTML;
    screen.id = "chronicle";
    const deps = depsFor();
    showChronicleOnMap(deps, [{ x: 5, y: 6 }], "Lost 3 tiles");
    expect(screenClick(deps as never, document.querySelector("[data-v2-chronicle-back]")!)).toBe(true);
    expect(document.body.classList.contains(CHRONICLE_SHOWING_CLASS)).toBe(false);
    expect(scoutFindingRingTiles(deps.state, Date.now())).toEqual([]);
    showChronicleOnMap(deps, [{ x: 5, y: 6 }], "Lost 3 tiles");
    expect(screenEscape(deps as never)).toBe(true);
    expect(screen.id).toBe("chronicle");
    expect(backToChronicle(deps.state)).toBe(false);
  });

  it("leaves the desktop drawer, which sits beside the map, where it is", () => {
    const deps = depsFor();
    showChronicleOnMap(deps, [{ x: 5, y: 6 }], "Lost 3 tiles");
    expect(document.body.classList.contains(CHRONICLE_SHOWING_CLASS)).toBe(false);
    expect(scoutFindingRingTiles(deps.state, Date.now())).toEqual([{ x: 5, y: 6 }]);
  });
});
