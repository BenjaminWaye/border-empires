import type { Meta, StoryObj } from "@storybook/html-vite";
import { ACESFilmicToneMapping, Color, DirectionalLight, Fog, HemisphereLight, Light, PCFSoftShadowMap, SRGBColorSpace } from "three";
import { createBuildingEnvironmentTexture } from "@client/client-map-3d-atmosphere.js";
import { createDioramaSlice } from "@client/client-map-3d-diorama/diorama-slice.js";
import { setDioramaLayout, type DioramaLayout } from "@client/client-map-3d-diorama/diorama-slice-map.js";
import { createStage, wrapWithCleanup } from "../../fixtures/three-stage.js";

// Phase 2 of the visual upgrade: the picked Diorama direction as a fixed
// 20x20-tile coastline. Each story is one fixed camera, so screenshots are
// comparable between runs. Style reference:
// docs/visual-upgrade/key-art/round2/3-diorama-frontier.jpg

type Args = {
  // Tile the camera looks at (slice is 0..20 on both axes).
  focusX: number;
  focusZ: number;
  cameraDistance: number;
  cameraTilt: number;
  // "coast" is the slice; "shapes" is the mountain layout test sheet.
  layout: DioramaLayout;
  // One-model test: the town re-shaded to the Diorama look (geometry untouched).
  townReshade: boolean;
  // Comparison only: the earlier photo-sprite trees instead of the leaf-card trees.
  spriteTrees: boolean;
  // Comparison only: the earlier photo-scanned rock instead of the painted rock.
  scannedRock: boolean;
  // Comparison only: the first pass's white cloud deck over unexplored land instead of the game's storm fog.
  whiteClouds: boolean;
  // Comparison only: owned dashes and solid garrison fill inside a flat outline, instead of one walled territory.
  flatTerritory: boolean;
  // Comparison only: leave out the reach border (the game's Aether Survey Line).
  hideReach: boolean;
  // Comparison only: reach drawn as its own glowing line outside the held land, instead of all land in reach showing as owned.
  reachSeparate: boolean;
};

const SKY = "#bcd3e6";

const applyDioramaLighting = (stage: ReturnType<typeof createStage>, focusX: number, focusZ: number): void => {
  const previewLights: Light[] = [];
  stage.scene.traverse((object) => {
    if (object instanceof Light) previewLights.push(object);
  });
  stage.scene.remove(...previewLights);
  // Soft high sun from the left and a little in front, so the faces of the
  // massif that the camera sees are lit, as in the reference picture.
  const hemi = new HemisphereLight("#c4d8ff", "#7d7355", 0.74);
  const sun = new DirectionalLight("#ffe9c4", 3.8);
  sun.position.set(focusX - 20, 15, focusZ + 8);
  sun.target.position.set(focusX, 0, focusZ);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0012;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 3;
  const half = 20;
  sun.shadow.camera.left = -half;
  sun.shadow.camera.right = half;
  sun.shadow.camera.top = half;
  sun.shadow.camera.bottom = -half;
  sun.shadow.camera.far = 90;
  stage.scene.add(hemi, sun, sun.target);
  stage.scene.fog = new Fog(new Color(SKY), 34, 95);
  stage.renderer.outputColorSpace = SRGBColorSpace;
  stage.renderer.toneMapping = ACESFilmicToneMapping;
  stage.renderer.toneMappingExposure = 0.92;
  stage.renderer.shadowMap.enabled = true;
  stage.renderer.shadowMap.type = PCFSoftShadowMap;
};

const render = (args: Args): HTMLElement => {
  const stage = createStage({ width: 1600, height: 900, cameraDistance: args.cameraDistance, cameraTilt: args.cameraTilt, background: SKY });
  applyDioramaLighting(stage, args.focusX, args.focusZ);
  stage.camera.position.x += args.focusX;
  stage.camera.position.z += args.focusZ;
  stage.camera.lookAt(args.focusX, 0, args.focusZ);
  setDioramaLayout(args.layout);
  const environment = createBuildingEnvironmentTexture(stage.renderer);
  const slice = createDioramaSlice(stage.scene, environment, { townReshade: args.townReshade, spriteTrees: args.spriteTrees, scannedRock: args.scannedRock, whiteClouds: args.whiteClouds, flatTerritory: args.flatTerritory, hideReach: args.hideReach, reachSeparate: args.reachSeparate });
  const start = performance.now();
  let rafId = 0;
  let frames = 0;
  let windowStart = start;
  const tick = (): void => {
    const now = performance.now();
    slice.tick((now - start) / 1000);
    frames += 1;
    if (now - windowStart >= 1000) {
      stage.canvas.dataset.fps = String(Math.round((frames * 1000) / (now - windowStart)));
      stage.canvas.dataset.drawCalls = String(stage.renderer.info.render.calls);
      stage.canvas.dataset.triangles = String(stage.renderer.info.render.triangles);
      frames = 0;
      windowStart = now;
    }
    rafId = requestAnimationFrame(tick);
  };
  tick();
  return wrapWithCleanup(stage, [() => { cancelAnimationFrame(rafId); }, slice.dispose, () => { environment.dispose(); }]);
};

const meta: Meta<Args> = {
  title: "Map/Diorama/DioramaSlice",
  parameters: {
    layout: "fullscreen",
    docs: { description: { component: "Visual upgrade Phase 2: the Diorama direction as a fixed 20x20-tile coastline. One story per fixed camera." } }
  },
  argTypes: {
    focusX: { control: { type: "range", min: 0, max: 20, step: 0.5 } },
    focusZ: { control: { type: "range", min: 0, max: 20, step: 0.5 } },
    cameraDistance: { control: { type: "range", min: 6, max: 50, step: 1 } },
    cameraTilt: { control: { type: "range", min: 0.2, max: 1.4, step: 0.05 } }
  },
  args: { focusX: 9, focusZ: 9, cameraDistance: 26, cameraTilt: 0.62, layout: "coast", townReshade: false, spriteTrees: false, scannedRock: false, whiteClouds: false, flatTerritory: false, hideReach: false, reachSeparate: false },
  render
};

export default meta;
type Story = StoryObj<Args>;

export const Overview: Story = {};
export const Coast: Story = { args: { focusX: 10, focusZ: 8.5, cameraDistance: 15, cameraTilt: 0.62 } };
export const Mountains: Story = { args: { focusX: 4, focusZ: 2, cameraDistance: 21, cameraTilt: 0.74 } };
export const MountainsClose: Story = { args: { focusX: 4.5, focusZ: 2.5, cameraDistance: 11.5, cameraTilt: 0.9 } };
// Framed like the style reference: massif above, cloud bank to its right,
// forest to the left, the owned territory and town in front.
export const Reference: Story = { args: { focusX: 6.2, focusZ: 4.2, cameraDistance: 14.5, cameraTilt: 0.8 } };
export const Rivals: Story = { args: { focusX: 6, focusZ: 13.5, cameraDistance: 18, cameraTilt: 0.62 } };

// One-model re-shade test: the same town, as shipped and re-shaded.
export const TownBefore: Story = { args: { focusX: 5.5, focusZ: 6.45, cameraDistance: 1.9, cameraTilt: 0.85 } };
export const TownAfter: Story = { args: { ...TownBefore.args, townReshade: true } };
export const TownAfterWide: Story = { args: { ...Reference.args, townReshade: true } };
// Trees: close on the forest edge, new leaf-card trees and the earlier sprites.
export const Trees: Story = { args: { focusX: 2.5, focusZ: 8.5, cameraDistance: 5.5, cameraTilt: 0.75 } };
export const TreesSprites: Story = { args: { ...Trees.args, spriteTrees: true } };
export const MountainsScanned: Story = { args: { ...Mountains.args, scannedRock: true } };

// Mountain layout test sheet: does the recipe hold for any arrangement of tiles?
export const Shapes: Story = { args: { layout: "shapes", focusX: 8, focusZ: 9.5, cameraDistance: 27, cameraTilt: 0.8 } };
export const ShapesRidge: Story = { args: { layout: "shapes", focusX: 6, focusZ: 3, cameraDistance: 12, cameraTilt: 0.85 } };
export const ShapesChain: Story = { args: { layout: "shapes", focusX: 7.5, focusZ: 10.5, cameraDistance: 12, cameraTilt: 0.85 } };
export const ShapesCoast: Story = { args: { layout: "shapes", focusX: 13.5, focusZ: 5.5, cameraDistance: 9, cameraTilt: 0.85 } };
export const ShapesBlock: Story = { args: { layout: "shapes", focusX: 2.5, focusZ: 16.5, cameraDistance: 9, cameraTilt: 0.85 } };
