import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Scene, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./planetary-defense-camp-assets.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./planetary-defense-camp-assets.js")>();
  return {
    ...actual,
    loadCampModelParts: vi.fn(async () => [
      { geometry: new BoxGeometry(0.5, 0.3, 0.5), material: new MeshStandardMaterial() },
      { geometry: new BoxGeometry(0.2, 0.1, 0.1), material: new MeshStandardMaterial() }
    ])
  };
});

import { createPlanetaryDefenseCampOverlay, PLANETARY_DEFENSE_BANNER_HEIGHT, PLANETARY_DEFENSE_BANNER_OFFSET } from "./planetary-defense-camp-overlay.js";
import { planetaryDefenseCampKind } from "../client-planetary-defense-style.js";
import { tileHasTownIdentity } from "../client-town-identity.js";
import type { Tile } from "../client-types.js";

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const instanced = (scene: Scene, kind: string): InstancedMesh[] =>
  scene.children.filter((c): c is InstancedMesh => c instanceof InstancedMesh && c.name === `planetary-defense-camp-${kind}`);

describe("planetaryDefenseCampKind", () => {
  it("flies only the banner over a captured town or dock, and builds an outpost on open land", () => {
    expect(planetaryDefenseCampKind({ town: { population: 1200 } })).toBe("banner");
    expect(planetaryDefenseCampKind({ dockId: "dock-3" })).toBe("banner");
    expect(planetaryDefenseCampKind({})).toBe("outpost");
    expect(planetaryDefenseCampKind({ dockId: "" })).toBe("outpost");
    expect(planetaryDefenseCampKind({ town: null })).toBe("outpost");
  });

  // Review: a partial payload names the town only by townType; both renderers
  // still draw the town (tileHasTownIdentity), so the camp must not add a pillbox.
  it("agrees with the town renderers: a townType with no town summary is still a town", () => {
    const partial = { x: 0, y: 0, terrain: "LAND", townType: "FARMING", townPopulationTier: "TOWN" } as Tile;
    expect(tileHasTownIdentity(partial)).toBe(true);
    expect(planetaryDefenseCampKind(partial)).toBe("banner");
  });
});

describe("createPlanetaryDefenseCampOverlay", () => {
  let scene: Scene;
  afterEach(() => { scene.clear(); });

  it("instances one copy of every model part per camp, the banner at the town's front corner", async () => {
    scene = new Scene();
    const overlay = createPlanetaryDefenseCampOverlay(scene, 8);
    await flush();
    overlay.addCamp("outpost", 3, -2, 0.2);
    overlay.addCamp("outpost", 5, 1, 0.2);
    overlay.addCamp("banner", -4, 6, 0.18);
    overlay.commit();

    const outposts = instanced(scene, "outpost");
    const banners = instanced(scene, "banner");
    expect(outposts).toHaveLength(2);
    expect(banners).toHaveLength(2);
    for (const mesh of outposts) expect(mesh.count).toBe(2);
    for (const mesh of banners) expect(mesh.count).toBe(1);

    const m = new Matrix4();
    banners[0]!.getMatrixAt(0, m);
    const pos = new Vector3(), scl = new Vector3();
    m.decompose(pos, new Quaternion(), scl);
    // Front-right corner of the town tile, not its middle, where the towers stand.
    expect(pos.x).toBeCloseTo(-4 + PLANETARY_DEFENSE_BANNER_OFFSET.x);
    expect(pos.z).toBeCloseTo(6 + PLANETARY_DEFENSE_BANNER_OFFSET.z);
    expect(PLANETARY_DEFENSE_BANNER_OFFSET.x).toBeGreaterThan(0.2);
    expect(PLANETARY_DEFENSE_BANNER_OFFSET.z).toBeGreaterThan(0.2);
    expect(pos.y).toBeGreaterThan(0.18);
    expect(scl.y).toBeCloseTo(PLANETARY_DEFENSE_BANNER_HEIGHT);
    overlay.dispose();
  });

  // Review: the pier turns toward the water, so a fixed corner could plant the
  // banner through it; a dock's banner stays in the middle.
  it("keeps a dock's banner in the middle of its tile", async () => {
    scene = new Scene();
    const overlay = createPlanetaryDefenseCampOverlay(scene, 4);
    await flush();
    overlay.addCamp("banner", 2, 3, 0, true);
    overlay.commit();
    const m = new Matrix4();
    instanced(scene, "banner")[0]!.getMatrixAt(0, m);
    const pos = new Vector3();
    m.decompose(pos, new Quaternion(), new Vector3());
    expect(pos.x).toBe(2);
    expect(pos.z).toBe(3);
    overlay.dispose();
  });

  it("caps each kind at maxTiles and empties on clear", async () => {
    scene = new Scene();
    const overlay = createPlanetaryDefenseCampOverlay(scene, 2);
    await flush();
    for (let i = 0; i < 5; i++) overlay.addCamp("outpost", i, 0, 0);
    overlay.commit();
    expect(instanced(scene, "outpost")[0]!.count).toBe(2);
    overlay.clear();
    overlay.commit();
    expect(instanced(scene, "outpost")[0]!.count).toBe(0);
    overlay.dispose();
  });

  it("removes its meshes on dispose", async () => {
    scene = new Scene();
    const overlay = createPlanetaryDefenseCampOverlay(scene, 4);
    await flush();
    expect(instanced(scene, "outpost").length).toBeGreaterThan(0);
    overlay.dispose();
    expect(instanced(scene, "outpost")).toHaveLength(0);
    expect(instanced(scene, "banner")).toHaveLength(0);
  });
});
