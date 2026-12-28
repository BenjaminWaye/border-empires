// Every product in the Court has a picture (playtest 2026-12-23: "there are
// images missing"). A crest is its insignia, drawn as SVG in the buyer's House
// colour. Every other look has a still pre-rendered from the map's own models
// (packages/client/public/shop/, drawn by the storybook story
// Assets/ShopStills), shown on its card and under its live 3D picture, so a
// picture never stays an empty frame where WebGL is missing, slow, or out of
// contexts. A live picture runs only on a product's own page, one or two at a
// time, never on the shelves.
import { cosmeticDefinition, isCrestCosmeticId, type CosmeticProduct } from "@border-empires/shared";

import { esc } from "../client-house-crest/client-crest-escape.js";
import { insigniaSvg } from "../client-house-crest/client-house-crest-insignia.js";
import type { ShopLivePreview } from "./client-cosmetic-shop-html.js";
import { PITCHES } from "./client-cosmetic-shop-pitches.js";

/** The still of each look a product grants, by cosmetic id (crests are drawn, not stills). */
export const COSMETIC_STILLS: Readonly<Record<string, string>> = {
  "flag-high-noble": "/shop/look-flag-high-noble.webp",
  "ancillaries-lancet-guard": "/shop/look-ancillaries-lancet-guard.webp",
  "flag-aether-circuit": "/shop/look-flag-aether-circuit.webp",
  "flag-warp-chevron": "/shop/look-flag-warp-chevron.webp",
  "flag-void-legion": "/shop/look-flag-void-legion.webp",
  "ancillaries-void-plate": "/shop/look-ancillaries-void-plate.webp",
  "buildings-void-legion": "/shop/look-buildings-void-legion.webp"
};

/** The live picture a single look's page draws over its still. */
const LOOK_LIVE: Readonly<Record<string, ShopLivePreview>> = {
  "flag-aether-circuit": "look-flag-aether-circuit",
  "flag-warp-chevron": "look-flag-warp-chevron",
  "ancillaries-void-plate": "look-ancillaries-void-plate"
};

export type ProductPicture =
  | { kind: "crest"; crest: Parameters<typeof insigniaSvg>[1] }
  | { kind: "still"; src: string; alt: string; live?: ShopLivePreview };

/** A product's main picture, or undefined for a product the shop has no picture for (a catalogue mistake: tested). */
export const productPicture = (product: CosmeticProduct): ProductPicture | undefined => {
  const pitch = PITCHES[product.id];
  if (pitch) return { kind: "still", ...pitch.hero };
  const first = product.grants[0];
  if (product.grants.length !== 1 || first === undefined) return undefined;
  if (isCrestCosmeticId(first)) return { kind: "crest", crest: first };
  const src = COSMETIC_STILLS[first];
  if (!src) return undefined;
  const live = LOOK_LIVE[first];
  return { kind: "still", src, alt: cosmeticDefinition(first)?.label ?? product.name, ...(live ? { live } : {}) };
};

/** The picture's inside: the insignia, or the still image. */
const pictureFace = (picture: ProductPicture, color: string, eager: boolean): string =>
  picture.kind === "crest"
    ? `<span class="shop-art-crest">${insigniaSvg(color, picture.crest)}</span>`
    : `<img class="shop-art-still" src="${esc(picture.src)}" alt="${esc(picture.alt)}" ${eager ? "" : `loading="lazy" `}decoding="async" />`;

/**
 * A product's picture in a frame. `live`: on a product page, the frame names
 * its live picture (data-shop-live), which the panel draws over the still.
 */
export const productArtHtml = (product: CosmeticProduct, color: string, options: { live?: boolean; size?: "card" | "hero" } = {}): string => {
  const picture = productPicture(product);
  if (!picture) return "";
  const live = options.live && picture.kind === "still" && picture.live ? ` data-shop-live="${picture.live}"` : "";
  return `<figure class="shop-art is-${options.size ?? "card"} is-${picture.kind}"${live}>${pictureFace(picture, color, options.size === "hero")}</figure>`;
};

/** A still in a frame, for a story feature or a set's piece. */
export const stillArtHtml = (src: string, alt: string, live?: ShopLivePreview): string =>
  `<figure class="shop-art is-feature is-still"${live ? ` data-shop-live="${live}"` : ""}><img class="shop-art-still" src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async" /></figure>`;

/** A small picture of one piece a product grants (the set's pieces, the Count's looks). */
export const pieceThumbHtml = (cosmeticId: string, color: string): string => {
  if (isCrestCosmeticId(cosmeticId)) return `<span class="shop-thumb is-crest">${insigniaSvg(color, cosmeticId)}</span>`;
  const src = COSMETIC_STILLS[cosmeticId];
  return src ? `<span class="shop-thumb"><img src="${esc(src)}" alt="" loading="lazy" decoding="async" /></span>` : "";
};

/** A look's picture filling a round frame: the Waystation reward card. */
export const cosmeticPictureHtml = (cosmeticId: string, color: string): string => {
  if (isCrestCosmeticId(cosmeticId)) return `<span class="wsr-crest">${insigniaSvg(color, cosmeticId)}</span>`;
  const src = COSMETIC_STILLS[cosmeticId];
  return src ? `<span class="wsr-still"><img src="${esc(src)}" alt="" decoding="async" /></span>` : "";
};

/** Every still the shop can show, for the test that each exists in public/. */
export const allShopStills = (): string[] => [
  ...new Set([...Object.values(COSMETIC_STILLS), ...Object.values(PITCHES).flatMap((pitch) => [pitch.hero.src, ...pitch.features.flatMap((f) => (f.picture ? [f.picture.src] : []))])])
];
