import { TOWN_COLORS } from "./client-map-3d-town-overlay/town-mesh-builder.js";
// Siege tiers share the town brass palette; their native beam colours remain
// distinct so the lens and reactor weapons are recognisable in combat.
export type SiegeTowerVariant = "SIEGE_TOWER" | "DREAD_TOWER";

export type SiegeTowerPalette = {
  readonly iron: string;
  readonly ironDark: string;
  readonly brass: string;
  readonly brassBright: string;
  readonly brassDark: string;
  readonly lensEmissive: string;
  readonly lensCore: string;
  readonly halo: string;
  readonly beamViolet: string;
  readonly beamCyan: string;
};

export const SIEGE_TOWER_PALETTES: Record<SiegeTowerVariant, SiegeTowerPalette> = {
  SIEGE_TOWER: {
    iron: "#23252c",
    ironDark: "#191b20",
    brass: TOWN_COLORS.brassDark,
    brassBright: TOWN_COLORS.brass,
    brassDark: "#6f5a38",
    lensEmissive: "#8f6bff",
    lensCore: "#9feaff",
    halo: "#5798ff",
    beamViolet: "#a85cff",
    beamCyan: "#2fd6ff"
  },
  DREAD_TOWER: {
    iron: "#191a1f",
    ironDark: "#101116",
    brass: TOWN_COLORS.brassDark,
    brassBright: TOWN_COLORS.brass,
    brassDark: "#4e4230",
    lensEmissive: "#c03aff",
    lensCore: "#ff85f0",
    halo: "#d93cff",
    beamViolet: "#ff41d9",
    beamCyan: "#ff9cf0"
  }
} as const;