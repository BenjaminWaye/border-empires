import { ARTILLERY_PIVOT_Y } from "./client-siege-models/open-artillery-models.js";
import { DISTRICT_BASE_LIFT } from "./client-town-district/district-catalog.js";
// Native siege machinery fits the shared marble-and-brass installation kit.
import type { SiegeTowerVariant } from "./client-map-3d-siege-tower-palette.js";

export type TowerShape = {
  readonly baseR: number;
  readonly legW: number;
  readonly spread: number;
  readonly braceW: number;
  readonly platformW: number;
  readonly legH: number;
  readonly emitterY: number;
  readonly mediumR: number;
  readonly haloR: number;
  readonly beamR: number;
  readonly pylonR: number;
  readonly pylonTopY: number;
  readonly skyH: number;
  readonly skyThick: number;
  readonly rings: ReadonlyArray<{
    readonly radius: number;
    readonly tilt: number;
    readonly spinSpeed: number;
    readonly phaseOffset: number;
  }>;
};

export type PieceSpec = {
  readonly key: string;
  readonly mult: number;
  readonly geo: string;
  readonly glow: boolean;
};

export const SHAPES: Record<SiegeTowerVariant, TowerShape> = {
  SIEGE_TOWER: {
    baseR: 0.25,
    legW: 0.045,
    spread: 0.135,
    braceW: 0.32,
    platformW: 0.30,
    legH: 0.48,
    emitterY: ARTILLERY_PIVOT_Y.tower + DISTRICT_BASE_LIFT,
    mediumR: 0.09,
    haloR: 0.12,
    beamR: 0.012,
    pylonR: 0,
    pylonTopY: 0,
    skyH: 0,
    skyThick: 0,
    rings: []
  },
  DREAD_TOWER: {
    baseR: 0.27,
    legW: 0.055,
    spread: 0.14,
    braceW: 0.34,
    platformW: 0.33,
    legH: 0.49,
    emitterY: 1.0,
    mediumR: 0.11,
    haloR: 0.14,
    beamR: 0.016,
    pylonR: 0.085,
    pylonTopY: 0.92,
    skyH: 0.50,
    skyThick: 0.012,
    rings: [
      { radius: 0.16, tilt: 0.3, spinSpeed: 0.6, phaseOffset: 0 },
      { radius: 0.20, tilt: 0.55, spinSpeed: -0.45, phaseOffset: Math.PI / 3 },
      { radius: 0.24, tilt: 0.85, spinSpeed: 0.35, phaseOffset: (2 * Math.PI) / 3 },
      { radius: 0.28, tilt: 1.15, spinSpeed: -0.25, phaseOffset: Math.PI }
    ]
  }
};

export const PIECE_SPECS_BY_VARIANT: Record<SiegeTowerVariant, readonly PieceSpec[]> = {
  SIEGE_TOWER: [
    { key: "beam", mult: 1, geo: "beam", glow: true },
    { key: "beamCore", mult: 1, geo: "beamCore", glow: true }
  ],
  DREAD_TOWER: [
    { key: "base", mult: 1, geo: "base", glow: false },
    { key: "leg", mult: 4, geo: "box", glow: false },
    { key: "brace", mult: 8, geo: "box", glow: false },
    { key: "platform", mult: 1, geo: "platform", glow: false },
    { key: "pylon", mult: 1, geo: "column", glow: false },
    { key: "core", mult: 1, geo: "lens", glow: false },
    { key: "coreHalo", mult: 1, geo: "halo", glow: true },
    { key: "ringA", mult: 1, geo: "ring", glow: false },
    { key: "ringB", mult: 1, geo: "ring", glow: false },
    { key: "ringC", mult: 1, geo: "ring", glow: false },
    { key: "ringD", mult: 1, geo: "ring", glow: false },
    { key: "sky", mult: 1, geo: "sky", glow: true },
    { key: "beam", mult: 1, geo: "beam", glow: true },
    { key: "beamCore", mult: 1, geo: "beamCore", glow: true }
  ]
};