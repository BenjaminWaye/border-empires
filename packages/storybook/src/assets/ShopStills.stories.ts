// The still pictures the Court (the web shop) shows for every look before, or
// instead of, a live 3D picture: packages/client/public/shop/*.webp. Each is
// drawn here by the map's own overlays and models, on a transparent ground,
// so a still can be made again when a model changes:
//   screenshot `[data-still]` (omitBackground) at deviceScaleFactor 2, then
//   save it as WebP under packages/client/public/shop/<still>.webp.
import "@client/client-styles.js";
import type { Meta, StoryObj } from "@storybook/html-vite";
import { AnimationMixer, Group, type Material } from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { MusterFlagDesign } from "@client/client-cosmetics/client-cosmetics.js";
import { createFortOverlay } from "@client/client-map-3d-fort-overlay.js";
import { createMusterOverlay } from "@client/client-map-3d-muster-overlay.js";
import { MARINE_CLIP_NAMES, firstSkinnedMesh, loadPopupMarineTemplate } from "@client/client-map-3d-popup-marine/popup-marine-asset.js";
import { createMarineMaterialFor } from "@client/client-map-3d-popup-marine/popup-marine-material.js";
import { createTownOverlay } from "@client/client-map-3d-town-overlay.js";
import { mountSetPreview } from "@client/client-cosmetic-shop/client-cosmetic-shop-set-preview.js";
import { mountShopStage, type ShopStage } from "@client/client-cosmetic-shop/client-cosmetic-shop-stage.js";

type Still = "look-flag-high-noble" | "look-ancillaries-lancet-guard" | "look-flag-aether-circuit" | "look-flag-warp-chevron" | "look-flag-void-legion" | "look-ancillaries-void-plate" | "look-buildings-void-legion" | "set-void-legion";
type Args = { still: Still; color: string };

const flag = (slot: HTMLElement, color: string, design: MusterFlagDesign): ShopStage =>
  mountShopStage(slot, async (scene, envMap, camera) => {
    const overlay = createMusterOverlay(scene, envMap);
    overlay.addMuster(0, 0, 0, 0, color, false, 3, 7, 0, design);
    overlay.commit();
    // The High-noble standard's aureole stands taller: step back for it.
    const tall = design === "flag-high-noble";
    camera.position.set(0.4, tall ? 0.85 : 0.8, tall ? 3.2 : 2.75);
    camera.lookAt(0, tall ? 0.6 : 0.5, 0);
    return { tick: (_dt, now) => overlay.tick(now), dispose: () => overlay.dispose() };
  });

const squad = (slot: HTMLElement, color: string, model: "voidPlate" | "lancet"): ShopStage =>
  mountShopStage(slot, async (scene, envMap, camera) => {
    const template = await loadPopupMarineTemplate(model);
    const group = new Group();
    const materials: Material[] = [];
    const mixers: AnimationMixer[] = [];
    const places: readonly [number, number, number][] = [[-0.03, -0.012, 0.5], [0, 0.012, 0], [0.03, -0.012, -0.5]];
    places.forEach(([x, z, turn], i) => {
      const root = cloneSkinned(template.root);
      const mesh = firstSkinnedMesh(root);
      const material = createMarineMaterialFor(model, envMap);
      material.color.set(color);
      materials.push(material);
      mesh.material = material;
      mesh.frustumCulled = false;
      root.position.set(x, 0, z);
      root.rotation.y = turn * 0.4;
      group.add(root);
      const mixer = new AnimationMixer(root);
      const stand = template.clips.get(MARINE_CLIP_NAMES.stand);
      if (stand) mixer.clipAction(stand).play();
      mixer.update(i * 0.41);
      mixers.push(mixer);
    });
    scene.add(group);
    camera.position.set(0.025, 0.038, 0.16);
    camera.lookAt(0, 0.026, 0);
    return {
      tick: (dt) => { for (const mixer of mixers) mixer.update(dt); },
      dispose: () => { scene.remove(group); for (const material of materials) material.dispose(); }
    };
  });

const buildings = (slot: HTMLElement): ShopStage =>
  mountShopStage(slot, async (scene, envMap, camera) => {
    const town = createTownOverlay(scene, 1, envMap);
    town.addInstance(-0.55, 0, 0, "CITY", 3, 1, false, undefined, "void-legion");
    town.commit();
    const fort = createFortOverlay(scene, 1, envMap);
    fort.addInstance(0.4, -0.25, 0, "FORT", "CLOSED", 1, 0, undefined, undefined, false, undefined, "void-legion");
    fort.commit();
    camera.position.set(-0.05, 1.45, 3.3);
    camera.lookAt(0, 0.2, -0.1);
    return { tick: (_dt, now) => fort.tick(now), dispose: () => { town.dispose(); fort.dispose(); } };
  });

const SIZES: Record<Still, [number, number]> = {
  "look-flag-high-noble": [400, 480],
  "look-ancillaries-lancet-guard": [480, 360],
  "look-flag-aether-circuit": [400, 480],
  "look-flag-warp-chevron": [400, 480],
  "look-flag-void-legion": [400, 480],
  "look-ancillaries-void-plate": [480, 360],
  "look-buildings-void-legion": [480, 360],
  "set-void-legion": [720, 360]
};

let live: ShopStage | undefined;

const render = (args: Args): HTMLElement => {
  live?.dispose();
  const root = document.createElement("div");
  // Transparent, so the still keeps no ground of its own: the shop's card shows through.
  root.style.cssText = "padding:16px;min-height:100vh";
  document.body.style.background = "transparent";
  const style = document.createElement("style");
  style.textContent = "[data-still] .shop-stage-live{display:block;width:100%;height:100%}";
  root.append(style);
  const slot = document.createElement("div");
  const [width, height] = SIZES[args.still];
  slot.dataset.still = args.still;
  slot.style.cssText = `width:${width}px;height:${height}px;position:relative`;
  root.append(slot);
  // The stage adds its canvas only once it has drawn; let it settle (flags wave in) before a screenshot.
  requestAnimationFrame(() => {
    switch (args.still) {
      case "look-flag-aether-circuit": live = flag(slot, args.color, "flag-aether-circuit"); break;
      case "look-flag-warp-chevron": live = flag(slot, args.color, "flag-warp-chevron"); break;
      case "look-flag-void-legion": live = flag(slot, args.color, "flag-void-legion"); break;
      case "look-flag-high-noble": live = flag(slot, args.color, "flag-high-noble"); break;
      case "look-ancillaries-lancet-guard": live = squad(slot, args.color, "lancet"); break;
      case "look-ancillaries-void-plate": live = squad(slot, args.color, "voidPlate"); break;
      case "look-buildings-void-legion": live = buildings(slot); break;
      case "set-void-legion": live = mountSetPreview(slot, args.color); break;
    }
  });
  return root;
};

const meta: Meta<Args> = {
  title: "Assets/ShopStills",
  argTypes: { still: { control: "select", options: Object.keys(SIZES) }, color: { control: "color" } },
  // The shop's stills are drawn in this red, like the Count's (count-*-compare.webp).
  args: { still: "set-void-legion", color: "#d23c3c" },
  render
};
export default meta;
export const Still: StoryObj<Args> = {};
