// The waystation ancillaries looks (docs/cosmetics.md, "Found in
// waystations"): Void plate and Chrome vanguard. Neither has a model of its
// own. Each is the standard marine's bake, or the heavy armour's for a House
// running a Titanium Weapons Factory, in another material
// (createMarineMaterial in popup-marine-material.ts reads the GLSL below).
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
// The cheap tier: one material change and, for Void plate, a visor glow.
// Nothing moves, nothing is added: the Lancet guard (Count title) stays the
// most premium look.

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
  /** The visor's glow, or undefined to keep the bake's own (the heavy armour's orange). */
  readonly visorGlow?: string;
};

// Aether glows cyan-blue (docs/lore/galactic-lore.md).
const AETHER_BLUE = "vec3(0.22, 0.78, 1.0)";

export const MARINE_LOOK_SHADING: Readonly<Record<MarineLook, MarineLookShading>> = {
  // Matte black plate that drinks the light, with an aether-blue visor slit
  // and thin aether-blue lights where it meets the House plates.
  voidPlate: {
    kitColor: "vec3(0.014, 0.016, 0.022) + diffuseColor.rgb * 0.4",
    kitMetalness: 0.15,
    kitRoughness: 0.92,
    kitReflects: 0,
    plateRoughness: 0.75,
    plateMetalness: 0.2,
    visorGlow: AETHER_BLUE
  },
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
// The standard marine's helmet is painted 0.162; its visor is the front of
// the helmet at eye height, in the bake's rest pose (+z forward, y up, the
// soldier 0.052 tall). The heavy armour bakes its own visor as glow.
const HELMET_SHARE = 0.162;
const VISOR_Y = 0.0473;
const VISOR_HALF_HEIGHT = 0.0017;
const VISOR_FRONT_Z = 0.0014;
// Void plate's seam lights: a thin glowing line where the void plate meets
// the House's plates (knees, elbows, wrists), where the bake's team share
// passes between the kit's and the plates' values.
const SEAM_SHARE = 0.37;
const SEAM_HALF_WIDTH = 0.028;

/** Vertex declarations: the rest-pose position, for the standard marine's visor. */
export const MARINE_LOOK_VERTEX_DECLARATIONS = "varying vec3 vLookRest;";
export const MARINE_LOOK_VERTEX_BODY = "vLookRest = position;";

/** Fragment declarations, and the helpers each patch below reads. */
export const marineLookFragmentDeclarations = (): string => /* glsl */ `
varying vec3 vLookRest;
float gLookKit = 0.0;
float gLookPaint = 1.0;
float gLookVisor = 0.0;
float gLookLights = 0.0;
`;

/** After <color_fragment>: restyle the kit, find the visor. `masked`: the bake carries the bare-metal/glow mask. */
export const marineLookColorPatch = (look: MarineLook, masked: boolean): string => {
  const shading = MARINE_LOOK_SHADING[look];
  const visor = shading.visorGlow === undefined
    ? ""
    : masked
      // The heavy armour's baked visor glow, recoloured.
      ? `gLookVisor = vSurfaceMask.y;`
      : `gLookVisor = gLookPaint * (1.0 - smoothstep(0.012, 0.022, abs(lookShare - ${glslFloat(HELMET_SHARE)})))
    * smoothstep(${glslFloat(VISOR_FRONT_Z * 0.6)}, ${glslFloat(VISOR_FRONT_Z * 1.4)}, vLookRest.z)
    * (1.0 - smoothstep(${glslFloat(VISOR_HALF_HEIGHT * 0.7)}, ${glslFloat(VISOR_HALF_HEIGHT * 1.3)}, abs(vLookRest.y - ${glslFloat(VISOR_Y)})));`;
  return /* glsl */ `
{
  gLookPaint = 1.0 - clamp(vSurfaceMask.x + vSurfaceMask.y, 0.0, 1.0);
  float lookShare = dot(vColor.rgb, vec3(0.3333));
  gLookKit = gLookPaint * (1.0 - smoothstep(${glslFloat(KIT_SHARE_LOW)}, ${glslFloat(KIT_SHARE_HIGH)}, lookShare));
  diffuseColor.rgb = mix(diffuseColor.rgb, ${shading.kitColor}, gLookKit);
  ${visor}
  ${shading.visorGlow === undefined ? "" : `float lookSeam = gLookPaint * (1.0 - smoothstep(0.0, ${glslFloat(SEAM_HALF_WIDTH)}, abs(lookShare - ${glslFloat(SEAM_SHARE)})));
  // Lit here, apart from the heavy armour's visor, which its mask already lights.
  gLookLights = max(${masked ? "0.0" : "gLookVisor"}, lookSeam * 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, ${shading.visorGlow} * 0.6, max(gLookVisor, lookSeam));`}
}`;
};

export const marineLookMetalnessPatch = (look: MarineLook): string => {
  const s = MARINE_LOOK_SHADING[look];
  return `metalnessFactor = mix(mix(metalnessFactor, ${glslFloat(s.plateMetalness)}, gLookPaint), ${glslFloat(s.kitMetalness)}, gLookKit);`;
};

export const marineLookRoughnessPatch = (look: MarineLook): string => {
  const s = MARINE_LOOK_SHADING[look];
  return `roughnessFactor = mix(mix(roughnessFactor, ${glslFloat(s.plateRoughness)}, gLookPaint), ${glslFloat(s.kitRoughness)}, gLookKit);`;
};

/** The glow colour for the mask's glowing parts: the look's visor colour, or the bake's own. */
export const marineLookGlowColor = (look: MarineLook | undefined): string => {
  const glow = look === undefined ? undefined : MARINE_LOOK_SHADING[look].visorGlow;
  return glow === undefined ? "vColor.rgb" : glow;
};

/** Extra emission: the seam lights, and the standard marine's visor (the heavy armour's glows through the mask's own line). */
export const marineLookEmissivePatch = (look: MarineLook): string => {
  const glow = MARINE_LOOK_SHADING[look].visorGlow;
  return glow === undefined ? "" : `totalEmissiveRadiance += ${glow} * 1.8 * gLookLights;`;
};

/** Which parts reflect the environment: the bare metal, plus the kit for a reflective look. */
export const marineLookReflectionShare = (look: MarineLook): string =>
  `clamp(vSurfaceMask.x + gLookKit * ${glslFloat(MARINE_LOOK_SHADING[look].kitReflects)}, 0.0, 1.0)`;
