import type { CrestCosmeticId } from "@border-empires/shared";

import type { CrestPart } from "./client-house-crest-gilded-art.js";
import { reliefStrip, type ReliefLayers } from "./client-house-crest-relic-shade.js";

// Gilded crests cast as gold relics: each part of a paid crest is rasterised,
// given relief and lit (client-house-crest-relic-shade.ts), once per crest per
// session, in two lightings. The HUD shows them as backgrounds of the
// `.crest-relic` spans its gilded markup carries, cross-fading one lighting
// into the other so the light plays over the metal.
//
// Until a crest's relic is ready (or for good, where a canvas cannot be had)
// its flat gold SVG shows instead. A relic becoming ready injects one style
// rule, so emblems already on screen change over without being redrawn.
//
// Bounded: one entry per paid crest (8), each a few hundred KB of image.

/** Pixels per side of each relic frame: sharp on a large shop emblem at 2x. */
export const RELIC_SIZE = 256;
/** The relic is drawn on a 26-unit square, one unit past the crest's own on each side, so its bronze rim fits. */
export const RELIC_VIEW_BOX = "-1 -1 26 26";
const FRAMES = 2;

const status = new Map<CrestCosmeticId, "pending" | "ready" | "failed">();

const rasterise = async (markup: string): Promise<Float32Array | undefined> => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${RELIC_VIEW_BOX}" width="${RELIC_SIZE}" height="${RELIC_SIZE}" fill="#fff" color="#fff">${markup.split("currentColor").join("#fff")}</svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = RELIC_SIZE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return undefined;
  context.drawImage(image, 0, 0, RELIC_SIZE, RELIC_SIZE);
  const rgba = context.getImageData(0, 0, RELIC_SIZE, RELIC_SIZE).data;
  const alpha = new Float32Array(RELIC_SIZE * RELIC_SIZE);
  for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3]! / 255;
  return alpha;
};

const partLayers = async (part: CrestPart): Promise<ReliefLayers | undefined> => {
  const gold = await rasterise(part.gold);
  if (!gold) return undefined;
  const engrave = part.engrave
    ? await rasterise(`<path d="${part.engrave}" fill="none" stroke="#fff" stroke-width="0.5" stroke-linecap="round"/>`)
    : undefined;
  const gems: { mask: Float32Array; color: readonly [number, number, number] }[] = [];
  for (const gem of part.gems ?? []) {
    const mask = await rasterise(`<path d="${gem.d}"${gem.evenOdd ? ' fill-rule="evenodd"' : ""}/>`);
    if (mask) gems.push({ mask, color: gem.color });
  }
  return { size: RELIC_SIZE, gold, ...(engrave ? { engrave } : {}), gems };
};

const stripUrl = async (layers: ReliefLayers): Promise<string | undefined> => {
  const canvas = document.createElement("canvas");
  canvas.width = RELIC_SIZE * FRAMES;
  canvas.height = RELIC_SIZE;
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  context.putImageData(new ImageData(reliefStrip(layers, FRAMES), RELIC_SIZE * FRAMES, RELIC_SIZE), 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  return blob ? URL.createObjectURL(blob) : undefined;
};

/** The CSS that shows a crest's relic in place of its flat gold, once its frames are ready. */
export const relicStyleRule = (id: CrestCosmeticId, urls: readonly string[]): string =>
  `.is-gilded[data-crest="${id}"]>.crest-gilt{visibility:hidden}` +
  urls.map((url, index) => `.crest-relic[data-relic="${id}-${index}"],.crest-relic[data-relic="${id}-${index}"]::after{background-image:url("${url}")}`).join("");

const styleSheet = (): HTMLStyleElement => {
  const existing = document.getElementById("crest-relic-style");
  if (existing instanceof HTMLStyleElement) return existing;
  const style = document.createElement("style");
  style.id = "crest-relic-style";
  document.head.append(style);
  return style;
};

const cast = async (id: CrestCosmeticId, parts: readonly CrestPart[]): Promise<boolean> => {
  const urls: string[] = [];
  for (const part of parts) {
    const layers = await partLayers(part);
    const url = layers ? await stripUrl(layers) : undefined;
    if (!url) return false;
    urls.push(url);
  }
  styleSheet().append(relicStyleRule(id, urls));
  return true;
};

const canCast = (): boolean =>
  typeof document !== "undefined" && typeof Image !== "undefined" && typeof ImageData !== "undefined" &&
  typeof URL !== "undefined" && typeof URL.createObjectURL === "function" && typeof HTMLCanvasElement !== "undefined" &&
  typeof HTMLCanvasElement.prototype.toBlob === "function";

/** Starts casting a crest's relic, once; emblems switch to it by themselves when it is ready. */
export const requestRelic = (id: CrestCosmeticId, parts: readonly CrestPart[]): void => {
  if (status.has(id)) return;
  if (!canCast()) {
    status.set(id, "failed");
    return;
  }
  status.set(id, "pending");
  void cast(id, parts).then(
    (done) => status.set(id, done ? "ready" : "failed"),
    () => status.set(id, "failed")
  );
};
