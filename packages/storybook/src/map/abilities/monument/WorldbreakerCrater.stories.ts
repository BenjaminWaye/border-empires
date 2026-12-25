import type { Meta, StoryObj } from "@storybook/html-vite";
import { Color, Group } from "three";
import { createAttackOverlay } from "@client/client-map-3d-attack-overlay.js";
import { createForest } from "@client/client-map-3d-forest.js";
import { createHeightfield } from "@client/client-map-3d-heightfield/client-map-3d-heightfield.js";
import { createOwnershipOverlay, DEFAULT_SETTLED_EDGE_GLOW } from "@client/client-map-3d-ownership-overlay.js";
import { OWNERSHIP_RISE_ABOVE_HEIGHTFIELD } from "@client/client-map-3d-ownership-shore.js";
import { drawScorchMarks2D } from "@client/client-map-render-2d-scorch-marks/client-map-render-2d-scorch-marks.js";
import { createScorchMarkLayer3D } from "@client/client-map-3d-scorch-marks/client-map-3d-scorch-marks.js";
import { applyScorchMarks, createInitialScorchMarkState } from "@client/client-scorch-marks/client-scorch-marks.js";
import { craterClearsForestAt } from "@client/client-scorch-marks/crater-forest.js";
import { createStage, wrapWithCleanup } from "../../../fixtures/three-stage.js";

// A Worldbreaker crater in settled, wooded territory: the pit has to cover the
// owner's tint and stand clear of trees.
const CENTER = 100;
const HALF = 8;
const OWNER = new Color("#7b68ee");

type Args = { cameraDistance: number; cameraTilt: number; ageMinutes: number; underAttack: boolean };

const render = (args: Args): HTMLElement => {
  const stage = createStage({ cameraDistance: args.cameraDistance, cameraTilt: args.cameraTilt, background: "#3a3e44" });
  const heightfield = createHeightfield();
  heightfield.setGridlinesVisible(false);
  stage.scene.add(heightfield.mesh);
  const isForestAt = (x: number, y: number): boolean => (x * 7 + y * 3) % 5 < 2;
  heightfield.rebuild({ camX: CENTER, camY: CENTER, halfW: HALF, halfH: HALF, worldWidth: 240, worldHeight: 240, tileKindAt: () => "GRASS", isForestAt, isHillsAt: () => false });

  const now = Date.now();
  const occurredAt = now - args.ageMinutes * 60_000;
  const state = { ...createInitialScorchMarkState(), tiles: { has: () => true } };
  const rim = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => ({ x: CENTER + dx, y: CENTER + dy, occurredAt, source: "siege_engine" }))).filter((mark) => mark.x !== CENTER || mark.y !== CENTER);
  applyScorchMarks(state, [...rim, { x: CENTER, y: CENTER, occurredAt, source: "crater" }], now);

  const ownership = createOwnershipOverlay(stage.scene, (HALF * 2 + 1) ** 2, undefined, undefined, undefined, undefined, { settledEdgeGlow: DEFAULT_SETTLED_EDGE_GLOW });
  const forest = createForest(stage.scene, (HALF * 2 + 1) ** 2);
  const cornerY = (x: number, y: number): number => heightfield.cornerYAt(x, y) + OWNERSHIP_RISE_ABOVE_HEIGHTFIELD;
  for (let wy = CENTER - HALF; wy < CENTER + HALF; wy += 1) {
    for (let wx = CENTER - HALF; wx < CENTER + HALF; wx += 1) {
      const x = wx - CENTER;
      const z = wy - CENTER;
      if (Math.abs(x) <= 4 && Math.abs(z) <= 3) {
        ownership.addTile(x, cornerY(wx, wy), z, x + 1, cornerY(wx + 1, wy), z, x, cornerY(wx, wy + 1), z + 1, x + 1, cornerY(wx + 1, wy + 1), z + 1, OWNER, false);
      }
      if (isForestAt(wx, wy) && !craterClearsForestAt(state, wx, wy)) forest.addInstance(x + 0.5, z + 0.5, heightfield.elevationAt(wx, wy), wx, wy);
    }
  }
  ownership.commit();
  forest.commit();

  const marks = new Group();
  stage.scene.add(marks);
  const scorch = createScorchMarkLayer3D(marks);
  scorch.sync(state.scorchMarks.values(), now, (x, y) => ({ sceneX: x - CENTER + 0.5, sceneZ: y - CENTER + 0.5, surfaceY: heightfield.elevationAt(x, y) + 0.012 }));

  // An attack on the crater's own tile and one beside it must stay readable over the pit.
  const attacks = createAttackOverlay(stage.scene, 2);
  if (args.underAttack) for (const x of [0, 1]) attacks.addInstance(x + 0.5, 0.5, heightfield.elevationAt(CENTER + x, CENTER), performance.now() + 3_600_000);
  attacks.commit();

  return wrapWithCleanup(stage, [attacks.dispose, scorch.dispose, forest.dispose, ownership.dispose, () => stage.scene.remove(heightfield.mesh, marks), heightfield.dispose]);
};

const meta: Meta<Args> = {
  title: "Map/Abilities/Monument/Worldbreaker Crater",
  argTypes: {
    cameraDistance: { control: { type: "range", min: 4, max: 20, step: 0.5 } },
    cameraTilt: { control: { type: "range", min: 0.2, max: 1.4, step: 0.05 } },
    ageMinutes: { control: { type: "range", min: 0, max: 60, step: 1 } }
  },
  args: { cameraDistance: 9, cameraTilt: 0.95, ageMinutes: 0, underAttack: false },
  render
};

export default meta;
type Story = StoryObj<Args>;
export const Fresh: Story = {};
export const Cooled: Story = { args: { ageMinutes: 60 } };
export const UnderAttack: Story = { args: { ageMinutes: 60, underAttack: true } };

const TILE_PX = 96;
const render2D = (args: Args): HTMLElement => {
  const canvas = document.createElement("canvas");
  canvas.width = TILE_PX * 9;
  canvas.height = TILE_PX * 5.5;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#7f78b8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const now = Date.now();
  const at = (x: number, size: number) => ({
    ctx, size, viewWidth: canvas.width, viewHeight: canvas.height, nowMs: now, explored: () => true,
    tileCenter: () => ({ sx: x, sy: canvas.height / 2 })
  });
  const crater = { x: CENTER, y: CENTER, occurredAt: now - args.ageMinutes * 60_000, source: "crater" as const };
  drawScorchMarks2D([crater], at(TILE_PX * 2.8, TILE_PX));
  drawScorchMarks2D([crater], at(TILE_PX * 7.3, TILE_PX / 3));
  return canvas;
};
export const Canvas2D: Story = { render: render2D };
