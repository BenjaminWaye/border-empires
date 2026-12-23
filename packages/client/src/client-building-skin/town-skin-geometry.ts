// A town tier's baked geometry recoloured for a building skin. Each part
// shares every vertex buffer of the default bake (town-tier-geometry.ts)
// except its colours, so a skin costs one colour buffer per part, built the
// first time a House showing that skin has a town of that tier on screen.
//
// Cached for the page's life like the default bake, keyed by skin and tier:
// the domain is fixed (one skin x five tiers), so the cache cannot grow with
// play. Shared by every town overlay, so overlays must not dispose these.
import { BufferAttribute, BufferGeometry } from "three";
import { getTownTierGeometry, type TownTier, type TownTierGeometry } from "../client-map-3d-town-overlay/town-tier-geometry.js";
import { VOID_LEGION_TOWN_RECOLOR, type BuildingSkin, type TownPartRecolor } from "./building-skin.js";

export type SkinnedBuildingSkin = Exclude<BuildingSkin, "default">;

const RECOLORS: Readonly<Record<SkinnedBuildingSkin, typeof VOID_LEGION_TOWN_RECOLOR>> = { "void-legion": VOID_LEGION_TOWN_RECOLOR };

/** `source` with its `color` attribute run through `recolor`; every other attribute and the index are shared. */
export const recolorGeometry = (source: BufferGeometry, recolor: TownPartRecolor): BufferGeometry => {
  const copy = new BufferGeometry();
  copy.setIndex(source.index);
  for (const [name, attribute] of Object.entries(source.attributes)) copy.setAttribute(name, attribute);
  copy.boundingBox = source.boundingBox;
  copy.boundingSphere = source.boundingSphere;
  const colors = source.getAttribute("color");
  if (!colors) return copy;
  const size = colors.itemSize;
  const out = new Float32Array(colors.count * size);
  for (let i = 0; i < colors.count; i += 1) {
    const c: [number, number, number] = [colors.getX(i), colors.getY(i), colors.getZ(i)];
    const max = Math.max(c[0], c[1], c[2]);
    const min = Math.min(c[0], c[1], c[2]);
    const [r, g, b] = recolor(c, c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, max > 1e-4 ? (max - min) / max : 0);
    out[i * size] = r;
    out[i * size + 1] = g;
    out[i * size + 2] = b;
    if (size === 4) out[i * size + 3] = colors.getW(i);
  }
  copy.setAttribute("color", new BufferAttribute(out, size));
  return copy;
};

/** Frees only a recoloured copy's own colours: the shared attributes and index are detached first, so the renderer keeps them. */
export const releaseRecoloredGeometry = (copy: BufferGeometry): void => {
  for (const name of Object.keys(copy.attributes)) if (name !== "color") copy.deleteAttribute(name);
  copy.setIndex(null);
  copy.dispose();
};

const cache = new Map<string, TownTierGeometry>();

/** The tier's geometry in `skin`. The plinth keeps its colours: its stone comes from the skin's marble palette. */
export const getSkinnedTownTierGeometry = (tier: TownTier, skin: SkinnedBuildingSkin): TownTierGeometry => {
  const key = `${skin}:${tier}`;
  let geometry = cache.get(key);
  if (!geometry) {
    const base = getTownTierGeometry(tier);
    const recolor = RECOLORS[skin];
    const part = (source: BufferGeometry | undefined, fn: TownPartRecolor): BufferGeometry | undefined => (source ? recolorGeometry(source, fn) : undefined);
    geometry = {
      body: recolorGeometry(base.body, recolor.body),
      metal: part(base.metal, recolor.metal),
      glass: part(base.glass, recolor.glass),
      glow: part(base.glow, recolor.glow),
      halo: part(base.halo, recolor.glow),
      steam: part(base.steam, recolor.steam),
      plinth: base.plinth
    };
    cache.set(key, geometry);
  }
  return geometry;
};
