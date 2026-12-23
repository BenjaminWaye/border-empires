// Materials for a building skin's light (docs/cosmetics.md, "Set skins").
//
// The map has no bloom pass, so a cyan stripe painted on would read as flat
// paint. Two cheap parts make it read as light instead, on skinned pieces
// only (nothing else's look or cost changes):
//   - the body material emits the skin's light from every vertex with a
//     `skinGlow` above 0 (skin-geometry-builder.ts), above 1 so tone mapping
//     pushes the strip's core towards white, as a lit tube looks;
//   - a halo: soft quads either side of each strip, added onto what is behind
//     them in the light's colour and fading to nothing at their edges, so the
//     light spills onto the armour round it. Unlit, no depth write, one draw
//     per piece sharing the piece's transforms: about what one extra
//     instanced box costs, with no render target or full-screen pass.
import { AdditiveBlending, Color, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, type WebGLProgramParametersWithUniforms } from "three";

type Rgb = readonly [number, number, number];

export type SkinBodyFinish = {
  /** sRGB hex of the body; vertex shades multiply it. */
  readonly color: string;
  readonly roughness: number;
  readonly metalness: number;
};

/** A vertex-shaded, flat-shaded standard material whose `skinGlow` vertices emit `light` (linear RGB) times `strength`. */
export const createSkinBodyMaterial = (finish: SkinBodyFinish, light: Rgb, strength: number): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({ color: finish.color, vertexColors: true, roughness: finish.roughness, metalness: finish.metalness, flatShading: true });
  const glow = new Color(light[0] * strength, light[1] * strength, light[2] * strength);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uSkinLight = { value: glow };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float skinGlow;\nvarying float vSkinGlow;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSkinGlow = skinGlow;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uSkinLight;\nvarying float vSkinGlow;")
      // A lit strip has no diffuse of its own: it is all light.
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - clamp(vSkinGlow, 0.0, 1.0);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += uSkinLight * vSkinGlow;");
  };
  material.customProgramCacheKey = () => "building-skin-glow";
  return material;
};

/** The additive halo round a skin's light strips, in `light` (linear RGB). */
export const createSkinHaloMaterial = (light: Rgb, opacity: number): MeshBasicMaterial =>
  new MeshBasicMaterial({
    toneMapped: false,
    color: new Color(light[0], light[1], light[2]),
    vertexColors: true,
    transparent: true,
    opacity,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
    fog: false
  });
