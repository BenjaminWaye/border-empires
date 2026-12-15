// One-model re-shade test (owner rule: one model first, shown before any more).
// Re-colours the shipped town's materials for the Diorama look without touching
// its geometry, silhouette, animation or the game's own town overlay code: the
// black marble base becomes pale worn flagstone, the grey towers warm
// limestone, the mirror-blue glass a soft slate blue, the lime parks the
// slice's own grass green, and the brass loses its mirror polish.
//
// Works from outside: it finds the live town meshes createTownOverlay added to
// the scene by name and appends one colour step to each material's shader.

import type { InstancedMesh, MeshStandardMaterial, Scene, WebGLProgramParametersWithUniforms, WebGLRenderer } from "three";

type Part = "body" | "metal" | "glass" | "plinth";

const LUMA = "vec3(0.2126, 0.7152, 0.0722)";

const RESHADE: Record<Part, string> = {
  // Grey stone to sunlit limestone; the parks to the terrain's grass.
  body: /* glsl */ `
{
  vec3 c = diffuseColor.rgb;
  float l = dot(c, ${LUMA});
  float park = smoothstep(0.02, 0.1, c.g - max(c.r, c.b));
  vec3 stone = mix(c, l * vec3(1.3, 1.14, 0.9), 0.72) * 1.12;
  vec3 grass = vec3(0.19, 0.3, 0.085) * (0.6 + l * 1.5);
  diffuseColor.rgb = mix(stone, grass, park);
}
`,
  // Brass kept, a little paler and warmer; iron lifted off black.
  metal: /* glsl */ `
{
  vec3 c = diffuseColor.rgb;
  float l = dot(c, ${LUMA});
  diffuseColor.rgb = mix(c, l * vec3(1.32, 1.08, 0.72), 0.35) * 1.08 + vec3(0.012, 0.01, 0.008);
}
`,
  // Mirror navy to a soft slate blue that sits with the sea and sky.
  glass: /* glsl */ `
{
  vec3 c = diffuseColor.rgb;
  float l = dot(c, ${LUMA});
  diffuseColor.rgb = mix(c, vec3(0.2, 0.36, 0.46) * (0.55 + l * 3.0), 0.75);
}
`,
  // Black and charcoal marble to pale flagstone: streets a worn tan, the
  // kerb and wall lighter, the veining left only as faint cracks.
  plinth: /* glsl */ `
{
  float l = dot(diffuseColor.rgb, ${LUMA});
  float pale = smoothstep(0.02, 0.2, l);
  vec3 flag = vec3(0.47, 0.39, 0.27) * (0.86 + 0.28 * marbleCloud);
  diffuseColor.rgb = mix(flag * 0.84, flag * 1.16, pale);
  roughnessFactor = 0.92;
}
`
};

const reshade = (material: MeshStandardMaterial, part: Part): void => {
  const previous = material.onBeforeCompile.bind(material);
  const previousKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer) => {
    previous(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_physical_fragment>", `${RESHADE[part]}\n#include <lights_physical_fragment>`);
  };
  material.customProgramCacheKey = () => `${previousKey()}|diorama-town-${part}`;
  if (part === "glass") {
    material.metalness = 0.3;
    material.roughness = 0.38;
    material.envMapIntensity *= 0.6;
  } else if (part === "metal") {
    material.metalness = 0.5;
    material.roughness = 0.52;
  } else if (part === "body") {
    material.roughness = 0.9;
  } else {
    material.envMapIntensity *= 0.35;
  }
  material.needsUpdate = true;
};

const partOf = (name: string): Part | undefined => {
  if (!name.startsWith("town-") || name.startsWith("town-still-")) return undefined;
  if (name.endsWith("-metal")) return "metal";
  if (name.endsWith("-glass")) return "glass";
  if (name.endsWith("-plinth")) return "plinth";
  if (name.endsWith("-glow") || name.endsWith("-halo") || name.endsWith("-steam")) return undefined;
  return "body";
};

/** Re-shades the live town meshes already in `scene`. Call once, after createTownOverlay. */
export const applyDioramaTownReshade = (scene: Scene): void => {
  const done = new Set<MeshStandardMaterial>();
  scene.traverse((object) => {
    const part = partOf(object.name);
    const material = (object as InstancedMesh).material as MeshStandardMaterial | undefined;
    if (!part || !material || done.has(material)) return;
    done.add(material);
    reshade(material, part);
  });
};
