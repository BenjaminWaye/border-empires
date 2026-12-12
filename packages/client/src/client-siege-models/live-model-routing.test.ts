import { afterEach, describe, expect, it, vi } from "vitest";
import { InstancedMesh, Scene } from "three";
import type { Tile } from "../client-types.js";
import { createFortOverlay } from "../client-map-3d-fort-overlay.js";
import { createSiegeTowerOverlay } from "../client-map-3d-siege-tower-overlay.js";
import { createUmbriteExtractionRigOverlay } from "../client-map-3d-umbrite-extraction-rig.js";
import { addFortificationInstancesForTile } from "../client-map-3d-fortification-instances.js";
import { addRawResourceInstance } from "../client-map-3d-raw-resource-dispatch/client-map-3d-raw-resource-dispatch.js";
import { refinedDepositAt } from "../client-refineries/refinery-scene.js";

vi.mock("../client-refineries/refinery-scene.js", () => ({ refinedDepositAt: vi.fn(() => undefined) }));
afterEach(() => vi.mocked(refinedDepositAt).mockReturnValue(undefined));

// Exercise the live dispatchers with production meshes, not only gallery factories.
describe.each(["SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"] as const)("live %s hookup", variant => {
  it.each(["active", "under_construction", "removing", "remembered"] as const)("routes and preserves %s animation state", status => {
    const scene = new Scene(), fort = createFortOverlay(scene, 2), tower = createSiegeTowerOverlay(scene, 2, () => "structure");
    const tile: Tile = { x: 2, y: 3, terrain: "LAND", siegeBattery: { ownerId: "p", status: status === "remembered" ? "active" : status, variant } };
    addFortificationInstancesForTile(tile, { x: 0, z: 0, surfaceY: 0.2, wx: 2, wy: 3 }, {
      fortOverlay: fort, siegeTowerOverlay: tower, relayBeaconOverlay: { addInstance: vi.fn() }, contactShadowOverlay: { addShadow: vi.fn() }
    }, { state: { tiles: new Map([["2,3", tile]]), tilesRevision: 1, siegeAimOverrides: new Map() }, keyFor: (x, y) => `${x},${y}`, wrapX: x => x, wrapY: y => y }, 0, status === "remembered");
    fort.commit(); tower.commit();
    const name = variant === "SIEGE_BATTERY" ? "siege-battery-sensor-metal" : variant === "SIEGE_TOWER" ? "siege-tower-weapon-metal" : "DREAD_TOWER:ringA";
    const mesh = scene.getObjectByName(name) as InstancedMesh;
    expect(mesh.count).toBe(1);
    const before = Array.from(mesh.instanceMatrix.array);
    fort.tick(5000); tower.update(5000, () => ({ x: 5, y: 3 }));
    if (status === "active") expect(Array.from(mesh.instanceMatrix.array)).not.toEqual(before);
    else expect(Array.from(mesh.instanceMatrix.array)).toEqual(before);
    fort.dispose(); tower.dispose(); expect(scene.children).toHaveLength(0);
  });
});

it("routes a working Umbrite field to the real rig rather than the bare deposit", () => {
  vi.mocked(refinedDepositAt).mockReturnValue("UMBRITE");
  const scene = new Scene(), rig = createUmbriteExtractionRigOverlay(scene, 2), bare = vi.fn();
  const tile: Tile = { x: 2, y: 3, terrain: "LAND", resource: "UMBRITE" };
  addRawResourceInstance({ farmland: { addInstance: vi.fn() }, fishing: { addInstance: vi.fn() }, titaniumDeposit: { addInstance: vi.fn() },
    umbriteDeposit: { addInstance: bare }, generic: { addInstance: vi.fn() },
    refined: { addInstance: (x, z, y, resource, wx, wy) => { expect(resource).toBe("UMBRITE"); rig.addInstance(x, z, y, wx, wy); } }
  }, "UMBRITE", tile, { sceneX: 0, sceneZ: 0, surfaceY: 0.2, flatOverlayY: 0.1, worldTileX: 2, worldTileY: 3 }, () => undefined);
  rig.commit(); expect(bare).not.toHaveBeenCalled();
  expect(scene.children.some(object => object instanceof InstancedMesh && object.count === 1 && object.geometry.hasAttribute("districtState"))).toBe(true);
  rig.dispose(); expect(scene.children).toHaveLength(0);
});
