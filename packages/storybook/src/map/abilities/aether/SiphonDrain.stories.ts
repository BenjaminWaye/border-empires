import type { Meta, StoryObj } from "@storybook/html-vite";
import { BoxGeometry, CylinderGeometry, Mesh, MeshStandardMaterial, PlaneGeometry } from "three";
import { createObservatoryCooldownBadgeOverlay } from "@client/client-map-3d-observatory-cooldown-badge-overlay/client-map-3d-observatory-cooldown-badge-overlay.js";
import { TOWER } from "@client/client-map-3d-ambaric-transformer-body.js";
import { createStage, wrapWithCleanup } from "../../../fixtures/three-stage.js";

// The persistent Siphon look: a whirl on each drained tile (3x3 around the
// cast target) and one tether to the caster's Aether Tower, whose badge
// carries the same spiral. The tower here is a stand-in column.
type Args = { cameraDistance: number; towerDistance: number };

const render = (args: Args): HTMLElement => {
  const stage = createStage({ cameraDistance: args.cameraDistance, background: "#c8b48a" });
  const disposables: Array<{ dispose: () => void }> = [];
  const ground = new PlaneGeometry(1, 1);
  const sand = new MeshStandardMaterial({ color: "#d8bf8a", roughness: 0.95 });
  const drained = new MeshStandardMaterial({ color: "#e7a64a", roughness: 0.95 });
  disposables.push(ground, sand, drained);
  for (let x = -3; x <= args.towerDistance + 1; x += 1) {
    for (let z = -3; z <= 3; z += 1) {
      const tile = new Mesh(ground, Math.abs(x) <= 1 && Math.abs(z) <= 1 ? drained : sand);
      tile.rotation.x = -Math.PI / 2;
      tile.position.set(x, 0, z);
      stage.scene.add(tile);
    }
  }
  const hut = new BoxGeometry(0.5, 0.35, 0.5);
  const hutMaterial = new MeshStandardMaterial({ color: "#2b2b2f", roughness: 0.7 });
  const towerGeometry = new CylinderGeometry(0.12, 0.25, TOWER.spireTipY, 8);
  disposables.push(hut, hutMaterial, towerGeometry);
  const building = new Mesh(hut, hutMaterial);
  building.position.set(0, 0.175, 0);
  const tower = new Mesh(towerGeometry, hutMaterial);
  tower.position.set(args.towerDistance, TOWER.spireTipY / 2, -1);
  stage.scene.add(building, tower);

  const overlay = createObservatoryCooldownBadgeOverlay(stage.scene, 32);
  const towerKey = `${10 + args.towerDistance},9`;
  overlay.clear();
  for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) overlay.siphonDrain.addDrainedTile(dx, dz, 0, 10 + dx, 10 + dz, towerKey);
  overlay.siphonDrain.addSiphonTower(towerKey, args.towerDistance, -1, 0);
  overlay.addSiphonModeInstance(args.towerDistance, -1, 0);
  overlay.commit();

  let rafId = 0;
  const animate = (): void => {
    overlay.tick(performance.now());
    rafId = requestAnimationFrame(animate);
  };
  animate();

  return wrapWithCleanup(stage, [
    () => {
      cancelAnimationFrame(rafId);
      overlay.dispose();
      for (const disposable of disposables) disposable.dispose();
    }
  ]);
};

const meta: Meta<Args> = {
  title: "Map/Abilities/Aether/Siphon Drain",
  argTypes: {
    cameraDistance: { control: { type: "range", min: 4, max: 24, step: 1 } },
    towerDistance: { control: { type: "range", min: 2, max: 12, step: 1 } }
  },
  args: { cameraDistance: 11, towerDistance: 5 },
  render
};

export default meta;
type Story = StoryObj<Args>;
export const Default: Story = {};
export const FarTower: Story = { args: { towerDistance: 11, cameraDistance: 18 } };
