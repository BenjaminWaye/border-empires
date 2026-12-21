import type { CrestCosmeticId } from "@border-empires/shared";

import { GILDED, hasGildedArt, type CrestPart } from "./client-house-crest-gilded-art.js";
import { requestRelic } from "./client-house-crest-relic.js";
import "./client-house-crest-gilded.css";

// Gilded crests: the eight relic House crests (USD 0.99 each, docs/cosmetics.md
// "Paid crests"). Each is cast as a gold relic: domed, chased with engraving,
// set with gems, the light playing over it (client-house-crest-relic.ts), and
// it has a motion of its own: the orrery's moons orbit, the storm cog turns
// and its crystal bolt flashes, the dire wolf's sapphire eyes burn.
//
// What a rival must still read is untouched: the crest sits in the same place
// as a free crest's, inside the emblem, on the House colour, never bigger.
//
// Markup, bottom to top: `.crest-gilt`, the crest in flat gold (shown until
// the relic is cast, or for good where it cannot be); one `.crest-relic` per
// part, each in its motion; `.crest-fx`, the glow and a sweep of light.

/** What a gilded crest does, in a sentence for the shop; undefined for a free crest. */
export const gildedCrestMotion = (id: CrestCosmeticId): string | undefined => GILDED[id]?.motion;

/** Whether a crest is drawn gilded: the eight relic crests. The waystation crests are paid but plain. */
export const isGildedCrest = hasGildedArt;

/** The plain one-colour silhouette of a gilded crest, for the map's crest atlas and pennant. */
export const gildedCrestSilhouette = (id: CrestCosmeticId): string => (GILDED[id]?.parts ?? []).map((part) => part.gold).join("");

// Each SVG gets its own gradient ids: an emblem can be on screen many times.
let sequence = 0;

/**
 * Where every crest animation stands now, from the wall clock: the HUD redraws
 * its emblems often, and a fresh SVG starting each motion from zero would
 * stutter. All animations run `var(--crest-t)` into their cycle instead.
 */
const phase = (): number => Date.now() % 3_600_000;

const motionClass = (part: CrestPart): string => (part.spin ? ` crest-anim ${part.spin.cls}` : "");

/** Where a part turns, as a percentage of the relic's 26-unit square (one unit of rim each side). */
const relicOrigin = (part: CrestPart): string => {
  const origin = part.spin?.origin;
  return origin ? ` style="transform-origin:${(((origin[0] + 1) / 26) * 100).toFixed(2)}% ${(((origin[1] + 1) / 26) * 100).toFixed(2)}%"` : "";
};

const flatPart = (part: CrestPart, gold: (markup: string) => string): string => {
  const gems = (part.gems ?? []).map((gem) => `<path d="${gem.d}" fill="rgb(${gem.color.join(",")})"${gem.evenOdd ? ' fill-rule="evenodd"' : ""}/>`).join("");
  const engrave = part.engrave ? `<path d="${part.engrave}" fill="none" stroke="#5c3a08" stroke-opacity="0.7" stroke-width="0.45" stroke-linecap="round"/>` : "";
  const body = `${gold(part.gold)}${engrave}${gems}`;
  return part.spin ? `<g class="crest-anim ${part.spin.cls}">${body}</g>` : body;
};

/** A gilded crest, sized like any crest (.house-crest-glyph). */
export const gildedCrestSvg = (id: CrestCosmeticId): string | undefined => {
  const art = GILDED[id];
  if (!art) return undefined;
  requestRelic(id, art.parts);
  sequence = (sequence + 1) % 1_000_000;
  const g = `crest-gild-${sequence}`;
  const gold = (markup: string): string => markup.split("currentColor").join(`url(#${g}-a)`);
  const silhouette = art.parts.map((part) => part.gold).join("");
  const gilt = `<svg class="crest-gilt" viewBox="0 0 24 24" fill="url(#${g}-a)" focusable="false">` +
    `<defs><linearGradient id="${g}-a" x1="0" y1="1" x2="0" y2="23" gradientUnits="userSpaceOnUse">` +
    `<stop offset="0" stop-color="#fff5c8"/><stop offset="0.36" stop-color="#f5c754"/><stop offset="0.64" stop-color="#b27718"/><stop offset="1" stop-color="#f7d67c"/></linearGradient></defs>` +
    `${art.parts.map((part) => flatPart(part, gold)).join("")}</svg>`;
  const relics = art.parts.map((part, index) =>
    `<span class="crest-relic-motion${motionClass(part)}"${relicOrigin(part)}><span class="crest-relic" data-relic="${id}-${index}"></span></span>`
  ).join("");
  const fx = `<svg class="crest-fx" viewBox="0 0 24 24" focusable="false"><defs>` +
    `<linearGradient id="${g}-s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
    `<mask id="${g}-m" maskUnits="userSpaceOnUse" x="-30" y="-30" width="84" height="84"><g fill="#fff" color="#fff">${silhouette}</g></mask></defs>` +
    `${art.glow}<g mask="url(#${g}-m)"><g transform="skewX(-20)"><rect class="crest-anim crest-sweep" x="-8" y="-6" width="7" height="36" fill="url(#${g}-s)"/></g></g></svg>`;
  return `<span class="house-crest-glyph is-gilded" data-crest="${id}" aria-hidden="true" style="--crest-t:-${phase()}ms">${gilt}${relics}${fx}</span>`;
};
