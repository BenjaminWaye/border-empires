import { describe, expect, it } from "vitest";
import { InstancedMesh, Matrix4, Scene, Vector3 } from "three";
import { SIEGE_RANGE_BY_VARIANT } from "@border-empires/shared";

const BATTERY_RANGE = SIEGE_RANGE_BY_VARIANT.SIEGE_BATTERY;
import type { Tile } from "./client-types.js";
import { createSiegeRangeOverlay3D } from "./client-map-3d-siege-range-overlay.js";

const state = {
  me: "me",
  tiles: new Map<string, Tile>([["20,20", { x: 20, y: 20, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", siegeBattery: { ownerId: "me", status: "active", variant: "SIEGE_BATTERY" } }]]),
  tilesRevision: 9_001,
  chunkFullCount: 0
};
const at = (mesh: InstancedMesh, i: number): Vector3 => {
  const m = new Matrix4();
  mesh.getMatrixAt(i, m);
  return new Vector3().setFromMatrixPosition(m);
};

describe("3D siege range outline", () => {
  it("lays two dashes along an outer edge and an arrowhead just outside it", () => {
    const scene = new Scene();
    const overlay = createSiegeRangeOverlay3D(scene, 64);
    overlay.begin(state);
    const y = 20 - BATTERY_RANGE;
    overlay.addTile({ x: 20, y: 20, terrain: "LAND" }, 0.5, 0.5, 0); // inside: nothing
    overlay.addTile({ x: 22, y, terrain: "LAND" }, 10.5, 5.5, 1); // north edge, arrowhead tile (22 mod 3 = 1)
    overlay.commit();
    const [dashes, chevrons] = scene.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh);
    expect(dashes!.count).toBe(2);
    expect(at(dashes!, 0).z).toBeCloseTo(5);
    expect(at(dashes!, 0).x).toBeCloseTo(10.25);
    expect(at(dashes!, 1).x).toBeCloseTo(10.75);
    expect(chevrons!.count).toBe(1);
    expect(at(chevrons!, 0).z).toBeLessThan(5); // outside the range, to the north
    overlay.dispose();
    expect(scene.children).toHaveLength(0);
  });

  // Review of #3328: the outline was only fed tiles that survived the 3D
  // loop's fog / sea / mountain skips, leaving holes. Any known tile counts.
  it("outlines a fogged or sea edge tile like any other", () => {
    const scene = new Scene();
    const overlay = createSiegeRangeOverlay3D(scene, 64);
    overlay.begin(state);
    overlay.addTile({ x: 20 + BATTERY_RANGE, y: 20, terrain: "SEA", fogged: true }, 3.5, 3.5, -0.2);
    overlay.commit();
    const [dashes] = scene.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh);
    expect(dashes!.count).toBe(2);
    overlay.dispose();
  });
});
