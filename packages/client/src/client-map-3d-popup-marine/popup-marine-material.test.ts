import { describe, expect, it, vi } from "vitest";
import { Texture, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from "three";

vi.mock("../client-lighting-tuner/client-lighting-tuner-settings.js", () => ({
  getLightingSettings: () => ({ envIntensity: 0.8 })
}));

const { createMarineMaterial, createMarineMaterialFor } = await import("./popup-marine-material.js");

const CHUNKS = ["common", "begin_vertex", "color_fragment", "metalnessmap_fragment", "roughnessmap_fragment", "emissivemap_fragment", "lights_fragment_maps"];

const compile = (material: ReturnType<typeof createMarineMaterial>): WebGLProgramParametersWithUniforms => {
  const source = CHUNKS.map((chunk) => `#include <${chunk}>`).join("\n");
  const shader = { uniforms: {}, vertexShader: source, fragmentShader: source } as unknown as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as WebGLRenderer);
  return shader;
};

describe("createMarineMaterial", () => {
  it("leaves the standard marine's material unpatched and unreflective", () => {
    const envMap = new Texture();
    const material = createMarineMaterial(false, envMap);
    expect(material.envMap).toBeNull();
    const shader = compile(material);
    expect(shader.fragmentShader).not.toContain("vSurfaceMask");
  });

  it("renders a masked model's bare metal and glow, reflecting only on the metal", () => {
    const envMap = new Texture();
    const material = createMarineMaterial(true, envMap);
    expect(material.envMap).toBe(envMap);
    expect(material.envMapIntensity).toBe(0.8);
    const shader = compile(material);
    expect(shader.vertexShader).toContain("attribute vec3 _mask;");
    expect(shader.fragmentShader).toContain("metalnessFactor = mix(");
    expect(shader.fragmentShader).toContain("totalEmissiveRadiance += vColor.rgb");
    expect(shader.fragmentShader).toContain("radiance *= vSurfaceMask.x;");
  });

  it("gives the chrome look its own program, restyling only the dark kit and keeping the mask's metal", () => {
    const envMap = new Texture();
    const chrome = createMarineMaterialFor("chromeTitan", envMap);
    expect(chrome.envMap).toBe(envMap);
    const chromeShader = compile(chrome);
    expect(chromeShader.vertexShader).toContain("attribute vec3 _mask;");
    // The look comes first, so the titanium edging still ends up as the mask paints it.
    const fragment = chromeShader.fragmentShader;
    expect(fragment.indexOf("gLookKit = gLookPaint")).toBeLessThan(fragment.indexOf("vSurfaceMask.x);"));
    expect(fragment).toContain("float lookReflects = clamp(vSurfaceMask.x + gLookKit");
    const keys = new Set([chrome, createMarineMaterialFor("heavy"), createMarineMaterialFor("chrome")].map((m) => m.customProgramCacheKey()));
    expect(keys.size).toBe(3);
  });

  // The Void Legion is its own bake (bake-popup-marine-void-legion-model.py):
  // its black plate is the mask's bare metal and its lights the mask's glow,
  // so it wears the plain masked material, no look patch.
  it("dresses the Void Legion in its own bake's masked material", () => {
    const envMap = new Texture();
    for (const model of ["voidPlate", "voidPlateTitan"] as const) {
      const material = createMarineMaterialFor(model, envMap);
      expect(material.envMap).toBe(envMap);
      const shader = compile(material);
      expect(shader.vertexShader).toContain("attribute vec3 _mask;");
      expect(shader.fragmentShader).toContain("totalEmissiveRadiance += vColor.rgb");
      expect(shader.fragmentShader).not.toContain("gLook");
    }
  });

  it("leaves the bake's own materials unchanged", () => {
    expect(compile(createMarineMaterialFor("heavy")).fragmentShader).not.toContain("gLook");
    expect(createMarineMaterialFor("standard").onBeforeCompile.toString()).not.toContain("gLook");
  });
});
