import { forestTreeKeepSlot } from "../client-map-3d-forest-structure-gate.js";
import { LAYOUTS, tileHash } from "../client-map-3d-forest.js";
import { InstancedMesh, Matrix4, MeshStandardMaterial, Scene } from "three";
import { describe, expect, it } from "vitest";
import { createHillTerrain } from "../client-map-3d-hills.js";
import { computeBattlePose, computeSkirmishPose, LINEUP_MS, MARCH_MS } from "../client-map-3d-popup-marine/popup-marine-timeline.js";
import type { Tile } from "../client-types.js";
import { flatPost, postFor } from "./post.js";
import { createPostBatch } from "./post-3d.js";

const tile: Tile = { x: 10, y: 20, ownerId: "house", ownershipState: "SETTLED", terrain: "LAND" };

describe("garrison posts", () => {
  it("only marks garrisoned, unbuilt land", () => {
    expect(postFor(tile)).toEqual(flatPost(10, 20));
    for (const field of ["town", "afc", "fort", "siegeBattery", "economicStructure", "observatory", "naturalWonder", "dock", "waystation", "watchtower"]) {
      expect(postFor({ ...tile, [field]: {} })).toBeUndefined();
    }
    expect(postFor({ ...tile, ownershipState: "FRONTIER" })).toBeUndefined();
    expect(postFor({ ...tile, fogged: true })).toBeUndefined();
    expect(postFor({ ...tile, optimisticPending: "structure_build" })).toBeUndefined();
  });

  it("stays inside the tile and separates neighboring flat posts", () => {
    for (let x = 0; x < 20; x++) {
      for (let y = 0; y < 20; y++) {
        const p = flatPost(x, y);
        expect(Math.max(Math.abs(p.localX), Math.abs(p.localZ))).toBeLessThan(0.26);
        for (const [dx, dz] of [[1, 0], [0, 1], [1, 1], [1, -1]] as const) {
          const q = flatPost(x + dx, y + dz);
          expect(Math.hypot(dx + q.localX - p.localX, dz + q.localZ - p.localZ)).toBeGreaterThan(0.7);
        }
      }
    }
  });

  it("only clears trees that crowd the fort", () => {
    const layout = LAYOUTS[tileHash(10, 20, 7, LAYOUTS.length)]!;
    const keep = forestTreeKeepSlot(tile, undefined, 10, 20, () => ({
      localX: layout[0]!.ox, localZ: layout[0]!.oz
    }))!;
    expect(keep(0)).toBe(false);
    expect(layout.filter((_, i) => keep(i)).length).toBeGreaterThan(4);
  });

  it("uses the highest rendered hill vertex, then clears both batches on rebuild", () => {
    const scene = new Scene();
    const material = new MeshStandardMaterial();
    const hills = createHillTerrain(scene, 4, material);
    const input = {
      camX: 10, camY: 20, halfW: 0, halfH: 0, worldWidth: 64, worldHeight: 64,
      tileKindAt: () => "GRASS" as const,
      isHillsAt: (x: number, y: number) => x === 10 && y === 20
    };
    hills.rebuild(input);
    const p = postFor(tile, hills.summitAt)!;
    const vertices = hills.mesh.geometry.getAttribute("position");
    const top = Array.from({ length: 121 }, (_, i) => i).reduce((a, b) => vertices.getY(a) > vertices.getY(b) ? a : b);
    expect(p.surfaceY).toEqual(vertices.getY(top));
    expect(p.localX + 0.5).toBeCloseTo(vertices.getX(top));
    expect(p.localZ + 0.5).toBeCloseTo(vertices.getZ(top));
    const batch = createPostBatch(scene, 4);
    batch.add(0.5, 0.5, 0, p);
    batch.commit();
    const mesh = scene.children.find((child): child is InstancedMesh => child instanceof InstancedMesh)!;
    const matrix = new Matrix4();
    mesh.getMatrixAt(0, matrix);
    expect(matrix.elements[13]).toEqual(p.surfaceY);
    batch.clear();
    expect(mesh.count).toBe(0);
    hills.rebuild({ ...input, isHillsAt: () => false });
    expect(hills.summitAt(10, 20)).toBeUndefined();
    batch.dispose();
    hills.dispose();
    material.dispose();
  });

  it("sends defenders from the post to their firing positions on both clocks", () => {
    const battle = {
      srcWorldX: -1, srcWorldZ: 0, tgtWorldX: 0, tgtWorldZ: 0, srcSurfaceY: 0, tgtSurfaceY: 0,
      attackerColor: "#fff", defenderColor: "#333", startAt: 0, hashSeed: 93, attackerWon: false,
      clashAt: LINEUP_MS + MARCH_MS, endAt: 10000, fromSkirmish: false,
      defenderPost: { localX: -0.21, localZ: 0.19, surfaceY: 0.1 }
    };
    for (const pose of [computeSkirmishPose, computeBattlePose]) {
      const at = (t: number) => pose(battle, 1, 0, t, 0.46, 0, 0, 1, -1, 0);
      expect(at(0)).toMatchObject({ localX: -0.21, localZ: 0.19, scale: 0 });
      expect(at(LINEUP_MS + MARCH_MS * 0.45).stance).toBe("run");
      expect(at(battle.clashAt - 1).scale).toBe(1);
      expect(at(battle.clashAt - 1).localX).toBeGreaterThan(0);
    }
  });
});
