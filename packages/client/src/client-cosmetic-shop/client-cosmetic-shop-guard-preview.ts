// The shop's live picture of the Lancet guard: the standard ancillary and the
// guard side by side, in the buyer's own House colour, in the stance they
// hold on the map, turning slowly. The same models, clips and material the
// battle overlay uses (popup-marine-asset.ts, popup-marine-material.ts), so
// what the page shows is what a rival will see.
//
// It replaces the still picture only once both models have loaded and a frame
// has drawn; on any failure (no WebGL, a model fails to load) the still stays.
import {
  AmbientLight,
  AnimationMixer,
  Clock,
  DirectionalLight,
  Group,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
  type Object3D,
  type Texture
} from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { createBuildingEnvironmentTexture } from "../client-map-3d-atmosphere.js";
import { MARINE_CLIP_NAMES, firstSkinnedMesh, loadPopupMarineTemplate } from "../client-map-3d-popup-marine/popup-marine-asset.js";
import { marineModelSurfaceMasked, type MarineModelKey } from "../client-map-3d-popup-marine/popup-marine-gear.js";
import { createMarineMaterial } from "../client-map-3d-popup-marine/popup-marine-material.js";
import { normalizeColorForThree } from "../client-three-color/client-three-color.js";

// A soldier is ~0.052 units tall (the guard ~0.058); the two stand this far apart.
const GAP = 0.034;
const TURN_RADIANS_PER_SECOND = 0.35;
const MODELS: readonly MarineModelKey[] = ["standard", "lancet"];

export type GuardPreview = { dispose: () => void };

const placeSoldier = (template: Object3D, model: MarineModelKey, color: string, envMap: Texture): Object3D => {
  const root = cloneSkinned(template);
  const mesh = firstSkinnedMesh(root);
  const material = createMarineMaterial(marineModelSurfaceMasked(model), envMap);
  material.color.set(color);
  mesh.material = material;
  mesh.frustumCulled = false;
  return root;
};

/** Draws the two soldiers into `slot` (an element holding the still picture)
 * and swaps the still for the live view once the first frame is drawn. */
export const mountGuardPreview = (slot: HTMLElement, houseColor: string): GuardPreview => {
  let disposed = false;
  let frame = 0;
  let renderer: WebGLRenderer | undefined;
  let envMap: Texture | undefined;
  const mixers: AnimationMixer[] = [];
  const dispose = (): void => {
    disposed = true;
    cancelAnimationFrame(frame);
    envMap?.dispose();
    renderer?.dispose();
    renderer?.domElement.remove();
  };
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return { dispose };
  }
  const canvas = renderer.domElement;
  canvas.className = "shop-guard-live";
  canvas.setAttribute("aria-hidden", "true");
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 1.1));
  const sun = new DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(0.3, 0.6, 0.5);
  scene.add(sun);
  envMap = createBuildingEnvironmentTexture(renderer);
  const reflections = envMap;
  const camera = new PerspectiveCamera(28, 1, 0.001, 10);
  const color = normalizeColorForThree(houseColor, "#4fb3ff");
  const turntables: Group[] = [];

  void Promise.all(MODELS.map((model) => loadPopupMarineTemplate(model)))
    .then((templates) => {
      if (disposed || !renderer) return;
      templates.forEach((template, index) => {
        const model = MODELS[index] ?? "standard";
        const table = new Group();
        table.position.x = (index - (MODELS.length - 1) / 2) * GAP;
        const soldier = placeSoldier(template.root, model, color, reflections);
        table.add(soldier);
        scene.add(table);
        turntables.push(table);
        const mixer = new AnimationMixer(soldier);
        const idle = template.clips.get(MARINE_CLIP_NAMES.stand);
        if (idle) mixer.clipAction(idle).play();
        mixers.push(mixer);
      });
      camera.position.set(0, 0.034, 0.16);
      camera.lookAt(0, 0.028, 0);
      const clock = new Clock();
      let first = true;
      const draw = (): void => {
        if (disposed || !renderer) return;
        const width = slot.clientWidth;
        const height = slot.clientHeight;
        if (width > 0 && height > 0) {
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
        }
        const dt = Math.min(clock.getDelta(), 0.1);
        for (const mixer of mixers) mixer.update(dt);
        for (const table of turntables) table.rotation.y += dt * TURN_RADIANS_PER_SECOND;
        renderer.render(scene, camera);
        if (first) {
          first = false;
          slot.classList.add("is-live");
          slot.appendChild(canvas);
        }
        frame = requestAnimationFrame(draw);
      };
      draw();
    })
    .catch(() => {
      dispose();
    });
  return { dispose };
};
