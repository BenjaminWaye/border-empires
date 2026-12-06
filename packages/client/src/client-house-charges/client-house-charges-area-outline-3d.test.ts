// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { InstancedMesh, Matrix4, Scene, Vector3 } from "three";
import type { HouseChargeView } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { createMapGuideOverlay, type MapGuideState } from "../client-map-3d-map-guide-overlay.js";

// The true-3D area outline is one flat band per outer tile side, tilted to run between the two tile corners'
// heights so neighbouring bands meet on slopes (owner 2026-12-06: the area marking broke up and sank into hills).

const slope = (x: number, z: number): number => 0.3 * x - 0.2 * z;

const oneTileState = (x: number, y: number): MapGuideState => {
  const charge: HouseChargeView = {
    id: "DESERT:region:5,5", kind: "DESERT", title: "Ashen Reach", rarity: "COMMON", renown: 2, kept: true, held: false, size: 0,
    searchCircle: { x, y, radius: 9 }, targets: [{ key: "region:5,5", name: "Ashen Reach", x, y }],
    areaTileKeys: [`${x},${y}`], areaTiles: 1
  };
  const tile: Tile = { x, y, terrain: "LAND", ownerId: "p1", ownershipState: "FRONTIER" };
  return {
    onboardingHighlightTiles: [],
    houseCharges: { type: "HOUSE_CHARGES", dealtAt: 0, choiceClosesAt: 0, charges: [charge] },
    houseChargeFocusId: charge.id,
    tiles: new Map([[`${x},${y}`, tile]]),
    me: "p1"
  };
};

describe("true-3D House Charge area outline", () => {
  it("runs each band corner to corner at the terrain's corner heights, on every side", () => {
    const scene = new Scene();
    const overlay = createMapGuideOverlay(scene);
    // Tile centres sit at scene (x, y); corner (i, j) is the top-left of tile (i, j), at scene (i - 0.5, j - 0.5).
    overlay.sync(oneTileState(5, 5), (x, y) => ({ sceneX: x, sceneZ: y, surfaceY: slope(x, y) }), 0, (x, y) => slope(x - 0.5, y - 0.5));
    const outline = scene.children.find((child): child is InstancedMesh => child instanceof InstancedMesh && child.name === "house-charge-area-outline")!;
    expect(outline.count).toBe(4);
    const matrix = new Matrix4();
    const ends: string[] = [];
    for (let index = 0; index < outline.count; index += 1) {
      outline.getMatrixAt(index, matrix);
      for (const end of [-0.5, 0.5]) {
        const point = new Vector3(end, 0, 0).applyMatrix4(matrix);
        // The band lies 0.02 above the corner it reaches.
        expect(point.y - 0.02).toBeCloseTo(slope(point.x, point.z), 5);
        ends.push(`${point.x.toFixed(3)},${point.z.toFixed(3)}`);
      }
    }
    // Each of the tile's four corners is reached by exactly two bands: the outline closes.
    const corners = ["4.500,4.500", "5.500,4.500", "4.500,5.500", "5.500,5.500"];
    expect([...ends].sort()).toEqual([...corners, ...corners].sort());
    overlay.dispose();
  });
});
