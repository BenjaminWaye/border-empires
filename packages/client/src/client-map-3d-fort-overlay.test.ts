import { describe, expect, it } from "vitest";
import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Scene, Vector3 } from "three";
import type { ConstructionSite } from "./client-construction-phase/client-construction-phase.js";
import { createFortOverlay } from "./client-map-3d-fort-overlay.js";

const instancedMeshesIn = (scene: Scene): InstancedMesh[] =>
  scene.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh);

// Regression for a live bug: createFortOverlay's addInstance only emitted
// FORT / PALISADE / SIEGE_BATTERY pieces, so a built Titanium or Thunder
// Bastion went completely unrendered on the 3D map even though the tile state
// had the active structure. Each handled fort variant must draw its own
// wall/tower silhouette (closed = 4 walls + 4 towers; a gate omits 1 wall).
describe("createFortOverlay variant wiring", () => {
  it("draws TITANIUM_BASTION and THUNDER_BASTION pieces instead of dropping them", () => {
    const scene = new Scene();
    const overlay = createFortOverlay(scene, 4);
    overlay.addInstance(0, 0, 0, "TITANIUM_BASTION", "CLOSED");
    overlay.addInstance(2, 0, 0, "THUNDER_BASTION", "NORTH");
    overlay.commit();
    const pieces = instancedMeshesIn(scene).reduce((total, mesh) => total + mesh.count, 0);
    expect(pieces).toBe(8 + 7);
    overlay.dispose();
  });

  it("drops every open wall but keeps the corner towers", () => {
    const scene = new Scene();
    const overlay = createFortOverlay(scene, 4);
    overlay.addInstance(0, 0, 0, "FORT", "EAST_WEST");
    overlay.addInstance(2, 0, 0, "PALISADE", "NORTH_EAST_SOUTH_WEST");
    overlay.commit();
    const pieces = instancedMeshesIn(scene).reduce((total, mesh) => total + mesh.count, 0);
    expect(pieces).toBe((2 + 4) + (0 + 4));
    overlay.dispose();
  });

  it("drops the walls on the open sides, not just the right number of walls", () => {
    const scene = new Scene();
    const overlay = createFortOverlay(scene, 4);
    overlay.addInstance(0, 0, 0, "FORT", "EAST_WEST");
    overlay.commit();
    const wallPositions = instancedMeshesIn(scene)
      .filter((mesh) => mesh.geometry instanceof BoxGeometry && Math.max(mesh.geometry.parameters.width, mesh.geometry.parameters.depth) > 0.5)
      .flatMap((mesh) =>
        Array.from({ length: mesh.count }, (_, i) => {
          const matrix = new Matrix4();
          mesh.getMatrixAt(i, matrix);
          return new Vector3().setFromMatrixPosition(matrix);
        })
      );
    // East and west are open, so only the north and south walls remain.
    expect(wallPositions).toHaveLength(2);
    for (const position of wallPositions) {
      expect(Math.abs(position.x)).toBeLessThan(0.01);
      expect(Math.abs(position.z)).toBeGreaterThan(0.3);
    }
    overlay.dispose();
  });

  it("renders bastions with their own metal meshes, not the stone or wood fort meshes", () => {
    const scene = new Scene();
    const overlay = createFortOverlay(scene, 4);
    overlay.addInstance(0, 0, 0, "TITANIUM_BASTION", "CLOSED");
    overlay.addInstance(2, 0, 0, "THUNDER_BASTION", "CLOSED");
    overlay.commit();
    const rendered = instancedMeshesIn(scene).filter((mesh) => mesh.count > 0);
    expect(rendered.length).toBeGreaterThan(0);
    for (const mesh of rendered) {
      const color = (mesh.material as MeshStandardMaterial).color.getHexString();
      expect(color).not.toBe("aea99c"); // stone fort wall/tower
      expect(color).not.toBe("8a6a47"); // palisade wall/tower
    }
    overlay.dispose();
  });
});

// SIEGE_BATTERY renders as a single armored siege machine (black-iron hull,
// brass trim, forward cannon, rotating aether targeting head) built by the
// dedicated client-map-3d-siege-machine-overlay.ts module and parented under
// a "siege-machine-overlay" group — not the old watchtower/catapult pieces.
describe("createFortOverlay siege battery machine", () => {
  const MACHINE_GROUP = "siege-machine-overlay";

  const machineMeshes = (scene: Scene): InstancedMesh[] => {
    const group = scene.getObjectByName(MACHINE_GROUP);
    expect(group).toBeDefined();
    return group!.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh);
  };

  it("places the detailed gun carriage with shadows for one SIEGE_BATTERY instance", () => {
    const scene = new Scene();
    const overlay = createFortOverlay(scene, 4);
    overlay.addInstance(0, 0, 0, "SIEGE_BATTERY", "CLOSED", 5, 9);
    overlay.commit();
    const meshes = machineMeshes(scene);
    expect(meshes.length).toBeGreaterThan(0);
    const totalParts = meshes.reduce((total, mesh) => total + mesh.count, 0);
    expect(totalParts).toBeGreaterThan(5);
    expect(totalParts).toBeLessThan(20);
    for (const mesh of meshes) {
      expect(mesh.count).toBeGreaterThanOrEqual(1);
      expect(mesh.castShadow).toBe(!mesh.name.endsWith("-glow"));
      expect(mesh.receiveShadow).toBe(mesh.castShadow);
    }
    overlay.dispose();
    expect(scene.getObjectByName(MACHINE_GROUP)).toBeUndefined();
  });

  it("spins the aether head on tick() and leaves the static hull parked", () => {
    const scene = new Scene();
    const overlay = createFortOverlay(scene, 4);
    overlay.addInstance(0, 0, 0, "SIEGE_BATTERY", "CLOSED", 1, 2);
    overlay.commit();
    const headMesh = scene.getObjectByName("siege-battery-sensor-metal") as InstancedMesh | undefined;
    const hullMesh = scene.getObjectByName("siege-battery-frame-metal") as InstancedMesh | undefined;
    expect(headMesh).toBeDefined();
    expect(hullMesh).toBeDefined();
    const beforeHead = new Float32Array(headMesh!.instanceMatrix.array);
    const beforeHull = new Float32Array(hullMesh!.instanceMatrix.array);
    overlay.tick(1000);
    expect(new Float32Array(headMesh!.instanceMatrix.array)).not.toEqual(beforeHead);
    expect(new Float32Array(hullMesh!.instanceMatrix.array)).toEqual(beforeHull);
    overlay.dispose();
  });
});
describe("createFortOverlay breached fort", () => {
  it("draws a breached fort from its own pieces: two wall stubs, a snapped tower and its fallen top, spilled stone", () => {
    const scene = new Scene();
    const overlay = createFortOverlay(scene, 4);
    const layout = overlay.addInstance(0, 0, 0, "FORT", "CLOSED", 0, 0, undefined, undefined, false, 9);
    overlay.commit();
    expect(layout?.direction).toBeDefined();
    const stone = instancedMeshesIn(scene).filter((mesh) =>
      mesh.material instanceof MeshStandardMaterial && mesh.material.color.getHexString() === "aea99c" && mesh.count > 0
    );
    const walls = stone.filter((mesh) => mesh.geometry instanceof BoxGeometry && mesh.geometry.parameters.width !== 1 && Math.max(mesh.geometry.parameters.width, mesh.geometry.parameters.depth) > 0.5);
    // Three whole walls plus the smashed one's two stubs.
    expect(walls.reduce((total, mesh) => total + mesh.count, 0)).toBe(5);
    const towers = instancedMeshesIn(scene).find((mesh) => mesh.geometry instanceof BoxGeometry && mesh.geometry.parameters.height > 0.5 && mesh.count > 0);
    expect(towers?.count).toBe(5);
    const blocks = stone.find((mesh) => mesh.geometry instanceof BoxGeometry && mesh.geometry.parameters.width === 1);
    expect(blocks?.count).toBe(layout!.blocks.length);
    overlay.dispose();
  });

  it("leaves a fort under construction unbreached", () => {
    const scene = new Scene();
    const overlay = createFortOverlay(scene, 4);
    const site = { visibleBands: 2 } as unknown as ConstructionSite;
    expect(overlay.addInstance(0, 0, 0, "FORT", "CLOSED", 0, 0, undefined, { site, keepStanding: false }, false, 9)).toBeUndefined();
    overlay.dispose();
  });
});
