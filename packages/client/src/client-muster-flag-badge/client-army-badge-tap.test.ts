import { PerspectiveCamera, Vector3 } from "three";
import { beforeEach, describe, expect, it } from "vitest";
import { noteBadgeOnScreen } from "../client-map-3d-muster-progress-badge.js";
import { createInitialState } from "../client-state/client-state.js";
import { armyAtBadge, noteDrawnBadge, startBadgePass } from "./client-army-badge-tap.js";

const canvas = { width: 400, height: 800 };

// Six-player playtest 2027-01-01, pt-grandparent: two taps on the army's badge opened "Mountain", then "Forest".
describe("a tap on an army's badge", () => {
  beforeEach(startBadgePass);

  it("means the army, on the flat map", () => {
    noteDrawnBadge({ wx: 7, wy: 9, x: 0.5, y: 0.25, rx: 0.05, ry: 0.025 });
    const state = createInitialState();
    expect(armyAtBadge(state, canvas, 215, 210)).toEqual({ wx: 7, wy: 9 });
    expect(armyAtBadge(state, canvas, 240, 200)).toBeUndefined();
    state.musterMarchTargeting.active = true;
    expect(armyAtBadge(state, canvas, 200, 200)).toBeUndefined();
    state.musterMarchTargeting.active = false;
    startBadgePass();
    expect(armyAtBadge(state, canvas, 200, 200)).toBeUndefined();
  });

  it("means the army, on the 3D map", () => {
    const camera = new PerspectiveCamera(45, canvas.width / canvas.height, 0.1, 100);
    camera.position.set(0, 8, 8);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const badge = new Vector3(1, 1.3, 0);
    noteBadgeOnScreen(badge, camera, { wx: 3, wy: 4 });
    const at = badge.clone().project(camera);
    const [x, y] = [(at.x / 2 + 0.5) * canvas.width, (0.5 - at.y / 2) * canvas.height];
    const state = createInitialState();
    expect(armyAtBadge(state, canvas, x, y)).toEqual({ wx: 3, wy: 4 });
    expect(armyAtBadge(state, canvas, x, y + 40)).toBeUndefined();
  });
});
