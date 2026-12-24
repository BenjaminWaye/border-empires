import type { PlayerCosmeticSelection } from "@border-empires/shared";
import { Color, InstancedMesh, Scene } from "three";
import { expect, it, vi } from "vitest";
import { applyPlayerStyleCosmetics } from "../client-cosmetics/client-cosmetics.js";
import * as images from "../client-house-crest/client-crest-image.js";
import { bannerCrestIndex } from "../client-map-3d-muster-banner/muster-banner-crest-atlas.js";
import { drawPost } from "./post-2d.js";
import { createPostBatch } from "./post-3d.js";
import { postFlag } from "./post-flag.js";

const houses = () => ({
  playerCosmetics: new Map<string, PlayerCosmeticSelection>([
    ["local", { crest: "crest-anchor" }],
    ["rival", { crest: "crest-stag" }]
  ])
});
const colorFor = (id: string) => id === "local" ? "#154885" : "#9e263a";

it("keeps each owner's crest and colour separate and resets a reused flag slot", () => {
  const state = houses();
  const scene = new Scene();
  const batch = createPostBatch(scene, 2);
  const add = (id: string) => batch.add(0, 0, 0, { localX: 0, localZ: 0 }, postFlag(state, id, colorFor));
  add("local");
  add("rival");
  batch.commit();
  const flag = scene.children.find((child): child is InstancedMesh =>
    child instanceof InstancedMesh && child.geometry.hasAttribute("postCrest"))!;
  const indices = flag.geometry.getAttribute("postCrest");
  expect(indices.getX(0)).toBe(bannerCrestIndex("crest-anchor"));
  expect(indices.getX(1)).toBe(bannerCrestIndex("crest-stag"));
  const color = new Color();
  flag.getColorAt(1, color);
  expect(color.getHexString()).toBe("9e263a");

  applyPlayerStyleCosmetics(state, "local", { crest: "crest-compass" });
  applyPlayerStyleCosmetics(state, "rival", {});
  batch.clear();
  add("rival");
  add("local");
  batch.commit();
  expect(indices.getX(0)).toBe(0);
  expect(indices.getX(1)).toBe(bannerCrestIndex("crest-compass"));
  batch.dispose();
  expect(scene.children).toHaveLength(0);
});

it("draws the tile owner's selected crest on canvas and drops it when cleared", () => {
  const state = houses();
  const tile = { ownerId: "rival", ownershipState: "SETTLED", terrain: "LAND", x: 10, y: 20 } as const;
  const image = {} as HTMLImageElement;
  const lookup = vi.spyOn(images, "crestImage").mockReturnValue(image);
  const ctx = {
    save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(),
    fillRect: vi.fn(), drawImage: vi.fn()
  };
  const neighborhood = { tiles: new Map([["11,20", { x: 11, y: 20, terrain: "LAND" as const }]]) };
  const paint = () => drawPost(ctx as unknown as CanvasRenderingContext2D, tile, 0, 0, 100, neighborhood, state, colorFor);
  try {
    paint();
    expect(lookup).toHaveBeenCalledWith("crest-stag", "#ffdc8c");
    expect(ctx.drawImage.mock.calls[0]?.[0]).toBe(image);
    applyPlayerStyleCosmetics(state, "rival", {});
    paint();
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
  } finally {
    lookup.mockRestore();
  }
});
