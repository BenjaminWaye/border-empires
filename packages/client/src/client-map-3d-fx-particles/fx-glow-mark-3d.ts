import { AdditiveBlending, Color, Mesh, MeshBasicMaterial, NormalBlending, SRGBColorSpace, type BufferGeometry } from "three";
import type { Rgb } from "../client-fx-physics/fx-particle-sim.js";
import { fxUnderlayOpacity, fxUnderlayRgb } from "../client-fx-physics/fx-glow-contrast.js";

// A flat additive glow (ground ring, flash disc) for the true-3D map that
// keeps its hue on bright ground: a darker, saturated normal-blended underlay
// of the same shape sits just beneath it as a child, so it inherits the
// mark's transform and visibility (client-fx-physics/fx-glow-contrast.ts).
// Underlays render one step before the glows (renderOrder) so that, where
// several marks overlap, no underlay covers another mark's glow.

/** How far below the glow (in the mark's local units) the underlay sits. */
const UNDERLAY_OFFSET = 0.002;
/** Render order of underlays relative to their glow mark. */
export const FX_GLOW_UNDERLAY_RENDER_ORDER_OFFSET = -1;

export type FxGlowMark3D = {
  /** The additive glow; add it to the scene and move/scale/hide it like any mesh. */
  readonly mesh: Mesh;
  readonly underlay: Mesh;
  /** Sets the glow's opacity; the underlay follows in proportion. */
  readonly setOpacity: (opacity: number) => void;
  /** Disposes both materials (the geometry is the caller's). */
  readonly dispose: () => void;
};

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/**
 * `color` is sRGB 0..1. `offsetAxis` is the mark's local axis pointing up off
 * the ground: "z" for a flat shape rotated onto the ground, "y" for an upright one.
 */
export const createFxGlowMark3D = (geometry: BufferGeometry, color: Rgb, offsetAxis: "y" | "z" = "z"): FxGlowMark3D => {
  const glowMaterial = new MeshBasicMaterial({
    toneMapped: false,
    color: new Color().setRGB(color[0], color[1], color[2], SRGBColorSpace),
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false
  });
  const shade = fxUnderlayRgb(color);
  const underlayMaterial = new MeshBasicMaterial({
    toneMapped: false,
    color: new Color().setRGB(shade[0], shade[1], shade[2], SRGBColorSpace),
    transparent: true,
    opacity: 0,
    blending: NormalBlending,
    depthWrite: false
  });
  const mesh = new Mesh(geometry, glowMaterial);
  const underlay = new Mesh(geometry, underlayMaterial);
  underlay.position[offsetAxis] = -UNDERLAY_OFFSET;
  underlay.renderOrder = mesh.renderOrder + FX_GLOW_UNDERLAY_RENDER_ORDER_OFFSET;
  underlay.visible = fxUnderlayOpacity(color, 1) > 0;
  mesh.add(underlay);
  return {
    mesh,
    underlay,
    setOpacity: (opacity) => {
      glowMaterial.opacity = clamp01(opacity);
      underlayMaterial.opacity = fxUnderlayOpacity(color, opacity);
    },
    dispose: () => {
      glowMaterial.dispose();
      underlayMaterial.dispose();
    }
  };
};
