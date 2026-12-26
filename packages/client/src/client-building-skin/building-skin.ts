// Building skins: the `buildings` slot of a set skin (docs/cosmetics.md,
// "Set skins"). The map's town and fort overlays draw a tile's building in its
// owner's skin; "default" is the look of every House that shows none.
//
// A skin changes materials, vertex colours and a little extra detail only:
// silhouettes, footprints and heights stay those of the default look, so a
// fort still reads as a fort at a glance, and nothing a rival reads (owner,
// tier, construction, breach) is hidden. Money never buys power.
import type { BuildingsCosmeticId, PlayerCosmeticSelection } from "@border-empires/shared";

export type BuildingSkin = "default" | "void-legion";

const SKIN_BY_COSMETIC: Readonly<Record<BuildingsCosmeticId, Exclude<BuildingSkin, "default">>> = {
  "buildings-void-legion": "void-legion"
};

/** The skin `ownerId`'s buildings are drawn in; unowned tiles and default looks are "default". */
export const buildingSkinFor = (looks: ReadonlyMap<string, PlayerCosmeticSelection> | undefined, ownerId: string | null | undefined): BuildingSkin => {
  const cosmetic = ownerId ? looks?.get(ownerId)?.buildings : undefined;
  return cosmetic ? SKIN_BY_COSMETIC[cosmetic] : "default";
};

type Rgb = readonly [number, number, number];

/** Aether cyan #5fd8ff in linear RGB: the Void Legion's light. */
export const VOID_LEGION_CYAN: Rgb = [0.114, 0.686, 1.0];
/** The light's hot core: #b8f2ff, nearly white, so a seam reads as lit rather than painted. */
export const VOID_LEGION_CORE: Rgb = [0.48, 0.89, 1.0];

const tint = (g: number, t: Rgb): [number, number, number] => [g * t[0], g * t[1], g * t[2]];

/** Recolours one baked town vertex (linear RGB), by the part it belongs to. */
export type TownPartRecolor = (color: Rgb, luminance: number, saturation: number) => [number, number, number];

/** The Void Legion's recolour of each baked town part: matte black armour and gunmetal, cyan light. */
export const VOID_LEGION_TOWN_RECOLOR: Readonly<Record<"body" | "metal" | "glass" | "glow" | "steam", TownPartRecolor>> = {
  // Keeps the bake's occlusion and weathering as a faint value range; a saturated accent (a garden, a roof) stays faintly cool.
  body: (_c, lum, sat) => (sat > 0.25 ? tint(lum * 0.35, [0.7, 1.0, 1.05]) : tint(0.012 + lum * 0.14, [1, 1.04, 1.15])),
  metal: (_c, lum) => tint(0.012 + lum * 0.1, [1, 1.05, 1.16]),
  glass: (_c, lum) => tint(0.25 + lum, [0.012, 0.04, 0.06]),
  glow: (c) => tint(Math.min(2, Math.max(c[0], c[1], c[2]) * 1.15), VOID_LEGION_CYAN),
  steam: (_c, lum) => tint(lum, [0.28, 0.42, 0.5])
};

/** Roughness and metalness of the Void Legion's town parts. */
export const VOID_LEGION_TOWN_FINISH = {
  body: { roughness: 0.62, metalness: 0.35 },
  metal: { roughness: 0.55, metalness: 0.92 },
  glass: { roughness: 0.05, metalness: 0.95 }
} as const;

/** The Void Legion's marble: near-black stone with cyan veins that glow faintly. */
export const VOID_LEGION_MARBLE = {
  slate: [0.022, 0.024, 0.03],
  slateVein: [0.04, 0.26, 0.42],
  black: [0.008, 0.009, 0.012],
  blackVein: [0.04, 0.26, 0.42],
  veinGlow: 0.3
} as const;
