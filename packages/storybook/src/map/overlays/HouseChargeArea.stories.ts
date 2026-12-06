import type { Meta, StoryObj } from "@storybook/html-vite";
import { ConeGeometry, Mesh, MeshStandardMaterial, PlaneGeometry } from "three";
import type { HouseChargeView } from "@border-empires/shared";
import type { Tile } from "@client/client-types.js";
import { createMapGuideOverlay, type MapGuideState } from "@client/client-map-3d-map-guide-overlay.js";
import { drawMapGuideOverlays } from "@client/client-house-charges/client-map-guide-overlays-2d.js";
import { createStage, wrapWithCleanup } from "../../fixtures/three-stage.js";

// A focused region House Charge (Show on map) on uneven, wooded ground: the gold outline plus one
// marker per tile (green garrisoned, gold hollow to garrison, faint dot not held) must stay legible
// over hills and trees. Owner 2026-12-06: the earlier per-tile hatched squares broke up and sank.

type Args = { hilliness: number; trees: boolean; cameraDistance: number };

const COLS = 12;
const ROWS = 8;
const height = (x: number, z: number, hilliness: number): number => hilliness * (Math.sin(x * 0.9) * 0.18 + Math.cos(z * 1.3 + x * 0.4) * 0.14);

/** Columns 0-3 garrisoned, 4-8 own frontier, 9-11 not held; a notch cut out so the outline has corners. */
const styleAt = (col: number, row: number): "SETTLED" | "FRONTIER" | "unowned" | "outside" => {
  if (row === 0 && col >= 8) return "outside";
  if (row === ROWS - 1 && col <= 2) return "outside";
  return col < 4 ? "SETTLED" : col < 9 ? "FRONTIER" : "unowned";
};

const chargeState = (): MapGuideState => {
  const tiles = new Map<string, Tile>();
  const areaTileKeys: string[] = [];
  for (let col = 0; col < COLS; col += 1) {
    for (let row = 0; row < ROWS; row += 1) {
      const style = styleAt(col, row);
      if (style === "outside") continue;
      const key = `${col},${row}`;
      areaTileKeys.push(key);
      tiles.set(key, style === "unowned" ? { x: col, y: row, terrain: "LAND" } : { x: col, y: row, terrain: "LAND", ownerId: "me", ownershipState: style });
    }
  }
  const charge: HouseChargeView = {
    id: "DESERT:region:0,0", kind: "DESERT", title: "The Ashen Reach", rarity: "COMMON", renown: 2, kept: true, held: false, size: 0,
    searchCircle: { x: 6, y: 4, radius: 9 }, targets: [{ key: "region:0,0", name: "The Ashen Reach", x: 6, y: 4 }],
    areaTileKeys, areaTiles: areaTileKeys.length
  };
  return {
    onboardingHighlightTiles: [],
    houseCharges: { type: "HOUSE_CHARGES", dealtAt: 0, choiceClosesAt: 0, charges: [charge] },
    houseChargeFocusId: charge.id,
    tiles,
    me: "me"
  };
};

const render = (args: Args): HTMLElement => {
  const stage = createStage({ cameraDistance: args.cameraDistance, cameraTilt: 0.85, background: "#16202a" });
  const ground = new PlaneGeometry(COLS + 6, ROWS + 6, (COLS + 6) * 8, (ROWS + 6) * 8);
  ground.rotateX(-Math.PI / 2);
  const position = ground.getAttribute("position");
  for (let index = 0; index < position.count; index += 1) position.setY(index, height(position.getX(index), position.getZ(index), args.hilliness));
  ground.computeVertexNormals();
  stage.scene.add(new Mesh(ground, new MeshStandardMaterial({ color: "#5d8a3a", roughness: 0.95 })));
  if (args.trees) {
    const tree = new ConeGeometry(0.16, 0.55, 6);
    const treeMaterial = new MeshStandardMaterial({ color: "#1f4a2a" });
    for (let index = 0; index < 60; index += 1) {
      const x = ((index * 37) % (COLS * 10)) / 10 - COLS / 2;
      const z = ((index * 53) % (ROWS * 10)) / 10 - ROWS / 2;
      const mesh = new Mesh(tree, treeMaterial);
      mesh.position.set(x, height(x, z, args.hilliness) + 0.27, z);
      stage.scene.add(mesh);
    }
  }

  const state = chargeState();
  const overlay = createMapGuideOverlay(stage.scene);
  const toScene = (x: number, y: number) => {
    const sceneX = x - COLS / 2 + 0.5;
    const sceneZ = y - ROWS / 2 + 0.5;
    return { sceneX, sceneZ, surfaceY: height(sceneX, sceneZ, args.hilliness) };
  };
  let rafId = 0;
  const animate = (): void => {
    // Corner (i, j) is the top-left of tile (i, j); the story's ground has no wrap, so it is sampled directly.
    overlay.sync(state, toScene, performance.now(), (x, y) => height(x - COLS / 2, y - ROWS / 2, args.hilliness));
    rafId = requestAnimationFrame(animate);
  };
  animate();
  return wrapWithCleanup(stage, [() => cancelAnimationFrame(rafId), overlay.dispose]);
};

const meta: Meta<Args> = {
  title: "Map/Overlays/House Charge Area",
  argTypes: {
    hilliness: { control: { type: "range", min: 0, max: 3, step: 0.25 } },
    trees: { control: "boolean" },
    cameraDistance: { control: { type: "range", min: 6, max: 24, step: 1 } }
  },
  args: { hilliness: 1.5, trees: true, cameraDistance: 13 },
  render
};

export default meta;
type Story = StoryObj<Args>;
export const Hills: Story = {};
export const Flat: Story = { args: { hilliness: 0, trees: false } };

/** The same area on the 2D canvas renderer (client-map-guide-overlays-2d.ts), over a plain grass grid. */
export const Canvas2D: Story = {
  render: () => {
    const size = 44;
    const canvas = document.createElement("canvas");
    canvas.width = (COLS + 2) * size;
    canvas.height = (ROWS + 2) * size;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#5d8a3a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "rgba(0, 0, 0, 0.12)";
    for (let col = 0; col <= COLS + 2; col += 1) ctx.strokeRect(col * size, 0, 0, canvas.height);
    for (let row = 0; row <= ROWS + 2; row += 1) ctx.strokeRect(0, row * size, canvas.width, 0);
    drawMapGuideOverlays(chargeState(), {
      ctx, size, halfW: 0, halfH: 0, nowMs: 0,
      worldToScreen: (x, y) => ({ sx: (x + 1.5) * size, sy: (y + 1.5) * size })
    });
    return canvas;
  }
};
