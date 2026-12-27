import { PerspectiveCamera, Raycaster, Scene, Vector2, Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { centreOf, mapWidth } from "./layout.js";
import { createMarkers } from "./markers.js";

// Only the drawing on the icon needs a real canvas; where it floats does not.
vi.stubGlobal("Path2D", class {});
vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: (_, key) => (key === "measureText" ? () => ({ width: 40 }) : () => undefined), set: () => true }) }) });

it("gives a tap on a floating icon to its own hex, not to the ground behind it", () => {
  // Playtest bug: tapping the leaf above a hex chose the hex behind, which said "You can't build here".
  const grid = { width: 20, height: 12 };
  const scene = new Scene();
  const markers = createMarkers(scene, grid);
  const hex = 5 * 20 + 8;
  markers.set([{ hex, icon: "plants", lift: 1.2 }], () => 0);
  markers.update(0, 12);
  const at = centreOf(grid, hex);
  const camera = new PerspectiveCamera(40, 0.5);
  camera.position.set(at.x, 10, at.z + 8);
  camera.lookAt(at.x, 0, at.z);
  camera.updateMatrixWorld(true);
  scene.updateMatrixWorld(true);
  const ray = new Raycaster();
  const aim = (point: Vector3): Raycaster => { const seen = point.project(camera); ray.setFromCamera(new Vector2(seen.x, seen.y), camera); return ray; };
  expect(markers.hexAt(aim(new Vector3(at.x, 1.2, at.z)))).toBe(hex);
  expect(markers.hexAt(aim(new Vector3(at.x + 3, 0, at.z)))).toBeUndefined();
  // Playtest, again: over the edge of the map, where the planet is drawn a second time, the icon still didn't take the tap.
  camera.position.x += mapWidth(grid);
  camera.updateMatrixWorld(true);
  expect(markers.hexAt(aim(new Vector3(at.x + mapWidth(grid), 1.2, at.z)))).toBe(hex);
});
