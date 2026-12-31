// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { clearTownPlotPlacement, setTownPlotPlacement } from "../client-town-plot-placement/client-town-plot-placement.js";
import type { Tile } from "../client-types.js";
import { createPlotYieldLayer } from "./client-plot-yields.js";

const land = (x: number, y: number, extra: object = {}): Tile => ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", ...extra }) as Tile;

describe("figures hovering over the plots", () => {
  afterEach(() => clearTownPlotPlacement());

  it("puts one on each open plot itself while a building is placed, and clears them after", () => {
    document.body.innerHTML = "<div><canvas width=\"400\" height=\"400\"></canvas></div>";
    const canvas = document.querySelector("canvas")!;
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200, right: 200, bottom: 200, x: 0, y: 0, toJSON: () => ({}) });
    const state = createInitialState();
    state.me = "me";
    for (const tile of [land(5, 5, { town: { type: "MARKET", populationTier: "TOWN", name: "Alder" } }), land(6, 5), land(4, 5)]) state.tiles.set(`${tile.x},${tile.y}`, tile);
    const layer = createPlotYieldLayer(canvas, state);
    const projection = { project: (x: number, y: number) => ({ sx: x * 40, sy: y * 40 }) };
    const labels = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>(".plot-yield"));
    layer.render(projection, true);
    expect(labels()).toHaveLength(0);
    setTownPlotPlacement({ townKey: "5,5", actionId: "build_farm_plot", candidates: ["6,5", "4,5"], chosenKey: "6,5" });
    layer.render(projection, true);
    // Canvas pixels are halved to CSS pixels, and the figure sits on the plot's centre.
    expect(labels().map((label) => [label.style.left, label.style.top])).toEqual([["120px", "100px"], ["80px", "100px"]]);
    expect(labels()[0]!.textContent).toMatch(/^\+1/);
    expect(document.querySelector(".plot-yield-layer")!.classList.contains("is-tight")).toBe(true);
    layer.render({ project: (x, y) => ({ sx: x * 60, sy: y * 60 }) }, true);
    expect(labels()).toHaveLength(2);
    // Too close for every figure to be read: only the best keep theirs.
    const best = document.querySelectorAll(".plot-yield.is-best").length;
    layer.render(projection, true);
    expect(labels()).toHaveLength(best);
    clearTownPlotPlacement();
    layer.render(projection, true);
    expect(labels()).toHaveLength(0);
  });
});
