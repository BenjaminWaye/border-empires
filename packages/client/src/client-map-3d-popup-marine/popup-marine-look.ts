// The waystation ancillaries look worn as a material: Chrome vanguard
// (docs/cosmetics.md, "Found in waystations"). It has no model of its own:
// it is the standard marine's bake, or the heavy armour's for a House
// running a Titanium Weapons Factory, in another material
// (createMarineMaterial in popup-marine-material.ts reads the GLSL below).
// The other waystation look, the Void Legion, is a model of its own
// (bake-popup-marine-void-legion-model.py) and needs no look here.
// Every soldier slot builds its own material, and the overlays pool soldiers
// per model key (perMarineModel), so a look never reaches another House's
// soldiers.
//
// What a look may change, and what it may not (docs/gdd.md §8, money never
// buys power):
//   - It restyles only the dark kit: the parts the bake painted with the
//     least team colour (helmet, gloves, forearms, shins, boots; on the heavy
//     armour its dark under-plate). The bright plates that carry the owner's
//     colour (shoulders, chest, backpack, thighs, upper arms) keep exactly
//     the default look's colour, so a rival reads the side as easily as on a
//     standard soldier. The dark kit keeps a share of the team tint too.
//   - On the heavy armour, the bare titanium edging is left as it is, so the
//     Titanium Weapons Factory still reads at a glance.
//   - The model, its size, its animations and its hit area never change.
//
// The cheap tier: one material change. Nothing moves, nothing is added: the
// Lancet guard (Count title) stays the most premium look.

import type { MarineLook } from "./popup-marine-gear.js";

/** How one look shades a soldier. Colours are linear RGB. */
export type MarineLookShading = {
  /** GLSL vec3 for the dark kit's colour. `diffuseColor.rgb` is the default look's colour there; `diffuse` the team tint. */
  readonly kitColor: string;
  readonly kitMetalness: number;
  readonly kitRoughness: number;
  /** How much the kit reflects the environment map (0..1). */
  readonly kitReflects: number;
  /** Roughness of the team-coloured plates (their colour never changes). */
  readonly plateRoughness: number;
  readonly plateMetalness: number;
};

export const MARINE_LOOK_SHADING: Readonly<Record<MarineLook, MarineLookShading>> = {
  // Polished chrome, a hint of the House colour in it as on titanium edging.
  chrome: {
    kitColor: "mix(vec3(0.93, 0.95, 0.98), diffuse, 0.28)",
    kitMetalness: 1,
    kitRoughness: 0.14,
    kitReflects: 1,
    plateRoughness: 0.28,
    plateMetalness: 0.4
  }
};

/** Whether a look's material needs the building environment map (only chrome reflects it). */
export const marineLookReflects = (look: MarineLook): boolean => MARINE_LOOK_SHADING[look].kitReflects > 0;

const glslFloat = (value: number): string => value.toFixed(5);

// The bake writes linear greyscale "team share" into COLOR_0 (bake-popup-
// marine-titan-model.py): team plates 0.48..0.89, dark kit 0.11..0.25.
// Everything below this band is kit.
const KIT_SHARE_LOW = 0.3;
const KIT_SHARE_HIGH = 0.42;

/** Fragment declarations, and the helpers each patch below reads. */
export const marineLookFragmentDeclarations = (): string => /* glsl */ `
float gLookKit = 0.0;
float gLookPaint = 1.0;
`;

/** After <color_fragment>: restyle the kit. */
export const marineLookColorPatch = (look: MarineLook): string => /* glsl */ `
{
  gLookPaint = 1.0 - clamp(vSurfaceMask.x + vSurfaceMask.y, 0.0, 1.0);
  float lookShare = dot(vColor.rgb, vec3(0.3333));
  gLookKit = gLookPaint * (1.0 - smoothstep(${glslFloat(KIT_SHARE_LOW)}, ${glslFloat(KIT_SHARE_HIGH)}, lookShare));
  diffuseColor.rgb = mix(diffuseColor.rgb, ${MARINE_LOOK_SHADING[look].kitColor}, gLookKit);
}`;

export const marineLookMetalnessPatch = (look: MarineLook): string => {
  const s = MARINE_LOOK_SHADING[look];
  return `metalnessFactor = mix(mix(metalnessFactor, ${glslFloat(s.plateMetalness)}, gLookPaint), ${glslFloat(s.kitMetalness)}, gLookKit);`;
};

export const marineLookRoughnessPatch = (look: MarineLook): string => {
  const s = MARINE_LOOK_SHADING[look];
  return `roughnessFactor = mix(mix(roughnessFactor, ${glslFloat(s.plateRoughness)}, gLookPaint), ${glslFloat(s.kitRoughness)}, gLookKit);`;
};

/** Which parts reflect the environment: the bare metal, plus the kit for a reflective look. */
export const marineLookReflectionShare = (look: MarineLook): string =>
  `clamp(vSurfaceMask.x + gLookKit * ${glslFloat(MARINE_LOOK_SHADING[look].kitReflects)}, 0.0, 1.0)`;
