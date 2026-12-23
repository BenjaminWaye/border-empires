// Loads the space-marine model used by the pop-up-marine battle overlay.
//
// The active .glb (packages/client/public/models/popup-marine-titan-24bone.glb)
// is a real 24-bone Mixamo-style humanoid rig carrying REAL CAPTURED
// ANIMATION CLIPS, not a hand-authored skeleton posed by procedural bone
// math. See packages/client/scripts/bake-popup-marine-titan-model.py for how
// it's built: an external Meshy-AI "Titan Vanguard" sculpt, decimated for the
// ~160-marines-on-screen budget, merged with its own captured
// Walking/Running/Dead clips plus Mixamo PistolIdle / PistolKneelingIdle /
// PistolRun / PistolWalk clips.
//
// The battle overlay plays PistolRun/PistolIdle/PistolKneelingIdle (and Dead
// for a killed marine) through an AnimationMixer per marine (popup-marine-overlay-fx.ts) instead of
// rotating bones by hand, so the squad's motion is authored animation
// rather than tuned constants. Which clip a marine should be in at a given
// moment is still decided by the deterministic timeline (MarinePose.stance),
// so scrubbing/rejoining stays reproducible. PistolWalk is read directly by
// name (not via MARINE_CLIP_NAMES below) by the separate muster-transit
// march overlay (client-map-3d-muster-transit-overlay.ts), which has no
// stance to choose between — a marching company just walks.
//
// IMPORTANT — the whole gltf.scene is the template, not the SkinnedMesh
// alone: this asset carries its final scale on the exported ROOT NODE
// (that's what keeps bone rest data and animation translations at one
// consistent scale — see the bake script's header). Extracting the bare
// SkinnedMesh, as the previous hand-rigged model did, would silently drop
// that root transform and render the rig at ~3000x its intended size.
//
// Earlier models are kept in the repo, unused, as easy revert paths — see
// POPUP_MARINE_FALLBACK_MODEL_URL / POPUP_MARINE_PREVIOUS_MESHY_MODEL_URL.
import { AnimationClip, Group, SkinnedMesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Object3D } from "three";
import { marineModelBake, type MarineBakeKey, type MarineModelKey } from "./popup-marine-gear.js";

// Served straight from packages/client/public (Vite serves that directory's
// contents unprocessed at the site root), matching how every other static
// game asset in this package — /overlays/*.svg, /audio/*.m4a — is referenced
// by plain string path rather than imported as a module.
export const ACTIVE_POPUP_MARINE_MODEL_URL = "/models/popup-marine-titan-24bone.glb";
// The heavy armour every soldier of an empire owning a Titanium Weapons
// Factory wears (popup-marine-gear.ts): the standard marine's clips and rifle
// on a Meshy sculpt in thicker plate, with a bare-metal surface mask (see
// popup-marine-material.ts) -- built by
// packages/client/scripts/bake-popup-marine-heavy-model.py.
export const HEAVY_POPUP_MARINE_MODEL_URL = "/models/popup-marine-heavy-24bone.glb";
// The Lancet guard: the paid "ancillaries-lancet-guard" cosmetic
// (packages/shared/src/cosmetics/cosmetics.ts, docs/cosmetics.md) -- the
// standard marine's clips on a Meshy sculpt of a hooded, long-coated House
// guard holding its own baked-in rifle, built by
// packages/client/scripts/bake-popup-marine-lancet-model.py.
export const LANCET_POPUP_MARINE_MODEL_URL = "/models/popup-marine-lancet-24bone.glb";
// The Lancet guard in titanium plate, for a House showing it that also runs a
// Titanium Weapons Factory (same bake script, --titan).
export const LANCET_TITAN_POPUP_MARINE_MODEL_URL = "/models/popup-marine-lancet-titan-24bone.glb";
// The Planetary Defense sentry every Planetary Defense soldier wears -- its
// camp patrols (client-map-3d-planetary-defense-overlay.ts), its side of a
// battle and its marches (marineModelFor): the standard marine's clips and
// rifle on a Meshy sculpt of a riveted-steel garrison trooper, built by
// packages/client/scripts/bake-popup-marine-planetary-defense-model.py.
export const PLANETARY_DEFENSE_POPUP_MARINE_MODEL_URL = "/models/popup-marine-planetary-defense-24bone.glb";
// The Void Legion: the waystation "ancillaries-void-plate" look -- black
// plate lit by aether seams, an angular visored helmet, finned pauldrons, a
// backpack emitter and an energy rifle, built onto the standard marine (and,
// for a House with a Titanium Weapons Factory, onto the heavy armour) by
// packages/client/scripts/bake-popup-marine-void-legion-model.py.
export const VOID_LEGION_POPUP_MARINE_MODEL_URL = "/models/popup-marine-void-legion-24bone.glb";
export const VOID_LEGION_TITAN_POPUP_MARINE_MODEL_URL = "/models/popup-marine-void-legion-titan-24bone.glb";
const MODEL_URL_BY_BAKE: Record<MarineBakeKey, string> = {
  standard: ACTIVE_POPUP_MARINE_MODEL_URL,
  heavy: HEAVY_POPUP_MARINE_MODEL_URL,
  lancet: LANCET_POPUP_MARINE_MODEL_URL,
  lancetTitan: LANCET_TITAN_POPUP_MARINE_MODEL_URL,
  planetaryDefense: PLANETARY_DEFENSE_POPUP_MARINE_MODEL_URL,
  voidPlate: VOID_LEGION_POPUP_MARINE_MODEL_URL,
  voidPlateTitan: VOID_LEGION_TITAN_POPUP_MARINE_MODEL_URL
};

// Kept only as documented, easy revert targets: models this file used before
// the animated Titan rig became the default. Not currently loaded by
// anything.
export const POPUP_MARINE_FALLBACK_MODEL_URL = "/models/popup-marine.glb";
export const POPUP_MARINE_PREVIOUS_MESHY_MODEL_URL = "/models/popup-marine-meshy.glb";

/** Clip names baked into the active model by the bake script. `dead` is the
 * fall a killed marine plays (popup-marine-slot.ts) — every model must carry
 * it, the heavy armour's via retarget-popup-marine-heavy-clips.py. */
export const MARINE_CLIP_NAMES = {
  run: "PistolRun",
  stand: "PistolIdle",
  kneel: "PistolKneelingIdle",
  walkBack: "PistolWalk",
  dead: "Dead"
} as const;

export type PopupMarineTemplate = {
  /** Whole loaded scene (root node's scale included) — clone this, not the mesh. */
  root: Group;
  /** Clips keyed by the name the bake script gave them. */
  clips: Map<string, AnimationClip>;
};

/** The .glb a model key loads: a waystation look shares its bake's file. */
export const marineModelUrl = (model: MarineModelKey): string => MODEL_URL_BY_BAKE[marineModelBake(model)];

// One entry per baked model at most, so this never grows past MarineBakeKey's
// size, and a look worn over a bake never fetches or parses it twice.
const cachedByBake = new Map<MarineBakeKey, Promise<PopupMarineTemplate>>();

export const firstSkinnedMesh = (root: Object3D): SkinnedMesh => {
  let found: SkinnedMesh | undefined;
  root.traverse((child) => {
    if (found) return;
    if (child instanceof SkinnedMesh) found = child;
  });
  if (!found) throw new Error("popup-marine model contains no SkinnedMesh");
  return found;
};

/** Loads (and caches) the marine template every pooled per-marine clone (see
 * popup-marine-overlay-fx.ts, via SkeletonUtils.clone) is copied from. Safe
 * to call from multiple overlay instances — the GLTF fetch/parse only ever
 * happens once per page load per baked model. A waystation look gets its
 * bake's template; its own material is put on each clone. */
export const loadPopupMarineTemplate = (model: MarineModelKey = "standard"): Promise<PopupMarineTemplate> => {
  const bake = marineModelBake(model);
  let cached = cachedByBake.get(bake);
  if (!cached) {
    const loader = new GLTFLoader();
    cached = new Promise<PopupMarineTemplate>((resolve, reject) => {
      loader.load(
        MODEL_URL_BY_BAKE[bake],
        (gltf) => {
          try {
            // Throws if the model has no skin at all, so a broken asset
            // fails here rather than rendering an invisible squad.
            firstSkinnedMesh(gltf.scene);
            const clips = new Map(gltf.animations.map((clip) => [clip.name, clip]));
            for (const name of Object.values(MARINE_CLIP_NAMES)) {
              if (!clips.has(name)) throw new Error(`popup-marine model is missing clip "${name}"`);
            }
            resolve({ root: gltf.scene, clips });
          } catch (err) {
            reject(err as Error);
          }
        },
        undefined,
        (err) => reject(err instanceof Error ? err : new Error(String(err)))
      );
    });
    cachedByBake.set(bake, cached);
  }
  return cached;
};
