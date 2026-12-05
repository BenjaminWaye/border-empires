import { describe, expect, it } from "vitest";
import { LinearFilter, Mesh, MeshBasicMaterial, MeshLambertMaterial, RepeatWrapping, Scene, ShaderLib, ShaderMaterial, type Material } from "three";
import { applyFoggedEdgeClip } from "../client-map-3d-fogged-mist/client-map-3d-fogged-edge-clip.js";
import { applyFoggedMistHaze } from "../client-map-3d-fogged-mist/client-map-3d-fogged-mist-haze.js";
import { createFoggedMistLayer } from "../client-map-3d-fogged-mist/client-map-3d-fogged-mist.js";
import { applyUnexploredStormClip } from "../client-map-3d-unexplored-storm/client-map-3d-unexplored-storm-clip.js";
import { STORM_FIELD_GLSL } from "../client-map-3d-unexplored-storm/client-map-3d-unexplored-storm-field-glsl.js";
import { createUnexploredStormLayer } from "../client-map-3d-unexplored-storm/client-map-3d-unexplored-storm.js";
import { STORM_NOISE_SIZE, latticeHash2Uint, stormNoiseTexels, stormNoiseUniform } from "./client-map-3d-storm-noise-texture.js";

// Independent port of LATTICE_HASH_GLSL in exact BigInt uint32 maths, so the
// Math.imul port in the module is checked against the GLSL, not against itself.
const MASK = 0xffffffffn;
const mixRef = (input: bigint): bigint => {
  let h = input & MASK;
  h ^= h >> 16n;
  h = (h * 0x7feb352dn) & MASK;
  h ^= h >> 15n;
  h = (h * 0x846ca68bn) & MASK;
  h ^= h >> 16n;
  return h;
};
const latticeHash2Ref = (x: number, y: number): number =>
  Number(mixRef(((BigInt(x) * 1597334677n) & MASK) ^ ((BigInt(y) * 3812015801n) & MASK)));

const sheetMaterials = (scene: Scene): ShaderMaterial[] => {
  const found: ShaderMaterial[] = [];
  scene.traverse((object) => {
    const material = (object as Mesh).material;
    if (material instanceof ShaderMaterial) found.push(material);
  });
  return found;
};

describe("baked storm/mist noise lattice (3D)", () => {
  it("holds the same integer lattice hash the GLSL computes", () => {
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [17, 9], [255, 255], [128, 3], [200, 77]] as const) {
      expect(latticeHash2Uint(x, y)).toBe(latticeHash2Ref(x, y));
    }
    const texels = stormNoiseTexels();
    expect(texels).toHaveLength(STORM_NOISE_SIZE * STORM_NOISE_SIZE);
    expect(texels[9 * STORM_NOISE_SIZE + 17]).toBe(latticeHash2Ref(17, 9) >>> 24);
    // A real spread of values, not a constant or a short cycle.
    expect(new Set(texels).size).toBeGreaterThan(250);
  });

  it("wraps and filters so one bilinear read is value noise across tile seams", () => {
    const texture = stormNoiseUniform().value;
    expect(texture.wrapS).toBe(RepeatWrapping);
    expect(texture.wrapT).toBe(RepeatWrapping);
    expect(texture.magFilter).toBe(LinearFilter);
    expect(texture.minFilter).toBe(LinearFilter);
    expect(texture.generateMipmaps).toBe(false);
    expect(stormNoiseUniform()).toBe(stormNoiseUniform()); // one texture for the renderer
  });

  it("gives every shader that carries the storm noise its texture", () => {
    // Regression guard: a shader that includes STORM_FIELD_GLSL without the
    // uniform would sample an unbound texture and draw flat fog.
    expect(STORM_FIELD_GLSL).toContain("uniform sampler2D uStormNoise;");
    const stormScene = new Scene();
    createUnexploredStormLayer(stormScene, () => 0);
    const mistScene = new Scene();
    const mist = createFoggedMistLayer(mistScene, () => 0);
    for (const material of [...sheetMaterials(stormScene), ...sheetMaterials(mistScene)]) {
      expect(material.uniforms.uStormNoise).toBe(stormNoiseUniform());
    }
    expect(sheetMaterials(stormScene).length + sheetMaterials(mistScene).length).toBeGreaterThanOrEqual(2);

    const compile = (material: Material, lib: "basic" | "lambert"): Record<string, unknown> => {
      const shader = { vertexShader: ShaderLib[lib].vertexShader, fragmentShader: ShaderLib[lib].fragmentShader, uniforms: {} as Record<string, unknown> };
      material.onBeforeCompile(shader as never, undefined as never);
      return shader.uniforms;
    };
    const clipped = new MeshLambertMaterial();
    applyUnexploredStormClip(clipped, {
      uStormClipMask: { value: null },
      uStormClipMaskMin: { value: null },
      uStormClipMaskSize: { value: null },
      uStormClipOrigin: { value: null },
      uStormClipTime: { value: 0 },
      uStormClipPlaneY: { value: 0 }
    });
    expect(compile(clipped, "lambert").uStormNoise).toBe(stormNoiseUniform());

    const edged = new MeshBasicMaterial();
    applyFoggedEdgeClip(edged, mist.edgeUniforms, "alpha");
    expect(compile(edged, "basic").uStormNoise).toBe(stormNoiseUniform());

    const hazed = new MeshLambertMaterial();
    applyFoggedMistHaze(hazed, mist.hazeUniforms);
    expect(compile(hazed, "lambert").uStormNoise).toBe(stormNoiseUniform());
  });
});
