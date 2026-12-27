import { CanvasTexture, Group, type PerspectiveCamera, type Raycaster, Vector3, LinearFilter, Sprite, SpriteMaterial, SRGBColorSpace, type Scene } from "three";
import type { Grid } from "../rules/hex.js";
import { centreOf, clamp01, mapWidth, wrapDelta } from "./layout.js";
import { tidy, type Box } from "./tidyLabels.js";

export type Icon = "plants" | "heat" | "coins" | "project" | "drop";
export const ICON_PATHS: Readonly<Record<Icon, { readonly path: string; readonly color: string }>> = {
  plants: { path: "M4 20C4 10 10 4 20 4c0 10-6 16-14 14M4 20c2-5 6-9 10-11", color: "#a8e05f" },
  heat: { path: "M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 2-5 1-9z", color: "#ff9a4d" },
  coins: { path: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8z", color: "#ffd65c" },
  project: { path: "M6 3h12v18H6zM9 8h6M9 12h6M9 16h3", color: "#d9c8ff" },
  drop: { path: "M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z", color: "#7fdcff" }
};

const drawn = (width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): CanvasTexture => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  return texture;
};

const iconTexture = (icon: Icon): CanvasTexture => drawn(96, 96, (ctx) => {
  const { path, color } = ICON_PATHS[icon];
  ctx.fillStyle = "rgba(28,14,10,0.78)";
  ctx.beginPath(); ctx.arc(48, 48, 40, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = color; ctx.stroke();
  ctx.translate(20, 20); ctx.scale(2.33, 2.33);
  ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.lineCap = "round";
  const shape = new Path2D(path);
  if (icon !== "project" && icon !== "plants") { ctx.fillStyle = color; ctx.fill(shape, "evenodd"); }
  ctx.stroke(shape);
});

const labelTexture = (text: string, color: string): { texture: CanvasTexture; ratio: number } => {
  const width = Math.max(120, text.length * 24 + 44);
  return { ratio: width / 60, texture: drawn(width, 60, (ctx) => {
    ctx.fillStyle = "rgba(24,12,9,0.74)";
    ctx.beginPath(); ctx.roundRect(2, 2, width - 4, 56, 14); ctx.fill();
    ctx.fillStyle = color;
    ctx.font = "600 32px 'Avenir Next', 'Segoe UI', sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, width / 2, 32);
  }) };
};

export type Marker = { readonly hex: number; readonly icon: Icon; readonly lift?: number } | { readonly hex: number; readonly label: string; readonly color: string; readonly lift: number };
export type MarkersView = {
  readonly show: (on: boolean) => void;
  readonly set: (markers: readonly Marker[], heightOf: (hex: number) => number) => void;
  /** Words that rise from a hex and fade, such as "+4 coins". */
  readonly float: (hex: number, text: string, color: string, nowMs: number, y: number) => void;
  /** The hex whose icon or label a tap landed on, nearest first. They float above their hex, so the ground behind is not what was meant. */
  readonly hexAt: (ray: Raycaster) => number | undefined;
  readonly update: (nowMs: number, zoom: number) => void;
  /** Hides labels that would cover others from here, and slides those at the edge into view. */
  readonly arrange: (camera: PerspectiveCamera) => void;
};

const FLOAT_MS = 1900;

export const createMarkers = (scene: Scene, grid: Grid): MarkersView => {
  const fixed = new Group();
  const rising = new Group();
  scene.add(fixed, rising);
  const icons = new Map<Icon, SpriteMaterial>();
  const labels = new Map<string, { material: SpriteMaterial; ratio: number }>();
  const floats: { sprite: Sprite; born: number; y: number }[] = [];
  const materialOf = (icon: Icon): SpriteMaterial => {
    let material = icons.get(icon);
    if (!material) icons.set(icon, (material = new SpriteMaterial({ map: iconTexture(icon), depthWrite: false, toneMapped: false, fog: false })));
    return material;
  };
  const labelOf = (text: string, color: string): { material: SpriteMaterial; ratio: number } => {
    const key = `${color}${text}`;
    let entry = labels.get(key);
    if (!entry) { const { texture, ratio } = labelTexture(text, color); labels.set(key, (entry = { ratio, material: new SpriteMaterial({ map: texture, depthWrite: false, depthTest: false, toneMapped: false, fog: false }) })); }
    return entry;
  };
  return {
    show: (on) => { fixed.visible = on; rising.visible = on; },
    set: (markers, heightOf) => {
      fixed.clear();
      for (const marker of markers) {
        const at = centreOf(grid, marker.hex);
        const y = heightOf(marker.hex);
        if ("icon" in marker) {
          const sprite = new Sprite(materialOf(marker.icon));
          sprite.position.set(at.x, y + (marker.lift ?? 0.42), at.z);
          sprite.userData["size"] = 0.72;
          sprite.userData["hex"] = marker.hex;
          fixed.add(sprite);
        } else {
          const { material, ratio } = labelOf(marker.label, marker.color);
          const sprite = new Sprite(material);
          sprite.position.set(at.x, y + marker.lift, at.z);
          sprite.renderOrder = 5;
          sprite.userData["size"] = 0.62;
          sprite.userData["hex"] = marker.hex;
          sprite.userData["ratio"] = ratio;
          fixed.add(sprite);
        }
      }
    },
    hexAt: (ray) => {
      // The planet is drawn again to the east and west, so a mark on a copy is found by looking from as far to the side.
      fixed.updateMatrixWorld(true);
      const from = ray.ray.origin.x;
      const hits = [0, -mapWidth(grid), mapWidth(grid)].flatMap((shift) => { ray.ray.origin.x = from + shift; return ray.intersectObjects(fixed.children.filter(({ visible }) => visible), false); });
      ray.ray.origin.x = from;
      return hits.sort((a, b) => a.distance - b.distance)[0]?.object.userData["hex"] as number | undefined;
    },
    float: (hex, text, color, nowMs, y) => {
      const at = centreOf(grid, hex);
      const { texture, ratio } = labelTexture(text, color);
      const sprite = new Sprite(new SpriteMaterial({ map: texture, depthWrite: false, depthTest: false, transparent: true, toneMapped: false, fog: false }));
      sprite.position.set(at.x, y, at.z);
      sprite.renderOrder = 6;
      sprite.userData["ratio"] = ratio;
      rising.add(sprite);
      floats.push({ sprite, born: nowMs, y });
    },
    arrange: (camera) => {
      const words = fixed.children.filter((sprite): sprite is Sprite => sprite.userData["ratio"] !== undefined);
      camera.updateMatrixWorld();
      const [across, up] = [camera.projectionMatrix.elements[0] ?? 1, camera.projectionMatrix.elements[5] ?? 1];
      const seen = new Vector3();
      const boxOf = (sprite: Sprite): Box => {
        seen.copy(sprite.position);
        seen.x = camera.position.x + wrapDelta(seen.x - camera.position.x, mapWidth(grid));
        seen.applyMatrix4(camera.matrixWorldInverse);
        const depth = Math.max(0.1, -seen.z);
        return { x: (seen.x * across) / depth, y: (seen.y * up) / depth, width: (sprite.scale.x * across) / depth, height: (sprite.scale.y * up) / depth };
      };
      const boxes = words.map(boxOf);
      // Rising words are only for a moment, so they may cross others, but they are never cut off.
      for (const { sprite } of floats) { const box = boxOf(sprite); const [laid] = tidy([box]); sprite.center.set(0.5 - (laid?.shift ?? 0) / box.width, 0.5); }
      tidy(boxes).forEach(({ shown, shift }, i) => {
        const [sprite, box] = [words[i], boxes[i]];
        if (!sprite || !box) return;
        sprite.visible = shown;
        sprite.center.set(0.5 - shift / box.width, 0.5);
      });
    },
    update: (nowMs, zoom) => {
      const grow = 0.6 + zoom * 0.028;
      for (const sprite of fixed.children) { const size = (sprite.userData["size"] as number) * grow; sprite.scale.set(size * ((sprite.userData["ratio"] as number | undefined) ?? 1), size, 1); }
      for (let i = floats.length - 1; i >= 0; i -= 1) {
        const entry = floats[i];
        if (!entry) continue;
        const age = (nowMs - entry.born) / FLOAT_MS;
        if (age >= 1) { rising.remove(entry.sprite); entry.sprite.material.map?.dispose(); entry.sprite.material.dispose(); floats.splice(i, 1); continue; }
        entry.sprite.visible = age >= 0;
        entry.sprite.position.y = entry.y + 0.9 + clamp01(age) * 1.3;
        entry.sprite.material.opacity = clamp01((1 - age) * 2.5);
        entry.sprite.scale.set(0.62 * grow * (entry.sprite.userData["ratio"] as number), 0.62 * grow, 1);
      }
    }
  };
};
