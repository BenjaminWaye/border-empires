import type { Meta, StoryObj } from "@storybook/html-vite";
import { AnimationMixer, Group, PerspectiveCamera } from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { firstSkinnedMesh, loadPopupMarineTemplate } from "@client/client-map-3d-popup-marine/popup-marine-asset.js";
import { createMarineMaterialFor } from "@client/client-map-3d-popup-marine/popup-marine-material.js";
import { MARINE_MODEL_SCALE } from "@client/client-map-3d-popup-marine/popup-marine-timeline.js";
import type { MarineModelKey } from "@client/client-map-3d-popup-marine/popup-marine-gear.js";
import { createBuildingEnvironmentTexture } from "@client/client-map-3d-atmosphere.js";
import { createStage, wrapWithCleanup } from "../../../fixtures/three-stage.js";

// The Void Legion soldier (docs/cosmetics.md, "Found in waystations") beside
// the soldiers it is judged against: the standard marine and the Lancet
// guard, and the heavy armour and the Void Legion in titanium plate. Each
// model is shown in two House colours, frozen at one moment of one clip, with
// the same material the battle overlay gives it (createMarineMaterialFor) at
// the game's marine scale, so `cameraDistance` 5 is the usual battle zoom.

const MODELS: readonly { key: MarineModelKey; label: string }[] = [
  { key: "standard", label: "Standard" },
  { key: "lancet", label: "Lancet guard" },
  { key: "voidPlate", label: "Void Legion" },
  { key: "heavy", label: "Heavy (titanium)" },
  { key: "voidPlateTitan", label: "Void Legion, titanium" }
];
const CLIPS = ["Rest pose", "PistolIdle", "PistolKneelingIdle", "PistolRun", "PistolWalk", "Dead"] as const;
type Args = {
  colorA: string;
  colorB: string;
  cameraDistance: number;
  cameraTilt: number;
  clip: (typeof CLIPS)[number];
  clipTime: number;
  turn: number;
  /** Model keys to show, in order, separated by anything but letters (default: all of MODELS). */
  models: string;
};

const SPACING = 0.12;

const render = (args: Args): HTMLElement => {
  const stage = createStage({ width: 1600, height: 640, cameraDistance: args.cameraDistance, cameraTilt: args.cameraTilt, background: "#10141c" });
  const camera = stage.camera as PerspectiveCamera;
  camera.near = 0.01;
  camera.far = 100;
  camera.lookAt(0, 0.08, 0);
  camera.position.y += 0.08;
  camera.updateProjectionMatrix();
  const envMap = createBuildingEnvironmentTexture(stage.renderer);
  const caption = document.createElement("div");
  caption.style.cssText = "color:#cbd5e1;font:13px monospace;padding:6px 12px";
  const mixers: AnimationMixer[] = [];
  const wanted = args.models.split(/[^A-Za-z]+/).filter((key) => key.length > 0);
  const shown = wanted.length === 0 ? MODELS : wanted.flatMap((key) => MODELS.filter((model) => model.key === key));
  const count = shown.length * 2;
  caption.textContent = `Left to right, each in two House colours: ${shown.map((model) => model.label).join(", ")}`;
  shown.forEach(({ key }, m) => {
    void loadPopupMarineTemplate(key).then((template) => {
      [args.colorA, args.colorB].forEach((color, c) => {
        const root = cloneSkinned(template.root) as Group;
        const mesh = firstSkinnedMesh(root);
        const material = createMarineMaterialFor(key, envMap);
        material.color.set(color);
        mesh.material = material;
        mesh.frustumCulled = false;
        root.scale.multiplyScalar(MARINE_MODEL_SCALE);
        root.position.x = ((m * 2 + c) - (count - 1) / 2) * SPACING;
        root.rotation.y = args.turn;
        stage.scene.add(root);
        const mixer = new AnimationMixer(root);
        const clip = template.clips.get(args.clip);
        if (clip) mixer.clipAction(clip).play();
        mixer.setTime(args.clipTime);
        mixers.push(mixer);
      });
    });
  });
  const el = wrapWithCleanup(stage, [() => envMap.dispose()]);
  el.appendChild(caption);
  return el;
};

const meta: Meta<Args> = {
  title: "Map/Combat/Popup Marines/Void Legion",
  argTypes: {
    colorA: { control: "color" },
    colorB: { control: "color" },
    cameraDistance: { control: { type: "range", min: 0.3, max: 8, step: 0.1 } },
    cameraTilt: { control: { type: "range", min: 0, max: 1.4, step: 0.05 } },
    clip: { control: "select", options: CLIPS },
    clipTime: { control: { type: "range", min: 0, max: 3, step: 0.05 } },
    turn: { control: { type: "range", min: -3.2, max: 3.2, step: 0.05 } },
    models: { control: "text" }
  },
  args: { colorA: "#4fb3ff", colorB: "#ff5d5d", cameraDistance: 1.6, cameraTilt: 1.3, clip: "PistolIdle", clipTime: 0.4, turn: 0.5, models: "" },
  render
};

export default meta;
type Story = StoryObj<Args>;

/** Up close, standing aim. */
export const Lineup: Story = {};
/** Kneeling aim, up close. */
export const Kneeling: Story = { args: { clip: "PistolKneelingIdle", clipTime: 1 } };
/** At the usual battle zoom. */
export const BattleZoom: Story = { args: { cameraDistance: 5, cameraTilt: 0.9 } };
