import { describe, expect, it } from "vitest";
import { InstancedMesh, Matrix4, Scene, Vector3 } from "three";
import { OUTPOST_AURA_RADIUS } from "@border-empires/shared";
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
    const y = 20 - OUTPOST_AURA_RADIUS;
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
});
