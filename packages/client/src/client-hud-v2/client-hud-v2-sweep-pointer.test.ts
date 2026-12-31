// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { TechInfo, Tile } from "../client-types.js";
import { upkeepSuffixFor } from "../client-structure-upkeep-text/client-structure-upkeep-text.js";
import { manifestDetailHtml } from "./client-hud-v2-manifest.js";
import { sweepPointerClick, sweepTower } from "./client-hud-v2-sweep-pointer.js";

const augury = { id: "beacon-towers", name: "Augury Office", tier: 2, branch: "aether", description: "", mods: {}, effects: { unlockSurveySweep: true }, requirements: { gold: 40, resources: {}, checklist: [], canResearch: false } } as unknown as TechInfo;
const detail = (tower?: { x: number; y: number }): string =>
  manifestDetailHtml({ techs: [augury], owned: new Set([augury.id]), selectedId: augury.id, closedLanes: new Set(), gold: 0, choices: new Set(), afcTier: 2, sweepTower: tower });

// Regression (fast playtest runs 16 and 17, pt-techtree): Augury Office only turned green, and its sweep was never found.
describe("a commissioned Survey Sweep leads to its tower", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("puts the way to your Aether Tower where Commissioned stood", () => {
    document.body.innerHTML = detail({ x: 7, y: 9 });
    expect(document.body.textContent).toContain("on your Aether Tower's tile, under Aether");
    const went: number[][] = [];
    expect(sweepPointerClick(document.querySelector("[data-v2-sweep-x]")!, (x, y) => went.push([x, y]))).toBe(true);
    expect(went).toEqual([[7, 9]]);
    expect(detail()).toContain("Commissioned");
  });

  it("finds your nearest working tower, once the sweep is yours", () => {
    const state = createInitialState();
    state.me = "me";
    Object.assign(state, { camX: 10, camY: 10 });
    const tower = (x: number, ownerId: string, status = "active"): void => { state.tiles.set(`${x},10`, { x, y: 10, terrain: "LAND", ownerId, observatory: { ownerId, status } } as Tile); };
    tower(11, "rival"); tower(12, "me", "under_construction"); tower(15, "me"); tower(40, "me");
    expect(sweepTower(state)).toBeUndefined();
    state.techIds = ["beacon-towers"];
    expect(sweepTower(state)).toEqual({ x: 15, y: 10 });
  });
});

// Regression (fast playtest run 17, pt-techtree): with the Starter Resonance Cell the build row still asked for the slot it waives.
it("asks no crystal slot for a tower the Resonance Cell powers", () => {
  expect(upkeepSuffixFor("OBSERVATORY", 0, undefined, 1)).toBe("");
  expect(upkeepSuffixFor("OBSERVATORY", 1, undefined, 1)).toContain("CRYSTAL slot");
  expect(upkeepSuffixFor("OBSERVATORY", 0)).toContain("1 CRYSTAL slot");
});
