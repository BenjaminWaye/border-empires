// The Void Legion fort's pieces (docs/cosmetics.md, "Set skins"): the same
// wall and tower boxes as the default fort (client-map-3d-fort-overlay.ts),
// so the silhouette, footprint and height are unchanged, with modest armour
// detail on and just proud of their faces -- a gunmetal crown and foot, panel
// seams, vents, a light strip under the crown and a fainter one along the
// foot -- and the halo quads that make each strip read as light.
//
// Every piece is built centred on the origin, as BoxGeometry is, so the fort
// overlay's transforms (rise under construction, breach stubs) apply as they
// do to the default boxes.
import type { BufferGeometry } from "three";
import { buildSkinBoxes, buildSkinHalos, type SkinBox, type SkinHaloQuad } from "./skin-geometry-builder.js";

export type FortDimensions = {
  readonly wallLength: number;
  readonly wallHeight: number;
  readonly wallThickness: number;
  readonly towerSide: number;
  readonly towerHeight: number;
};

export type FortSkinGeometry = {
  readonly wallAlongX: BufferGeometry;
  readonly wallAlongZ: BufferGeometry;
  readonly tower: BufferGeometry;
  readonly wallHaloAlongX: BufferGeometry;
  readonly wallHaloAlongZ: BufferGeometry;
  readonly towerHalo: BufferGeometry;
};

// Vertex shades: the material's colour times these.
const BODY = 1;
const TRIM = 1.9;
const SEAM = 0.35;
const FOOT = 0.7;

const wallBoxes = (d: FortDimensions): SkinBox[] => {
  const L = d.wallLength;
  const H = d.wallHeight;
  const T = d.wallThickness;
  const top = H / 2;
  const boxes: SkinBox[] = [
    { size: [L, H, T], at: [0, 0, 0], shade: BODY },
    // Gunmetal crown, a little proud of both faces.
    { size: [L, 0.026, T * 1.3], at: [0, top - 0.013, 0], shade: TRIM },
    // The light strip just under the crown, and a fainter one above the foot.
    { size: [L * 0.985, 0.009, T * 1.12], at: [0, top - 0.046, 0], shade: 0, glow: 1 },
    { size: [L, 0.03, T * 1.18], at: [0, -top + 0.015, 0], shade: FOOT },
    { size: [L * 0.985, 0.006, T * 1.2], at: [0, -top + 0.041, 0], shade: 0, glow: 0.6 }
  ];
  // Armour panels: vertical seams, each topped with a lit node, and a vent low on two panels.
  for (const x of [-L * 0.3, 0, L * 0.3]) {
    boxes.push({ size: [0.007, H * 0.62, T * 1.06], at: [x, -0.01, 0], shade: SEAM });
    boxes.push({ size: [0.016, 0.012, T * 1.1], at: [x, top - 0.075, 0], shade: 0, glow: 0.9 });
  }
  for (const x of [-L * 0.15, L * 0.15]) {
    for (const dy of [0, 0.016]) boxes.push({ size: [0.07, 0.006, T * 1.06], at: [x, -top + 0.08 + dy, 0], shade: SEAM });
  }
  return boxes;
};

const towerBoxes = (d: FortDimensions): SkinBox[] => {
  const S = d.towerSide;
  const H = d.towerHeight;
  const top = H / 2;
  const boxes: SkinBox[] = [
    { size: [S, H, S], at: [0, 0, 0], shade: BODY },
    { size: [S * 1.14, 0.032, S * 1.14], at: [0, top - 0.016, 0], shade: TRIM },
    { size: [S * 1.06, 0.007, S * 1.06], at: [0, top - 0.05, 0], shade: 0, glow: 1 },
    { size: [S * 1.06, 0.007, S * 1.06], at: [0, top - 0.074, 0], shade: 0, glow: 1 },
    { size: [S * 1.12, 0.034, S * 1.12], at: [0, -top + 0.017, 0], shade: FOOT },
    // A lit beacon cap on the crown.
    { size: [S * 0.32, 0.018, S * 0.32], at: [0, top + 0.009, 0], shade: 0, glow: 1.2 }
  ];
  // A tall light slit down the middle of each face.
  for (const [x, z, sx, sz] of [[S / 2, 0, 0.01, 0.012], [-S / 2, 0, 0.01, 0.012], [0, S / 2, 0.012, 0.01], [0, -S / 2, 0.012, 0.01]] as const) {
    boxes.push({ size: [sx, H * 0.36, sz], at: [x, -0.02, z], shade: 0, glow: 0.85 });
  }
  return boxes;
};

const wallHalos = (d: FortDimensions): SkinHaloQuad[] => {
  const top = d.wallHeight / 2;
  const face = (d.wallThickness * 1.3) / 2 + 0.003;
  const quads: SkinHaloQuad[] = [];
  for (const z of [face, -face]) {
    quads.push({ at: [0, top - 0.046, z], halfLength: d.wallLength * 0.49, halfWidth: 0.026, along: 0, facing: 2, strength: 1 });
    quads.push({ at: [0, -top + 0.041, z], halfLength: d.wallLength * 0.49, halfWidth: 0.016, along: 0, facing: 2, strength: 0.55 });
  }
  return quads;
};

const towerHalos = (d: FortDimensions): SkinHaloQuad[] => {
  const top = d.towerHeight / 2;
  const face = (d.towerSide * 1.14) / 2 + 0.003;
  const quads: SkinHaloQuad[] = [];
  for (const sign of [1, -1]) {
    quads.push({ at: [0, top - 0.062, sign * face], halfLength: d.towerSide * 0.55, halfWidth: 0.03, along: 0, facing: 2, strength: 1 });
    quads.push({ at: [sign * face, top - 0.062, 0], halfLength: d.towerSide * 0.55, halfWidth: 0.03, along: 2, facing: 0, strength: 1 });
    // The slits' glow: tall and narrow, fading sideways.
    quads.push({ at: [0, -0.02, sign * (d.towerSide / 2 + 0.004)], halfLength: d.towerHeight * 0.2, halfWidth: 0.02, along: 1, facing: 2, strength: 0.7 });
    quads.push({ at: [sign * (d.towerSide / 2 + 0.004), -0.02, 0], halfLength: d.towerHeight * 0.2, halfWidth: 0.02, along: 1, facing: 0, strength: 0.7 });
  }
  return quads;
};

export const buildFortSkinGeometry = (d: FortDimensions): FortSkinGeometry => {
  const wallAlongX = buildSkinBoxes(wallBoxes(d));
  const wallHaloAlongX = buildSkinHalos(wallHalos(d));
  return {
    wallAlongX,
    wallAlongZ: wallAlongX.clone().rotateY(Math.PI / 2),
    tower: buildSkinBoxes(towerBoxes(d)),
    wallHaloAlongX,
    wallHaloAlongZ: wallHaloAlongX.clone().rotateY(Math.PI / 2),
    towerHalo: buildSkinHalos(towerHalos(d))
  };
};

export const disposeFortSkinGeometry = (geometry: FortSkinGeometry): void => {
  for (const part of Object.values(geometry)) part.dispose();
};
