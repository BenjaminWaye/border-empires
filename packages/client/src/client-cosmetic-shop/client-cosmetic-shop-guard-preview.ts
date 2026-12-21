// The shop's live picture of the Lancet guard: the standard ancillary and the
// guard side by side (or, for the aether-age looks, the Void plate and Chrome
// vanguard soldiers), in the buyer's own House colour, in the stance they
// hold on the map, turning slowly. The same models, clips and material the
// battle overlay uses (popup-marine-asset.ts, popup-marine-material.ts), so
// what the page shows is what a rival will see.
import { AnimationMixer, Group, type Material, type Object3D, type Texture } from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { MARINE_CLIP_NAMES, firstSkinnedMesh, loadPopupMarineTemplate } from "../client-map-3d-popup-marine/popup-marine-asset.js";
import type { MarineModelKey } from "../client-map-3d-popup-marine/popup-marine-gear.js";
import { createMarineMaterialFor } from "../client-map-3d-popup-marine/popup-marine-material.js";
import { normalizeColorForThree } from "../client-three-color/client-three-color.js";
import { mountShopStage, type ShopStage } from "./client-cosmetic-shop-stage.js";

// A soldier is ~0.052 units tall (the guard ~0.058); the two stand this far apart.
const GAP = 0.034;
const TURN_RADIANS_PER_SECOND = 0.35;
const COUNT_MODELS: readonly MarineModelKey[] = ["standard", "lancet"];

const placeSoldier = (template: Object3D, model: MarineModelKey, color: string, envMap: Texture, materials: Material[]): Object3D => {
  const root = cloneSkinned(template);
  const mesh = firstSkinnedMesh(root);
  const material = createMarineMaterialFor(model, envMap);
  material.color.set(color);
  materials.push(material);
  mesh.material = material;
  mesh.frustumCulled = false;
  return root;
};

/** Draws the two soldiers into `slot`, the element holding the still picture. */
export const mountGuardPreview = (slot: HTMLElement, houseColor: string, models: readonly MarineModelKey[] = COUNT_MODELS): ShopStage =>
  mountShopStage(slot, async (scene, envMap, camera) => {
    const templates = await Promise.all(models.map((model) => loadPopupMarineTemplate(model)));
    const color = normalizeColorForThree(houseColor, "#4fb3ff");
    const mixers: AnimationMixer[] = [];
    const tables: Group[] = [];
    const materials: Material[] = [];
    templates.forEach((template, index) => {
      const model = models[index] ?? "standard";
      const table = new Group();
      table.position.x = (index - (models.length - 1) / 2) * GAP;
      const soldier = placeSoldier(template.root, model, color, envMap, materials);
      table.add(soldier);
      scene.add(table);
      tables.push(table);
      const mixer = new AnimationMixer(soldier);
      const stand = template.clips.get(MARINE_CLIP_NAMES.stand);
      if (stand) mixer.clipAction(stand).play();
      mixers.push(mixer);
    });
    camera.position.set(0, 0.034, 0.16);
    camera.lookAt(0, 0.028, 0);
    return {
      tick: (dt) => {
        for (const mixer of mixers) mixer.update(dt);
        for (const table of tables) table.rotation.y += dt * TURN_RADIANS_PER_SECOND;
      },
      dispose: () => {
        for (const mixer of mixers) {
          mixer.stopAllAction();
          mixer.uncacheRoot(mixer.getRoot());
        }
        for (const table of tables) scene.remove(table);
        for (const material of materials) material.dispose();
      }
    };
  });
