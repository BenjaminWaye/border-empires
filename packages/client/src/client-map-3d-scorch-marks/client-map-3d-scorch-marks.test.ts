import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Group, InstancedMesh } from "three";
import { SCORCH_MARK_LIFETIME_MS, type ScorchMark } from "@border-empires/shared";
import { RENDER_ORDER } from "../client-map-3d-render-order.js";
import { CRATER_DECAL_TILES, MAX_SCORCH_DECALS, createScorchMarkLayer3D } from "./client-map-3d-scorch-marks.js";

const NOW = 5 * SCORCH_MARK_LIFETIME_MS;
const mark = (x: number, y: number, occurredAt = NOW - 1000): ScorchMark => ({ x, y, occurredAt, source: "bombard" });
const place = (x: number, y: number) => ({ sceneX: x, sceneZ: y, surfaceY: 0.2 });

describe("3D scorch mark decals", () => {
  it("lays one decal per live mark on its tile surface, skipping expired and unplaced ones", () => {
    const parent = new Group();
    const layer = createScorchMarkLayer3D(parent);
    layer.sync([mark(1, 2), mark(3, 4, NOW - SCORCH_MARK_LIFETIME_MS - 1), mark(9, 9)], NOW, (x, y) => (x === 9 ? undefined : place(x, y)));
    expect(layer.liveCount()).toBe(1);
    const mesh = layer.group.children[0] as InstancedMesh;
    const e = mesh.instanceMatrix.array;
    expect([e[12], e[13]! > 0.2, e[14]]).toEqual([1, true, 2]);
    expect((mesh.geometry.getAttribute("aFade").array as Float32Array)[0]).toBe(1);
    expect((mesh.geometry.getAttribute("aHeat").array as Float32Array)[0]).toBeGreaterThan(0.9);
    layer.dispose();
    expect(parent.children).toHaveLength(0);
  });

  it("draws a Worldbreaker crater over its whole 3x3, after the burns round its rim", () => {
    const layer = createScorchMarkLayer3D(new Group());
    layer.sync([{ ...mark(5, 5), source: "crater" }, { ...mark(6, 5), source: "siege_engine" }], NOW, place);
    const mesh = layer.group.children[0] as InstancedMesh;
    const craterFlags = mesh.geometry.getAttribute("aCrater").array as Float32Array;
    expect([craterFlags[0], craterFlags[1]]).toEqual([0, 1]);
    const e = mesh.instanceMatrix.array;
    // Second instance: the crater, centred on its tile and CRATER_DECAL_TILES wide.
    expect([e[16 + 12], e[16 + 14]]).toEqual([5, 5]);
    expect(Math.hypot(e[16]!, e[16 + 2]!)).toBeCloseTo(CRATER_DECAL_TILES, 5);
    expect(CRATER_DECAL_TILES).toBeGreaterThan(3);
  });

  // Owner, 2026-12-25: the crater drew under the territory tint, so it showed as a pale purple smear.
  it("covers the owner tint but stays under rivers and fog", () => {
    const mesh = createScorchMarkLayer3D(new Group()).group.children[0] as InstancedMesh;
    expect(mesh.renderOrder).toBeGreaterThan(RENDER_ORDER.ownershipSettled);
    expect(mesh.renderOrder).toBeGreaterThan(RENDER_ORDER.ownershipFrontier);
    // An attack, claim or settle on burnt ground must still show.
    for (const live of [RENDER_ORDER.settle, RENDER_ORDER.frontierClaimPlate, RENDER_ORDER.defensibility, RENDER_ORDER.attack, RENDER_ORDER.siphonDrain]) {
      expect(mesh.renderOrder).toBeLessThan(live);
    }
    expect(mesh.renderOrder).toBeLessThan(RENDER_ORDER.riverWater);
    expect(mesh.renderOrder).toBeLessThan(RENDER_ORDER.fogDarkenSettled);
  });

  it("never exceeds its instance budget", () => {
    const layer = createScorchMarkLayer3D(new Group());
    const marks = Array.from({ length: MAX_SCORCH_DECALS + 50 }, (_, i) => mark(i, 0));
    layer.sync(marks, NOW, place);
    expect(layer.liveCount()).toBe(MAX_SCORCH_DECALS);
    layer.sync([], NOW, place);
    expect(layer.liveCount()).toBe(0);
  });

  // Review of PR #3342: a map full of burns filled the budget before the crater was reached, dropping it.
  it("keeps a slot for a crater even when burns fill the budget", () => {
    const layer = createScorchMarkLayer3D(new Group());
    const burns = Array.from({ length: MAX_SCORCH_DECALS + 50 }, (_, i) => mark(i, 0));
    layer.sync([...burns, { ...mark(5, 5), source: "crater" }], NOW, place);
    const mesh = layer.group.children[0] as InstancedMesh;
    expect(layer.liveCount()).toBe(MAX_SCORCH_DECALS);
    expect((mesh.geometry.getAttribute("aCrater").array as Float32Array)[MAX_SCORCH_DECALS - 1]).toBe(1);
  });

  // Review of PR #3290: the layer's geometry and shader were never freed when the 3D renderer was torn down
  // (renderer toggle, context loss). The renderer needs WebGL, so like the anchored-fx guard this reads the wiring.
  it("is freed with the 3D renderer", () => {
    const read = (relative: string): string => readFileSync(new URL(relative, import.meta.url), "utf8");
    expect(read("../client-map-3d/client-map-3d-fx-cast-overlays.ts")).toMatch(/disposeScorchMarks: scorchMarks\.dispose/);
    expect(read("../client-map-3d/client-map-3d.ts")).toMatch(/disposeScorchMarks\(\);/);
  });
});
