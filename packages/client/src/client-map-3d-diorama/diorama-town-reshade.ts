// One-model re-shade test (owner rule: one model first, shown before any more).
// Makes the shipped town belong in the Diorama world without touching its
// geometry, silhouette, animation or the game's own town overlay code.
//
// The style reference keeps the town dark: deep navy stone with gold trim,
// standing straight on worn earth with no tray under it. So: the towers go
// from flat grey to dark slate-blue stone with scanned rock grain, the mirror
// glass to a deep quiet navy, the brass a little aged; the black marble plate
// becomes the same packed earth as the worn ground round the town, so it
// stops reading as a base; dust climbs the feet of the walls; and the whole
// town takes the drifting cloud shadows the land takes.
//
// Works from outside: it finds the live town meshes createTownOverlay added to
// the scene by name and appends one colour step to each material's shader.

import type { InstancedMesh, MeshStandardMaterial, Scene, WebGLProgramParametersWithUniforms, WebGLRenderer } from "three";
import { DIORAMA_GLSL_CLOUDS, type DioramaCloudUniforms } from "./diorama-clouds.js";
import { DIORAMA_GLSL_NOISE } from "./diorama-glsl-noise.js";
import { loadDioramaScan } from "./diorama-scans.js";

type Part = "body" | "metal" | "glass" | "plinth";

const VERTEX_DECLARATIONS = /* glsl */ `
varying vec3 vDioTownWorld;
varying float vDioTownHeight;
`;

// Before the spin: the grain is fixed to each part, in the town's own place.
const VERTEX_PATCH = /* glsl */ `
vDioTownHeight = position.y;
#ifdef USE_INSTANCING
  vDioTownWorld = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
#else
  vDioTownWorld = (modelMatrix * vec4(position, 1.0)).xyz;
#endif
`;

const FRAGMENT_DECLARATIONS = /* glsl */ `
varying vec3 vDioTownWorld;
varying float vDioTownHeight;
uniform sampler2D uDioTownStone;
uniform sampler2D uDioTownEarth;
${DIORAMA_GLSL_NOISE}
${DIORAMA_GLSL_CLOUDS}
const vec3 DIO_LUMA = vec3(0.2126, 0.7152, 0.0722);
// The worn ground the town stands on (diorama-terrain.ts, uEarth).
const vec3 DIO_TOWN_EARTH = vec3(0.6, 0.48, 0.25);
`;

// Shared lead-in: the face's own direction (the model is flat-shaded), scanned
// grain projected along it, and how close to the ground the fragment is.
const PRELUDE = /* glsl */ `
  vec3 dioFace = normalize(cross(dFdx(vDioTownWorld), dFdy(vDioTownWorld)));
  vec3 dioW = pow(abs(dioFace), vec3(4.0));
  dioW /= dioW.x + dioW.y + dioW.z;
  vec3 dioP = vDioTownWorld;
  vec3 dioStone = texture2D(uDioTownStone, dioP.zy * 5.0).rgb * dioW.x + texture2D(uDioTownStone, dioP.xz * 5.0).rgb * dioW.y + texture2D(uDioTownStone, dioP.xy * 5.0).rgb * dioW.z;
  float dioGrain = clamp(dot(dioStone, DIO_LUMA) / 0.17, 0.45, 1.7);
  vec3 dioEarthTex = texture2D(uDioTownEarth, dioP.xz * 1.6).rgb;
  vec3 dioEarth = DIO_TOWN_EARTH * clamp(dot(dioEarthTex, DIO_LUMA) / 0.2, 0.6, 1.4);
  float dioDust = 1.0 - smoothstep(0.004, 0.085, vDioTownHeight + (dioNoise(dioP.xz * 60.0 + dioP.y * 40.0) - 0.5) * 0.03);
  float dioFoot = mix(0.62, 1.0, smoothstep(0.0, 0.16, vDioTownHeight));
  vec3 dioShade = dioCloudShade(dioP.xz);
`;

const RESHADE: Record<Part, string> = {
  // Grey stone to dark slate-blue stone with grain; the parks to the land's grass.
  body: /* glsl */ `
{
${PRELUDE}
  vec3 c = diffuseColor.rgb;
  float l = dot(c, DIO_LUMA);
  float park = smoothstep(0.02, 0.1, c.g - max(c.r, c.b));
  vec3 stone = mix(c, l * vec3(0.62, 0.7, 0.98), 0.8) * 0.42 * mix(0.6, 1.25, dioGrain - 0.45);
  vec3 grass = vec3(0.15, 0.25, 0.07) * (0.6 + l * 1.5);
  c = mix(stone, grass, park);
  c = mix(c, dioEarth * 0.8, dioDust * 0.6);
  diffuseColor.rgb = c * dioFoot * dioShade;
}
`,
  // Brass kept, deeper and a little aged.
  metal: /* glsl */ `
{
${PRELUDE}
  vec3 c = diffuseColor.rgb;
  float l = dot(c, DIO_LUMA);
  c = mix(c, l * vec3(1.3, 1.02, 0.58), 0.3) * mix(0.72, 1.0, dioGrain - 0.45);
  c = mix(c, dioEarth * 0.7, dioDust * 0.45);
  diffuseColor.rgb = c * dioFoot * dioShade;
  roughnessFactor = clamp(roughnessFactor + (dioGrain - 1.0) * 0.25, 0.3, 0.9);
}
`,
  // Mirror blue to a deep navy that carries only a little sky.
  glass: /* glsl */ `
{
${PRELUDE}
  vec3 c = diffuseColor.rgb;
  float l = dot(c, DIO_LUMA);
  c = mix(c, vec3(0.03, 0.055, 0.12) * (0.6 + l * 3.0), 0.88);
  c = mix(c, dioEarth * 0.7, dioDust * 0.5);
  diffuseColor.rgb = c * dioFoot * dioShade;
}
`,
  // The marble plate becomes the packed earth round the town: streets worn a
  // touch darker, its low wall an earthen bank, no veining.
  plinth: /* glsl */ `
{
${PRELUDE}
  float l = dot(diffuseColor.rgb, DIO_LUMA);
  float pale = smoothstep(0.02, 0.2, l);
  vec3 c = dioEarth * mix(0.86, 1.0, pale) * (0.92 + 0.16 * dioNoise(dioP.xz * 14.0));
  c *= mix(0.74, 1.0, smoothstep(0.3, 0.8, abs(dioFace.y)));
  diffuseColor.rgb = c * dioShade;
  roughnessFactor = 0.96;
}
`
};

type TownScans = { readonly uDioTownStone: { value: ReturnType<typeof loadDioramaScan> }; readonly uDioTownEarth: { value: ReturnType<typeof loadDioramaScan> } };

const reshade = (material: MeshStandardMaterial, part: Part, uniforms: DioramaCloudUniforms & TownScans): void => {
  const previous = material.onBeforeCompile.bind(material);
  const previousKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer: WebGLRenderer) => {
    previous(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_DECLARATIONS}`)
      .replace("#include <project_vertex>", `${VERTEX_PATCH}\n#include <project_vertex>`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_DECLARATIONS}`)
      .replace("#include <lights_physical_fragment>", `${RESHADE[part]}\n#include <lights_physical_fragment>`);
  };
  material.customProgramCacheKey = () => `${previousKey()}|diorama-town-${part}`;
  if (part === "glass") {
    material.metalness = 0.45;
    material.roughness = 0.34;
    material.envMapIntensity *= 0.5;
  } else if (part === "metal") {
    material.metalness = 0.6;
    material.roughness = 0.5;
    material.envMapIntensity *= 0.7;
  } else if (part === "body") {
    material.roughness = 0.9;
  } else {
    material.envMapIntensity *= 0.15;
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

export type DioramaTownReshade = { readonly dispose: () => void };

/** Re-shades the live town meshes already in `scene`. Call once, after createTownOverlay. */
export const applyDioramaTownReshade = (scene: Scene, clouds: DioramaCloudUniforms): DioramaTownReshade => {
  const stone = loadDioramaScan("rock_face_03_diff.jpg");
  const earth = loadDioramaScan("gray_rocks_diff.jpg");
  const uniforms = { ...clouds, uDioTownStone: { value: stone }, uDioTownEarth: { value: earth } };
  const done = new Set<MeshStandardMaterial>();
  scene.traverse((object) => {
    const part = partOf(object.name);
    const material = (object as InstancedMesh).material as MeshStandardMaterial | undefined;
    if (!part || !material || done.has(material)) return;
    done.add(material);
    reshade(material, part, uniforms);
  });
  return { dispose: () => { stone.dispose(); earth.dispose(); } };
};
