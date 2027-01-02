// @vitest-environment happy-dom
// Fast playtest run 16: four of five players met the drone report, the upgrade bubble, the charges and the guide in a
// pile over the map; closing the report under a tile sheet closed the sheet.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { renderScoutDroneHud } from "../client-scout-drone/client-scout-drone-hud.js";

const withReport = () => {
  const state = createInitialState();
  state.me = "me";
  state.authSessionReady = true;
  state.mapPrep = null;
  state.changelog.open = false;
  state.tiles.set("1,1", { x: 1, y: 1, terrain: "LAND", ownerId: "me", afc: { ownerId: "me", status: "active" } } as Tile);
  state.scoutDroneReport = { at: 1_000, explored: 12, targetX: 2, targetY: 2, towns: 0, docks: 0, waystations: 0, resourceTiles: 0, resourcesSighted: [], planetaryDefenseTiles: 0, empiresSighted: [], finds: [] } as unknown as NonNullable<typeof state.scoutDroneReport>;
  return state;
};
const deps = (now: number) => ({ send: vi.fn(() => true), rerender: vi.fn(), focus: vi.fn(), now: () => now });
const reportShown = (): boolean => document.getElementById("scout-report-card")?.style.display === "flex";
const openSheet = (): HTMLElement => {
  const sheet = document.createElement("div");
  sheet.id = "hud-v2-tile";
  document.body.append(sheet);
  return sheet;
};

describe("one box at a time over the phone's map", () => {
  afterEach(() => {
    document.getElementById("hud-v2-tile")?.remove();
    document.body.className = "";
  });

  it("holds the drone report while a tile sheet is open, and gives it its time back", () => {
    document.body.classList.add("hud-v2-compact");
    const state = withReport();
    renderScoutDroneHud(state, deps(2_000));
    expect(reportShown()).toBe(true);
    expect(document.body.classList.contains("scout-report-up")).toBe(true);
    const sheet = openSheet();
    renderScoutDroneHud(state, deps(3_000));
    expect(reportShown()).toBe(false);
    expect(document.body.classList.contains("scout-report-up")).toBe(false);
    sheet.remove();
    renderScoutDroneHud(state, deps(300_000)); // long past its 90 s, but it was covered for nearly all of it
    expect(reportShown()).toBe(true);
  });

  // Six-player playtest 2027-01-01 (pt-explorer): a read report came back after every tile the player looked at.
  it("lets go of a read report when a tile sheet opens, and keeps one there was no time to read", () => {
    document.body.classList.add("hud-v2-compact");
    const unread = withReport();
    renderScoutDroneHud(unread, deps(2_000));
    const sheet = openSheet();
    renderScoutDroneHud(unread, deps(3_000));
    expect(unread.scoutDroneReport).toBeDefined();
    sheet.remove();
    const read = withReport();
    renderScoutDroneHud(read, deps(2_000));
    openSheet();
    renderScoutDroneHud(read, deps(9_000));
    expect(read.scoutDroneReport).toBeUndefined();
  });

  it("keeps the report over the map beside a sheet on a desktop, which has room for both", () => {
    openSheet();
    renderScoutDroneHud(withReport(), deps(2_000));
    expect(reportShown()).toBe(true);
  });

  it("names every box that waits, on phones only", () => {
    const css = readFileSync(`${process.cwd()}/src/client-map-box/client-map-box.css`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const box of [".afc-upgrade-ready-layer", ".map-tip-pin-layer", ".hcb-root", ".waystation-toast-layer", "#tutorial-guide-root", "#scout-report-card"]) expect(css).toContain(box);
    for (const rule of css.split("\n").filter((line) => line.startsWith("body"))) expect(rule).toContain("body.hud-v2-compact");
  });
});
