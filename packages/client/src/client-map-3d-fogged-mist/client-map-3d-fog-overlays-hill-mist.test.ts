import { describe, expect, it } from "vitest";
import { AdditiveBlending, Mesh, MultiplyBlending, Scene, ShaderLib, type Material } from "three";
import { createFoggedMistLayer } from "./client-map-3d-fogged-mist.js";
import { foggedMistHazeFragment } from "./client-map-3d-fogged-mist-haze.js";
import { FOG_HILL_MIST_PASS_ORDER_STEP, FOG_HILL_OVERLAY_LIFT, createFogOverlays } from "./client-map-3d-fog-overlays.js";
import { RENDER_ORDER } from "../client-map-3d-render-order.js";

const compileFragment = (material: Material): string => {
  const shader = { vertexShader: ShaderLib.basic.vertexShader, fragmentShader: ShaderLib.basic.fragmentShader, uniforms: {} as Record<string, unknown> };
  material.onBeforeCompile(shader as never, undefined as never);
  return shader.fragmentShader;
};

const setUp = () => {
  const scene = new Scene();
  const mist = createFoggedMistLayer(scene, () => 0);
  const overlays = createFogOverlays(scene, 4, mist.edgeUniforms, mist.hazeUniforms);
  const passFor = (tint: Mesh): Mesh | undefined =>
    scene.children.find((child): child is Mesh => child instanceof Mesh && child !== tint && child.geometry === tint.geometry);
  return { scene, mist, overlays, passFor };
};

describe("remembered owner tint over hills under the fogged mist (3D)", () => {
  it("hazes the tint's hill drapes with an exact additive pass, not by fading the tint to white", () => {
    // Regression: the multiply tint faded toward white above the sheet, which over a hazed dome left every remembered
    // hill top a shade darker than the tinted ground the sheet covers round it -- a patch with a hard outline.
    const { mist, overlays, passFor } = setUp();
    for (const tint of [overlays.fogOwnershipOverlay.settledHillMesh, overlays.fogOwnershipOverlay.frontierHillMesh]) {
      const tintMaterial = tint.material as Material;
      expect(tintMaterial.blending).toBe(MultiplyBlending);
      expect(compileFragment(tintMaterial)).not.toContain("fogMist"); // the tint itself stays unhazed
      const pass = passFor(tint);
      expect(pass).toBeDefined();
      const material = pass!.material as Material;
      expect(material.blending).toBe(AdditiveBlending);
      expect(material.depthWrite).toBe(false);
      expect(material.premultipliedAlpha).toBe(false); // SRC_ALPHA, ONE: the pass's alpha of 1 adds its colour as is
      expect(material.opacity).toBe(tintMaterial.opacity); // read back as A in M * a * A * (1 - T)
      expect(pass!.renderOrder).toBe(tint.renderOrder + FOG_HILL_MIST_PASS_ORDER_STEP); // multiply, then add
      const fragment = compileFragment(material);
      expect(fragment).toContain(foggedMistHazeFragment("multiplyMist", FOG_HILL_OVERLAY_LIFT).trim());
      expect(fragment).toContain("fogMist.a * gl_FragColor.a * (vec3(1.0) - gl_FragColor.rgb), 1.0);");
      expect(fragment).toMatch(/\} else \{\n\s*gl_FragColor = vec4\(0\.0\);\n\}/); // adds nothing below the sheet: the sheet hazes the tint there
      expect(fragment).not.toContain("discard;");
      expect(fragment).toContain("outgoingLight = mix(vec3(1.0), outgoingLight,"); // edge-clipped like the tint
      expect(fragment.indexOf("outgoingLight = mix(vec3(1.0)")).toBeLessThan(fragment.indexOf("foggedMistShade(uFogMistMask"));
      const shader = { vertexShader: ShaderLib.basic.vertexShader, fragmentShader: ShaderLib.basic.fragmentShader, uniforms: {} as Record<string, unknown> };
      material.onBeforeCompile(shader as never, undefined as never);
      expect(shader.uniforms.uFogMistMask).toBe(mist.hazeUniforms.uFogMistMask);
    }
    // Wash, then tint, then its pass -- never tied, so three's per-frame depth sort can't reorder them -- all before
    // the next slot's wash and anything after the fog layers.
    for (const [wash, tint, next] of [
      [overlays.fogDarkenOverlay.settledHillMesh, overlays.fogOwnershipOverlay.settledHillMesh, overlays.fogDarkenOverlay.frontierHillMesh.renderOrder],
      [overlays.fogDarkenOverlay.frontierHillMesh, overlays.fogOwnershipOverlay.frontierHillMesh, RENDER_ORDER.houseChargeAreaTint]
    ] as const) {
      expect(wash.renderOrder).toBeLessThan(tint.renderOrder);
      expect(tint.renderOrder + FOG_HILL_MIST_PASS_ORDER_STEP).toBeLessThan(next);
    }
    // Flat buckets keep the same wash-then-tint order, so the ground under the sheet composes the same way.
    expect(overlays.fogDarkenOverlay.settledMesh.renderOrder).toBeLessThan(overlays.fogOwnershipOverlay.settledMesh.renderOrder);
  });

  it("gives the slate wash no extra pass: a normal-blend wash is hazed exactly in place", () => {
    const { overlays, passFor } = setUp();
    for (const wash of [overlays.fogDarkenOverlay.settledHillMesh, overlays.fogDarkenOverlay.frontierHillMesh]) expect(passFor(wash)).toBeUndefined();
  });

  it("removes and disposes the additive pass with the tint", () => {
    const { scene, overlays, passFor } = setUp();
    const tint = overlays.fogOwnershipOverlay.settledHillMesh;
    const pass = passFor(tint)!;
    let disposed = false;
    (pass.material as Material).addEventListener("dispose", () => { disposed = true; });
    overlays.fogOwnershipOverlay.dispose();
    expect(disposed).toBe(true);
    expect(scene.children).not.toContain(pass);
  });
});

describe("fog overlay haze gate (3D)", () => {
  it("gates on the ground seen through the overlay's pixel, following the view ray to the parallel ground plane", () => {
    // Regression: a vertical gate (fragment height minus lift) disagreed with the sheet's depth test wherever the view
    // is slanted, in a band all round every remembered hill's crossing -- an emboss-like pale/dark outline.
    const fragment = foggedMistHazeFragment("normal", FOG_HILL_OVERLAY_LIFT);
    const lift = FOG_HILL_OVERLAY_LIFT.toFixed(4);
    expect(fragment).toContain("vec3 fogMistNormal = cross(dFdx(vFogMistScene), dFdy(vFogMistScene));");
    expect(fragment).toContain("fogMistNormal *= sign(fogMistNormal.y);"); // up-facing, whatever the triangle's winding
    expect(fragment).toContain("vec3 fogMistRay = vFogMistScene - cameraPosition;");
    // Seen from below its plane (a drape's back face past a hill's silhouette) or edge-on: gates as under the sheet.
    expect(fragment).toContain("float fogMistGroundY = -1e6;");
    expect(fragment).toContain(`if (fogMistRayDotN < -1e-3 * length(fogMistRay) * length(fogMistNormal)) fogMistGroundY = vFogMistScene.y - ${lift} * fogMistNormal.y / fogMistRayDotN * fogMistRay.y;`);
    // Derivatives come before the gate: they're undefined in non-uniform control flow.
    expect(fragment.indexOf("dFdx(")).toBeLessThan(fragment.indexOf("if (uFogMistOn > 0.5"));
    expect(fragment).toContain("if (uFogMistOn > 0.5 && fogMistGroundY > uFogMistPlaneY");
  });

  it("lands on the ground straight below when looking straight down, and further along the ray when slanted", () => {
    // The GLSL's ray-to-plane step, evaluated here with the same formula: ground plane = overlay plane - lift (vertical).
    const groundY = (fragmentY: number, normal: readonly [number, number, number], ray: readonly [number, number, number], lift: number): number => {
      const rayDotN = ray[0] * normal[0] + ray[1] * normal[1] + ray[2] * normal[2];
      return fragmentY - lift * normal[1] / rayDotN * ray[1];
    };
    expect(groundY(0.4, [0, 1, 0], [0, -1, 0], 0.03)).toBeCloseTo(0.37, 9);
    // A slope rising toward +x, seen along +x: the ray meets the ground before it has dropped the full lift.
    const n: [number, number, number] = [-0.5, 1, 0];
    const d: [number, number, number] = [1, -1, 0];
    const lift = 0.03;
    const y = groundY(0.4, n, d, lift);
    // Explicit: point P + t d on the plane through (P - lift * up) with normal n.
    const t = (lift * n[1]) / -(n[0] * d[0] + n[1] * d[1]);
    expect(y).toBeCloseTo(0.4 + t * d[1], 9);
    const hit = [t * d[0], 0.4 + t * d[1] - (0.4 - lift), 0];
    expect(hit[0]! * n[0] + hit[1]! * n[1]).toBeCloseTo(0, 9); // on the parallel ground plane
    expect(y).not.toBeCloseTo(0.4 - lift, 3); // and not the vertical drop the old gate used
  });
});
