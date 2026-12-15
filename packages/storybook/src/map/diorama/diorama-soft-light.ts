// Lighting test for the Diorama slice (owner, 2026-12-15): how much of the gap
// to the style reference is lighting? Adds what a native engine gives for
// free and three.js needs wired in: soft contact shadow where things meet the
// ground and each other (ground-truth ambient occlusion), and a faint glow on
// bright surfaces. Runs on a 4x multisampled HDR target so the trees' soft
// edges (alpha to coverage) survive.

import { HalfFloatType, Mesh, Vector2, WebGLRenderTarget, type Material, type OrthographicCamera, type PerspectiveCamera, type Scene, type WebGLRenderer } from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

const SHEET_LAYER = 1;

export type SoftLight = { readonly render: () => void; readonly dispose: () => void };

export const createDioramaSoftLight = (renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera | OrthographicCamera, width: number, height: number): SoftLight => {
  const target = new WebGLRenderTarget(width, height, { type: HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  // Radius is in world units: half a tile, so the shade sits at the foot of trees, rocks and markers.
  // The occlusion pass draws the scene again as plain solid shapes. See-through sheets (the storm fog,
  // the sea, territory marks, glows) would count as solid there and bury the land, so they go on
  // their own layer, which only the picture's camera sees.
  camera.layers.enable(SHEET_LAYER);
  const solidCamera = camera.clone();
  solidCamera.layers.set(0);
  const occlusion = new GTAOPass(scene, solidCamera, width, height);
  occlusion.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.2, thickness: 1.2, scale: 1.7, samples: 16, screenSpaceRadius: false });
  occlusion.blendIntensity = 0.9;
  composer.addPass(occlusion);
  const glow = new UnrealBloomPass(new Vector2(width, height), 0.16, 0.7, 0.9);
  composer.addPass(glow);
  let frame = 0;
  const output = new OutputPass();
  composer.addPass(output);
  return {
    render: () => {
      if (frame % 30 === 0) {
        scene.traverse((object) => {
          if (!(object instanceof Mesh)) return;
          const materials: Material[] = Array.isArray(object.material) ? object.material : [object.material];
          if (materials.some((material) => material.transparent)) object.layers.set(SHEET_LAYER);
        });
      }
      frame += 1;
      solidCamera.position.copy(camera.position);
      solidCamera.quaternion.copy(camera.quaternion);
      solidCamera.updateMatrixWorld();
      composer.render();
    },
    dispose: () => {
      occlusion.dispose();
      glow.dispose();
      output.dispose();
      composer.dispose();
      target.dispose();
    }
  };
};
