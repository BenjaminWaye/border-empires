// The battle marine's material: the baked vertex paint (COLOR_0, greyscale
// "how much team colour this part shows") times the side's tint, which every
// soldier model shares -- plus, for a model whose bake wrote a surface mask
// (the heavy armour, bake-popup-marine-heavy-model.py via
// bake_marine_surface.py), bare metal and glowing parts:
//   _MASK.x = bare metal, _MASK.y = glow  (three's GLTFLoader keeps the
//             custom attribute as `_mask`)
//   COLOR_0 = on metal/glow vertices, that surface's own sampled colour
//             (titanium edging, orange visor); elsewhere the usual greyscale
//             team-colour share.
//
// Bare metal renders as real metal in its own colour (nearly fully metallic,
// fairly smooth) with a hint of the team colour so a side still reads at
// battle zoom, reflecting the shared building environment map -- and only
// the metal reflects it, so the painted plates are lit exactly like the
// standard marine's. Glowing parts emit their own colour.
import { MeshStandardMaterial, type Texture } from "three";
import { applyBuildingEnvMap } from "../client-map-3d-building-envmap/client-map-3d-building-envmap.js";
import { marineModelLook, marineModelSurfaceMasked, type MarineLook, type MarineModelKey } from "./popup-marine-gear.js";
import {
  MARINE_LOOK_VERTEX_BODY,
  MARINE_LOOK_VERTEX_DECLARATIONS,
  marineLookColorPatch,
  marineLookEmissivePatch,
  marineLookFragmentDeclarations,
  marineLookGlowColor,
  marineLookMetalnessPatch,
  marineLookReflectionShare,
  marineLookReflects,
  marineLookRoughnessPatch
} from "./popup-marine-look.js";

// How much of the team colour tints the bare metal: enough that a soldier
// reads as its side's at battle zoom, not so much that it stops reading as
// bare metal.
const TEAM_TINT_IN_METAL = 0.3;
const METAL_METALNESS = 0.9;
const METAL_ROUGHNESS = 0.3;
// Emission strength of glowing parts, relative to their sampled colour.
const GLOW_STRENGTH = 1.6;

export const MARINE_SURFACE_MASK_ATTRIBUTE = "_mask";

// The look's GLSL goes in front of the mask's own line at each chunk, so on a
// masked bake the bare metal and glow still end up as the mask paints them.
const after = (chunk: string, ...lines: string[]): [string, string] => [
  `#include <${chunk}>`,
  [`#include <${chunk}>`, ...lines.filter((line) => line.length > 0)].join("\n")
];

/** Patches the shader for a bake's surface mask (`masked`) and/or a waystation look. */
const applySurfacePatch = (material: MeshStandardMaterial, masked: boolean, look: MarineLook | undefined): void => {
  const glow = marineLookGlowColor(look);
  const vertex: [string, string][] = [
    after(
      "common",
      masked ? `attribute vec3 ${MARINE_SURFACE_MASK_ATTRIBUTE};` : "",
      "varying vec3 vSurfaceMask;",
      look ? MARINE_LOOK_VERTEX_DECLARATIONS : ""
    ),
    after("begin_vertex", `vSurfaceMask = ${masked ? MARINE_SURFACE_MASK_ATTRIBUTE : "vec3(0.0)"};`, look ? MARINE_LOOK_VERTEX_BODY : "")
  ];
  const fragment: [string, string][] = [
    after("common", "varying vec3 vSurfaceMask;", look ? marineLookFragmentDeclarations() : ""),
    after(
      "color_fragment",
      look ? marineLookColorPatch(look, masked) : "",
      `diffuseColor.rgb = mix(diffuseColor.rgb, vColor.rgb * mix(vec3(1.0), diffuse, ${TEAM_TINT_IN_METAL.toFixed(2)}), vSurfaceMask.x);`
    ),
    after(
      "metalnessmap_fragment",
      look ? marineLookMetalnessPatch(look) : "",
      `metalnessFactor = mix(metalnessFactor, ${METAL_METALNESS.toFixed(2)}, vSurfaceMask.x);`
    ),
    after(
      "roughnessmap_fragment",
      look ? marineLookRoughnessPatch(look) : "",
      `roughnessFactor = mix(roughnessFactor, ${METAL_ROUGHNESS.toFixed(2)}, vSurfaceMask.x);`
    ),
    after(
      "emissivemap_fragment",
      look ? marineLookEmissivePatch(look) : "",
      `totalEmissiveRadiance += ${glow} * ${GLOW_STRENGTH.toFixed(2)} * vSurfaceMask.y;`
    ),
    // Environment light only on the bare metal (and a reflective look's kit), not the painted plates.
    look
      ? after("lights_fragment_maps", `float lookReflects = ${marineLookReflectionShare(look)};`, "iblIrradiance *= lookReflects;", "radiance *= lookReflects;")
      : after("lights_fragment_maps", "iblIrradiance *= vSurfaceMask.x;", "radiance *= vSurfaceMask.x;")
  ];
  material.onBeforeCompile = (shader) => {
    for (const [chunk, patched] of vertex) shader.vertexShader = shader.vertexShader.replace(chunk, patched);
    for (const [chunk, patched] of fragment) shader.fragmentShader = shader.fragmentShader.replace(chunk, patched);
  };
  material.customProgramCacheKey = () => (look ? `popup-marine-${masked ? "masked" : "plain"}-${look}` : "popup-marine-surface-mask");
};

/** A marine's material. `surfaceMasked` for a model carrying the `_mask`
 * attribute (the heavy armour); `envMap` is what its bare metal reflects;
 * `look` a waystation ancillaries look worn over the bake (popup-marine-look.ts). */
export const createMarineMaterial = (surfaceMasked: boolean, envMap?: Texture, look?: MarineLook): MeshStandardMaterial => {
  // vertexColors:true multiplies the per-region greyscale painted by the
  // bake against this material's own .color (the attacker/defender tint,
  // set per marine per frame) and the scene's lighting.
  const material = new MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.4, metalness: 0.4 });
  if (!surfaceMasked && !look) return material;
  applySurfacePatch(material, surfaceMasked, look);
  if (surfaceMasked || (look && marineLookReflects(look))) applyBuildingEnvMap(material, envMap);
  return material;
};

/** The material for a model key: its bake's mask and its look, if any. */
export const createMarineMaterialFor = (model: MarineModelKey, envMap?: Texture): MeshStandardMaterial =>
  createMarineMaterial(marineModelSurfaceMasked(model), envMap, marineModelLook(model));
