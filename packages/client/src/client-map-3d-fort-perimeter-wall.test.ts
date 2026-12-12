import { afterEach, describe, expect, it, vi } from "vitest";
import { InstancedMesh, Matrix4, Scene, Vector3 } from "three";
import { createFortPerimeterWallOverlay3D } from "./client-map-3d-fort-perimeter-wall.js";
import { FORT_PERIMETER_COLLAPSE_MS, fortPerimeterCollapses } from "./client-fort-perimeter/client-fort-perimeter-collapse.js";
import type { Tile } from "./client-types.js";

const NOW = 5_000_000;
const state = { tiles: new Map<string, Tile>(), tilesRevision: 0, chunkFullCount: 0, dormantStructures: [] };

afterEach(() => {
  fortPerimeterCollapses.clear();
  vi.useRealTimers();
});

describe("3D fort perimeter wall collapse", () => {
  it("tips a lost wall outward, sinks it, and drops it once fallen", () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const scene = new Scene();
    const overlay = createFortPerimeterWallOverlay3D(scene, 64);
    fortPerimeterCollapses.record([{ key: "3,4", x: 3, y: 4, edges: { north: true, east: false, south: false, west: false, variant: "FORT" } }], NOW);
    overlay.begin(state);
    overlay.addTile({ x: 3, y: 4, terrain: "LAND" } as Tile, 0, 0, 0);
    overlay.commit();
    // The only drawn instance: the falling segment (battlements are not drawn on a falling wall).
    const drawn = scene.children.filter((c): c is InstancedMesh => c instanceof InstancedMesh && c.count > 0);
    expect(drawn.map((mesh) => mesh.count)).toEqual([1]);
    const wall = drawn[0]!;

    vi.setSystemTime(NOW + FORT_PERIMETER_COLLAPSE_MS * 0.75);
    overlay.tick();
    const m = new Matrix4();
    wall.getMatrixAt(0, m);
    const position = new Vector3().setFromMatrixPosition(m);
    expect(position.y).toBeLessThan(0); // sunk below its old centre (0.04)
    const up = new Vector3(0, 1, 0).applyMatrix4(m.setPosition(0, 0, 0));
    expect(up.z).toBeLessThan(0); // a north wall falls north (-z), out of the old walled area

    vi.setSystemTime(NOW + FORT_PERIMETER_COLLAPSE_MS);
    overlay.tick();
    expect(wall.count).toBe(0);
    overlay.dispose();
  });
});
