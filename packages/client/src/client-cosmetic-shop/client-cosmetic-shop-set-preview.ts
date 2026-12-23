// The shop's live picture of a set skin (client-cosmetic-shop-html.ts): a
// House's ground with a town, the standard, a squad of ancillaries and a fort
// in the Void Legion set, in the buyer's own House colour, through the map's
// own overlays, so the page shows exactly what rivals will see. The camera
// drifts slowly from side to side.
import { AnimationMixer, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, type Material } from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { createFortOverlay } from "../client-map-3d-fort-overlay.js";
import { createMusterOverlay } from "../client-map-3d-muster-overlay.js";
import { MARINE_CLIP_NAMES, firstSkinnedMesh, loadPopupMarineTemplate } from "../client-map-3d-popup-marine/popup-marine-asset.js";
import { createMarineMaterialFor } from "../client-map-3d-popup-marine/popup-marine-material.js";
import { createTownOverlay } from "../client-map-3d-town-overlay.js";
import { normalizeColorForThree } from "../client-three-color/client-three-color.js";
import { mountShopStage, type ShopStage } from "./client-cosmetic-shop-stage.js";

const SQUAD = 6;
/** Soldiers stand at twice their map size here, so they read beside a whole town. */
const SQUAD_SCALE = 2;
const DRIFT_RADIANS = 0.22;
const DRIFT_PERIOD_S = 14;
/** Half the row's width the camera keeps in frame: town, standard and fort, with a margin. */
const FRAME_HALF_WIDTH = 1.22;

export const mountSetPreview = (slot: HTMLElement, houseColor: string): ShopStage =>
  mountShopStage(slot, async (scene, envMap, camera) => {
    const color = normalizeColorForThree(houseColor, "#4fb3ff");
    // The House's ground: dark earth tinted in its colour, as the map tints territory.
    const groundGeometry = new PlaneGeometry(2.8, 1.2);
    const groundMaterial = new MeshStandardMaterial({ color: "#3b5329", roughness: 0.95 });
    const tintMaterial = new MeshBasicMaterial({ toneMapped: false, color, transparent: true, opacity: 0.22, depthWrite: false });
    const ground = new Mesh(groundGeometry, groundMaterial);
    const tint = new Mesh(groundGeometry, tintMaterial);
    for (const [mesh, y] of [[ground, 0], [tint, 0.002]] as const) {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = y;
      scene.add(mesh);
    }
    const town = createTownOverlay(scene, 1, envMap);
    town.addInstance(-0.86, 0, 0, "CITY", 3, 1, false, undefined, "void-legion");
    town.commit();
    const fort = createFortOverlay(scene, 1, envMap);
    fort.addInstance(0.86, 0, 0, "FORT", "CLOSED", 1, 0, undefined, undefined, false, undefined, "void-legion");
    fort.commit();
    const muster = createMusterOverlay(scene, envMap);
    muster.addMuster(0, -0.12, 0, 0.6, color, false, 0, 0, 0, "flag-void-legion");
    muster.commit();

    const template = await loadPopupMarineTemplate("voidPlate");
    const squad = new Group();
    const materials: Material[] = [];
    const mixers: AnimationMixer[] = [];
    for (let i = 0; i < SQUAD; i += 1) {
      const root = cloneSkinned(template.root);
      const mesh = firstSkinnedMesh(root);
      const material = createMarineMaterialFor("voidPlate", envMap);
      material.color.set(color);
      materials.push(material);
      mesh.material = material;
      mesh.frustumCulled = false;
      root.scale.setScalar(SQUAD_SCALE);
      root.position.set(-0.17 + (i % 3) * 0.12 + Math.floor(i / 3) * 0.06, 0, 0.3 + Math.floor(i / 3) * 0.12);
      squad.add(root);
      const mixer = new AnimationMixer(root);
      const stand = template.clips.get(MARINE_CLIP_NAMES.stand);
      if (stand) mixer.clipAction(stand).play();
      mixer.update(i * 0.41);
      mixers.push(mixer);
    }
    scene.add(squad);

    let elapsed = 0;
    const place = (): void => {
      const angle = Math.sin((elapsed / DRIFT_PERIOD_S) * Math.PI * 2) * DRIFT_RADIANS;
      // Far enough back that the whole row fits the slot's width, whatever its shape.
      const halfWidth = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.max(camera.aspect, 0.5));
      const distance = FRAME_HALF_WIDTH / Math.tan(halfWidth);
      camera.position.set(Math.sin(angle) * distance, distance * 0.42, Math.cos(angle) * distance);
      camera.lookAt(0, 0.4, 0.05);
    };
    place();
    return {
      tick: (dt, nowMs) => {
        elapsed += dt;
        place();
        muster.tick(nowMs);
        fort.tick(nowMs);
        for (const mixer of mixers) mixer.update(dt);
      },
      dispose: () => {
        for (const mixer of mixers) {
          mixer.stopAllAction();
          mixer.uncacheRoot(mixer.getRoot());
        }
        scene.remove(squad, ground, tint);
        town.dispose();
        fort.dispose();
        muster.dispose();
        for (const material of [...materials, groundMaterial, tintMaterial]) material.dispose();
        groundGeometry.dispose();
      }
    };
  });
