import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace, type Object3D } from "three";
import { BADGE_CANVAS_HEIGHT, badgePopScale, drawBadgeCanvas } from "../client-map-fx-badge/client-map-fx-badge.js";

/** World units per badge-canvas pixel: the sprite is 1.15 tiles tall, the pill inside it about 0.8. */
const BADGE_WORLD_PER_PX = 1.15 / BADGE_CANVAS_HEIGHT;

const FLOAT_DURATION_MS = 5000;
const FLOAT_RISE_HEIGHT = 3.0;
const FADE_START_PROGRESS = 0.55;
const FADE_END_PROGRESS = 0.9;
const POP_IN_END_PROGRESS = 0.08;
const POP_IN_OPACITY_END_PROGRESS = 0.05;

type FloatingEntry = {
  sprite: Sprite;
  material: SpriteMaterial;
  texture: CanvasTexture;
  startMs: number;
  worldX: number;
  worldZ: number;
  baseY: number;
  /** Rest size in world units, from the badge canvas so wide labels keep their proportions. */
  restX: number;
  restY: number;
};

export type FloatingTextLayer = {
  readonly spawn: (worldX: number, worldZ: number, surfaceY: number, text: string, color?: string) => void;
  readonly update: (nowMs: number) => void;
  readonly clear: () => void;
  readonly dispose: () => void;
};

export const createFloatingTextLayer = (scene: Object3D): FloatingTextLayer => {
  const entries: FloatingEntry[] = [];

  const spawn = (worldX: number, worldZ: number, surfaceY: number, text: string, color = "#ff2d2d"): void => {
    const canvas = drawBadgeCanvas(text, color);
    const texture = new CanvasTexture(canvas);
    // Canvas pixels are sRGB: untagged, the renderer's sRGB output lifts the dark pill to a washed-out grey.
    texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
    const restX = canvas.width * BADGE_WORLD_PER_PX;
    const restY = canvas.height * BADGE_WORLD_PER_PX;
    const material = new SpriteMaterial({ toneMapped: false, map: texture, transparent: true, depthWrite: false, depthTest: false, opacity: 0 });
    const sprite = new Sprite(material);
    sprite.scale.set(restX * badgePopScale(0), restY * badgePopScale(0), 1);
    sprite.position.set(worldX, surfaceY + 2.2, worldZ);
    sprite.renderOrder = 9999;
    scene.add(sprite);
    entries.push({ sprite, material, texture, startMs: performance.now(), worldX, worldZ, baseY: surfaceY + 2.2, restX, restY });
  };

  const disposeEntry = (entry: FloatingEntry): void => {
    scene.remove(entry.sprite);
    entry.material.dispose();
    entry.texture.dispose();
  };

  const update = (nowMs: number): void => {
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i]!;
      const t = (nowMs - entry.startMs) / FLOAT_DURATION_MS;
      if (t >= FADE_END_PROGRESS) {
        disposeEntry(entry);
        entries.splice(i, 1);
        continue;
      }
      // Ease-out rise: fast at first, slows as it floats away.
      const rise = 1 - Math.pow(1 - t, 2);
      entry.sprite.position.y = entry.baseY + rise * FLOAT_RISE_HEIGHT;
      // Pop-in: springs from a smaller badge past rest size and settles over the first ~400ms.
      const popScale = badgePopScale(t / POP_IN_END_PROGRESS);
      entry.sprite.scale.set(entry.restX * popScale, entry.restY * popScale, 1);
      // Hold full opacity long enough to read the loss, then remove at fade completion.
      entry.material.opacity =
        t < POP_IN_OPACITY_END_PROGRESS
          ? t / POP_IN_OPACITY_END_PROGRESS
          : t < FADE_START_PROGRESS
            ? 1
            : Math.max(0, 1 - (t - FADE_START_PROGRESS) / (FADE_END_PROGRESS - FADE_START_PROGRESS));
    }
  };

  const clear = (): void => {
    for (const entry of entries) disposeEntry(entry);
    entries.length = 0;
  };

  const dispose = (): void => {
    clear();
  };

  return { spawn, update, clear, dispose };
};
