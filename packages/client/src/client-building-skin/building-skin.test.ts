import type { PlayerCosmeticSelection } from "@border-empires/shared";
import { InstancedMesh, MeshStandardMaterial, Scene } from "three";
import { describe, expect, it } from "vitest";

import { createFortOverlay } from "../client-map-3d-fort-overlay.js";
import { createTownOverlay } from "../client-map-3d-town-overlay.js";
import { getTownTierGeometry } from "../client-map-3d-town-overlay/town-tier-geometry.js";
import { buildingSkinFor } from "./building-skin.js";
import { buildFortSkinGeometry } from "./fort-skin-geometry.js";
import { getSkinnedTownTierGeometry } from "./town-skin-geometry.js";

const meshes = (scene: Scene): InstancedMesh[] => scene.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh);
const drawn = (scene: Scene, prefix: string): number =>
  meshes(scene).filter((mesh) => mesh.name.startsWith(prefix) && !mesh.name.endsWith("-halo") && mesh.visible).reduce((sum, mesh) => sum + mesh.count, 0);

describe("buildingSkinFor", () => {
  const looks = new Map<string, PlayerCosmeticSelection>([["p1", { buildings: "buildings-void-legion" }], ["p2", { musterFlag: "flag-void-legion" }]]);

  it("reads the owner's buildings cosmetic, and is the default look for anyone else", () => {
    expect(buildingSkinFor(looks, "p1")).toBe("void-legion");
    expect(buildingSkinFor(looks, "p2")).toBe("default");
    expect(buildingSkinFor(looks, undefined)).toBe("default");
    expect(buildingSkinFor(undefined, "p1")).toBe("default");
  });
});

describe("skinned town geometry", () => {
  it("shares the default bake's vertices and changes only colours", () => {
    const base = getTownTierGeometry("CITY");
    const skinned = getSkinnedTownTierGeometry("CITY", "void-legion");
    expect(skinned.body.getAttribute("position")).toBe(base.body.getAttribute("position"));
    expect(skinned.body.index).toBe(base.body.index);
    expect(skinned.body.getAttribute("color")).not.toBe(base.body.getAttribute("color"));
    // Matte black armour: every body vertex darker than the default bake's.
    const colors = skinned.body.getAttribute("color");
    let brightest = 0;
    for (let i = 0; i < colors.count; i += 1) brightest = Math.max(brightest, colors.getX(i), colors.getY(i), colors.getZ(i));
    expect(brightest).toBeLessThan(0.4);
    expect(getSkinnedTownTierGeometry("CITY", "void-legion")).toBe(skinned);
  });
});

describe("town overlay with a building skin", () => {
  it("makes no skinned meshes until a skinned town is added, then draws it in them", () => {
    const scene = new Scene();
    const overlay = createTownOverlay(scene, 4);
    const before = scene.children.length;
    overlay.addInstance(0, 0, 0, "CITY", 1, 1);
    overlay.commit();
    expect(scene.children.length).toBe(before);
    overlay.clear();
    overlay.addInstance(0, 0, 0, "CITY", 1, 1, false, undefined, "void-legion");
    overlay.addInstance(1, 0, 0, "TOWN", 2, 1, true, undefined, "void-legion");
    overlay.commit();
    expect(drawn(scene, "town-void-legion-CITY")).toBeGreaterThan(0);
    expect(drawn(scene, "town-still-void-legion-TOWN")).toBeGreaterThan(0);
    expect(drawn(scene, "town-CITY")).toBe(0);
    const plinth = meshes(scene).find((mesh) => mesh.name === "town-void-legion-CITY-plinth")!;
    expect((plinth.material as MeshStandardMaterial).customProgramCacheKey()).toContain("void-legion");
    expect((plinth.material as MeshStandardMaterial).customProgramCacheKey()).toContain("town-grow");
    overlay.dispose();
  });
});

describe("fort overlay with a building skin", () => {
  it("draws every fort tier in its own skinned meshes, with the same piece count, and halos that follow them", () => {
    const scene = new Scene();
    const overlay = createFortOverlay(scene, 4);
    overlay.addInstance(0, 0, 0, "FORT", "CLOSED", 0, 0, undefined, undefined, false, undefined, "void-legion");
    overlay.addInstance(2, 0, 0, "THUNDER_BASTION", "NORTH", 2, 0, undefined, undefined, false, undefined, "void-legion");
    overlay.addInstance(4, 0, 0, "FORT", "CLOSED");
    overlay.commit();
    expect(drawn(scene, "fort-void-legion-FORT")).toBe(8);
    expect(drawn(scene, "fort-void-legion-THUNDER_BASTION")).toBe(7);
    const defaultPieces = meshes(scene).filter((mesh) => !mesh.name.startsWith("fort-")).reduce((sum, mesh) => sum + mesh.count, 0);
    expect(defaultPieces).toBe(8);
    const halos = meshes(scene).filter((mesh) => mesh.name === "fort-void-legion-FORT-halo" && mesh.visible);
    expect(halos.reduce((sum, mesh) => sum + mesh.count, 0)).toBe(8);
    // Each tier keeps its own look inside the skin.
    const body = (tier: string) => (meshes(scene).find((mesh) => mesh.name === `fort-void-legion-${tier}`)!.material as MeshStandardMaterial).color.getHexString();
    expect(body("FORT")).not.toBe(body("THUNDER_BASTION"));
    overlay.clear();
    overlay.commit();
    expect(drawn(scene, "fort-void-legion")).toBe(0);
    overlay.dispose();
    expect(meshes(scene).some((mesh) => mesh.name.startsWith("fort-void-legion"))).toBe(false);
  });

  it("keeps the default wall's footprint and height, so the silhouette is unchanged", () => {
    const geometry = buildFortSkinGeometry({ wallLength: 0.86, wallHeight: 0.42, wallThickness: 0.08, towerSide: 0.16, towerHeight: 0.58 });
    const box = geometry.wallAlongX.boundingBox!;
    expect(box.max.x - box.min.x).toBeCloseTo(0.86, 5);
    expect(box.max.y - box.min.y).toBeCloseTo(0.42, 5);
    // Detail stands no more than a hair proud of the faces.
    expect(box.max.z - box.min.z).toBeLessThan(0.08 * 1.35);
    const tower = geometry.tower.boundingBox!;
    expect(tower.max.y - tower.min.y).toBeLessThan(0.58 + 0.02);
    expect(geometry.wallAlongX.getAttribute("skinGlow")).toBeDefined();
  });
});

describe("dock overlay with a building skin", () => {
  it("draws a skinned quay and slipway through their own meshes, with no brass", async () => {
    const { createDockOverlay } = await import("../client-map-3d-dock-overlay.js");
    const scene = new Scene();
    const overlay = createDockOverlay(scene, 4);
    overlay.addInstance(0, 0, 0, 0, 0, 0, "void-legion");
    overlay.addSlipway(1, 0, 0, 0, "full", "void-legion");
    overlay.addInstance(2, 0, 0, 0, 2, 0);
    overlay.commit();
    const all: InstancedMesh[] = [];
    overlay.group.traverse((object) => { if (object instanceof InstancedMesh) all.push(object); });
    const count = (prefix: string) => all.filter((mesh) => mesh.name.startsWith(prefix) && mesh.visible).reduce((sum, mesh) => sum + mesh.count, 0);
    expect(count("dock-void-legion-quay")).toBeGreaterThan(0);
    expect(count("dock-void-legion-slipway")).toBeGreaterThan(0);
    expect(count("dock-quay")).toBeGreaterThan(0);
    expect(count("dock-slipway")).toBe(0);
    const brass = all.find((mesh) => mesh.name === "dock-void-legion-quay-brass");
    if (brass) expect((brass.material as MeshStandardMaterial).color.getHexString()).not.toMatch(/^[c-f][0-9a-f][89a-f]/);
    overlay.dispose();
  });
});
