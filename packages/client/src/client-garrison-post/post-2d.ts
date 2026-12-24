import type { PostNeighborhood } from "./post-neighborhood.js";
import { crestImage } from "../client-house-crest/client-crest-image.js";
import { postFlag, type PostAppearance } from "./post-flag.js";
import { isHillsTile } from "../client-constants.js";
import { terrainReliefPx, useTerrainReliefRenderer } from "../client-map-render/client-map-render-terrain-relief.js";
import type { Tile } from "../client-types.js";
import { postFor, type Post } from "./post.js";

// The tallest painted mound in drawHillsOverlay has width .34 and height .204.
export function canvasSummit(x: number, y: number, size: number): Post | undefined {
  if (size < 12 || !isHillsTile(x, y)) return undefined;
  const lift = useTerrainReliefRenderer ? Math.floor(terrainReliefPx(x, y, "LAND", size) * 0.45) : 0;
  return { localX: size >= 44 ? 0.08 : -0.14, localZ: (size >= 44 ? 0.06 : 0.12) - 0.204 - lift / size };
}

export function drawPost(
  ctx: CanvasRenderingContext2D, tile: Tile, px: number, py: number, size: number,
  neighborhood: PostNeighborhood, state?: PostAppearance, colorFor?: (id: string) => string
) {
  const post = postFor(tile, neighborhood, (x, y) => canvasSummit(x, y, size));
  if (!post) return;
  const flag = postFlag(state, tile.ownerId, colorFor);
  ctx.save();
  ctx.translate(px + (0.5 + post.localX) * size, py + (0.5 + post.localZ) * size);
  ctx.scale(size / 100, size / 100);
  ctx.fillStyle = "#49453f";
  ctx.fillRect(-8, -5, 16, 7);
  ctx.fillStyle = "#a69e89";
  ctx.fillRect(-7.5, -5, 15, 6);
  ctx.fillStyle = "#c39e5c";
  ctx.fillRect(-7, -7, 14, 3);
  ctx.fillRect(-0.25, -14, 0.5, 8);
  ctx.fillStyle = "#20324b";
  ctx.fillRect(-6, -8, 12, 3.5);
  ctx.fillStyle = "#131a22";
  ctx.fillRect(-2, -3.8, 4, 5);
  ctx.fillStyle = flag.color;
  ctx.fillRect(0, -13.6, 6, 4);
  const image = flag.crest && crestImage(flag.crest, "#ffdc8c");
  if (image) {
    ctx.drawImage(image, 1, -13.6, 4, 4);
  } else {
    ctx.fillStyle = "#ffdc8c";
    for (const y of [-12.9, -11.7]) {
      for (let i = -2; i <= 2; i++) ctx.fillRect(2.6 + i * 0.8, y + Math.abs(i) * 0.4, 0.85, 0.65);
    }
  }
  ctx.restore();
}
