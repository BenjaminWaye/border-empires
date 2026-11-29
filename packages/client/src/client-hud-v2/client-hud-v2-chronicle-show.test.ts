// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { scoutFindingRingTiles } from "../client-scout-drone/client-scout-finding-highlight.js";
import { screen } from "./client-hud-v2-context.js";
import { closeScreen, screenClick, screenEscape } from "./client-hud-v2-screens.js";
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

  it("closes a tile sheet opened from a shown row before going back to the list (phone back / Esc order)", () => {
    document.body.classList.add("hud-v2-compact");
    document.body.innerHTML = `${CHRONICLE_SHOWING_BAR_HTML}<section id="hud-v2-tile"></section>`;
    screen.id = "chronicle";
    const deps = depsFor();
    showChronicleOnMap(deps, [{ x: 5, y: 6 }], "Lost 3 tiles");
    expect(screenEscape(deps as never)).toBe(true);
    expect(deps.actionFlow.hideTileActionMenu).toHaveBeenCalledTimes(1);
    expect(document.body.classList.contains(CHRONICLE_SHOWING_CLASS)).toBe(true);
    document.getElementById("hud-v2-tile")!.hidden = true;
    expect(screenEscape(deps as never)).toBe(true);
    expect(document.body.classList.contains(CHRONICLE_SHOWING_CLASS)).toBe(false);
    expect(screen.id).toBe("chronicle");
  });

  it("drops the ring when the Chronicle closes while a row is shown", () => {
    document.body.classList.add("hud-v2-compact");
    document.body.innerHTML = CHRONICLE_SHOWING_BAR_HTML;
    screen.id = "chronicle";
    const deps = depsFor();
    showChronicleOnMap(deps, [{ x: 5, y: 6 }], "Lost 3 tiles");
    closeScreen(deps as never);
    expect(scoutFindingRingTiles(deps.state, Date.now())).toEqual([]);
    expect(document.body.classList.contains(CHRONICLE_SHOWING_CLASS)).toBe(false);
  });

  it("keeps the phone ring for as long as the bar is up, not a fixed minute", () => {
    document.body.classList.add("hud-v2-compact");
    document.body.innerHTML = CHRONICLE_SHOWING_BAR_HTML;
    const deps = depsFor();
    showChronicleOnMap(deps, [{ x: 5, y: 6 }], "Lost 3 tiles");
    expect(scoutFindingRingTiles(deps.state, Date.now() + 5 * 60_000)).toHaveLength(1);
    expect(document.activeElement?.hasAttribute("data-v2-chronicle-back")).toBe(true);
  });

  it("shows a forecast row from the Ahead tab the same way, named by its own text", () => {
    document.body.classList.add("hud-v2-compact");
    document.body.innerHTML = `<div class="v2c-ahead-row"><span class="v2c-ahead-text">Fort at (7, 8) finishes in 5m</span>
      <button type="button" class="v2c-show" data-v2-ahead-focus data-x="7" data-y="8">Show</button></div>${CHRONICLE_SHOWING_BAR_HTML}`;
    screen.id = "chronicle";
    const deps = depsFor();
    expect(screenClick(deps as never, document.querySelector(".v2c-show")!)).toBe(true);
    expect(deps.state.camX).toBe(7);
    expect(document.querySelector(".v2c-showing-what")?.textContent).toBe("Fort at (7, 8) finishes in 5m");
    expect(deps.actionFlow.openSingleTileActionMenu).not.toHaveBeenCalled();
  });

  it("leaves the desktop drawer, which sits beside the map, where it is", () => {
    const deps = depsFor();
    showChronicleOnMap(deps, [{ x: 5, y: 6 }], "Lost 3 tiles");
    expect(document.body.classList.contains(CHRONICLE_SHOWING_CLASS)).toBe(false);
    expect(scoutFindingRingTiles(deps.state, Date.now())).toEqual([{ x: 5, y: 6 }]);
  });
});
