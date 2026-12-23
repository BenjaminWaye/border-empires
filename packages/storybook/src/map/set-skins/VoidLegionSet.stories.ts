// The Void Legion set (docs/cosmetics.md, "Set skins") on a House's
// territory, through the map's own overlays: a town, the four fort tiers, the
// muster standard and a squad of ancillaries, in the default look or the set.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { ACESFilmicToneMapping, AnimationMixer, Clock, DirectionalLight, Group, Mesh, MeshBasicMaterial, PCFSoftShadowMap, PlaneGeometry, type Material } from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { BuildingSkin } from "@client/client-building-skin/building-skin.js";
import { createBuildingEnvironmentTexture } from "@client/client-map-3d-atmosphere.js";
import { createFortOverlay } from "@client/client-map-3d-fort-overlay.js";
import { createMusterOverlay } from "@client/client-map-3d-muster-overlay.js";
import { createTownOverlay } from "@client/client-map-3d-town-overlay.js";
import { MARINE_CLIP_NAMES, firstSkinnedMesh, loadPopupMarineTemplate } from "@client/client-map-3d-popup-marine/popup-marine-asset.js";
import type { MarineModelKey } from "@client/client-map-3d-popup-marine/popup-marine-gear.js";
import { createMarineMaterialFor } from "@client/client-map-3d-popup-marine/popup-marine-material.js";
import { createGrassGround, createStage, wrapWithCleanup } from "../../fixtures/three-stage.js";

type Args = { set: boolean; color: string; view: "scene" | "close" | "forts"; width: number; height: number };

const FORT_TIERS = ["PALISADE", "FORT", "TITANIUM_BASTION", "THUNDER_BASTION"] as const;

const render = (args: Args): HTMLElement => {
  const stage = createStage({ width: args.width, height: args.height, cameraDistance: 3.9, cameraTilt: 0.82, background: "#0f1a0c" });
  const { renderer, scene, camera } = stage;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  scene.traverse((o) => {
    if (o instanceof DirectionalLight && o.intensity >= 1.4) {
      o.castShadow = true;
      o.shadow.mapSize.set(2048, 2048);
      Object.assign(o.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 40 });
      o.shadow.bias = -0.0004;
    }
  });
  if (args.view === "scene") {
    camera.position.z -= 0.3;
    camera.lookAt(0, 0, -0.3);
  } else if (args.view === "close") {
    camera.position.set(0.25, 1.25, 1.75);
    camera.lookAt(0.05, 0.22, -0.3);
  } else {
    camera.position.set(0, 2.1, 2.6);
    camera.lookAt(0, 0.1, -1);
  }
  const skin: BuildingSkin = args.set ? "void-legion" : "default";
  const envMap = createBuildingEnvironmentTexture(renderer);
  const ground = createGrassGround(3);
  ground.group.traverse((o) => { if (o instanceof Mesh) o.receiveShadow = true; });
  scene.add(ground.group);

  // The owner's territory: a tinted 3x3 block with a bright border, as the map draws it.
  const territory = new Group();
  const tileGeom = new PlaneGeometry(0.96, 0.96);
  const tileMat = new MeshBasicMaterial({ color: args.color, transparent: true, opacity: 0.2, depthWrite: false });
  const borderMat = new MeshBasicMaterial({ color: args.color, transparent: true, opacity: 0.85, depthWrite: false });
  for (let x = -1; x <= 1; x += 1) for (let z = -1; z <= 1; z += 1) {
    const tile = new Mesh(tileGeom, tileMat);
    tile.rotation.x = -Math.PI / 2;
    tile.position.set(x, 0.001, z);
    territory.add(tile);
  }
  const edge = new PlaneGeometry(3.04, 0.04);
  for (const [px, pz, rot] of [[0, -1.5, 0], [0, 1.5, 0], [-1.5, 0, Math.PI / 2], [1.5, 0, Math.PI / 2]] as const) {
    const m = new Mesh(edge, borderMat);
    m.rotation.set(-Math.PI / 2, 0, rot);
    m.position.set(px, 0.002, pz);
    territory.add(m);
  }
  scene.add(territory);

  const town = createTownOverlay(scene, 2, envMap);
  const fort = createFortOverlay(scene, 4, envMap);
  if (args.view === "forts") {
    FORT_TIERS.forEach((tier, i) => fort.addInstance(-1.5 + i, -0.6, 0, tier, "CLOSED", i, 0, undefined, undefined, false, undefined, skin));
  } else {
    town.addInstance(-1, 0, 0, "CITY", 3, 1, false, undefined, skin);
    fort.addInstance(1, 0, 0, "FORT", "CLOSED", 1, 0, undefined, undefined, false, undefined, skin);
    fort.addInstance(1, -1, 0, "TITANIUM_BASTION", "CLOSED", 1, -1, undefined, undefined, false, undefined, skin);
  }
  town.commit();
  fort.commit();
  const muster = createMusterOverlay(scene, envMap);
  if (args.view !== "forts") muster.addMuster(-0.18, -0.12, 0, 0.7, args.color, false, 0, 0, 0, args.set ? "flag-void-legion" : "default");
  muster.commit();

  // A squad of eight standing by the flag, in the owner's colour.
  const model: MarineModelKey = args.set ? "voidPlate" : "standard";
  const mixers: AnimationMixer[] = [];
  const materials: Material[] = [];
  const squad = new Group();
  scene.add(squad);
  if (args.view !== "forts") {
    void loadPopupMarineTemplate(model).then((template) => {
      for (let i = 0; i < 8; i += 1) {
        const root = cloneSkinned(template.root);
        const mesh = firstSkinnedMesh(root);
        const material = createMarineMaterialFor(model, envMap);
        material.color.set(args.color);
        materials.push(material);
        mesh.material = material;
        mesh.frustumCulled = false;
        mesh.castShadow = true;
        const row = Math.floor(i / 4);
        const col = i % 4;
        root.position.set(0.08 + col * 0.05 + row * 0.025, 0, 0.14 + row * 0.06);
        root.rotation.y = -0.25;
        squad.add(root);
        const mixer = new AnimationMixer(root);
        const stand = template.clips.get(MARINE_CLIP_NAMES.stand);
        if (stand) mixer.clipAction(stand).play();
        mixer.update(i * 0.37);
        mixers.push(mixer);
      }
      document.body.dataset.squadReady = "1";
    });
  } else {
    document.body.dataset.squadReady = "1";
  }

  const clock = new Clock();
  let rafId = 0;
  const animate = (): void => {
    const now = performance.now();
    muster.tick(now);
    fort.tick(now);
    const dt = clock.getDelta();
    for (const mixer of mixers) mixer.update(dt);
    rafId = requestAnimationFrame(animate);
  };
  animate();

  return wrapWithCleanup(stage, [
    () => cancelAnimationFrame(rafId), ground.dispose, town.dispose, fort.dispose, muster.dispose,
    () => { for (const m of materials) m.dispose(); tileGeom.dispose(); edge.dispose(); tileMat.dispose(); borderMat.dispose(); envMap.dispose(); }
  ]);
};

const meta: Meta<Args> = {
  title: "Map/SetSkins/VoidLegion",
  argTypes: {
    set: { control: "boolean" },
    color: { control: "color" },
    view: { control: "select", options: ["scene", "close", "forts"] }
  },
  args: { set: true, color: "#d23c3c", view: "scene", width: 960, height: 600 },
  render
};
export default meta;
export const Scene: StoryObj<Args> = {};
export const FortTiers: StoryObj<Args> = { args: { view: "forts" } };
