// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import { InstancedMesh, Scene } from "three";
import { WORLD_HEIGHT, WORLD_WIDTH, tileKey } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import { createPlacementRangeOverlay } from "../client-map-3d-placement-overlay/client-map-3d-placement-overlay.js";
import { renderBuildingPlacementPreview2D } from "../client-placement-preview-2d/client-placement-preview-2d.js";
import { afcPlacementDoomedTiles, pickAfcRecoverySite } from "./client-afc-landing-plan.js";

// Owner request 2026-12-19: while placing a Build AFC, the buildings its landing would blow up are tinted red, in 2D and 3D.
it("tints the buildings a Build AFC landing destroys red in both renderers, and nothing else", () => {
  const state = createInitialState();
  state.me = "me";
  state.tiles.set("10,10", { x: 10, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", fort: { ownerId: "me", status: "active", variant: "PALISADE" } });
  state.tiles.set("11,10", { x: 11, y: 10, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED", economicStructure: { ownerId: "rival", type: "RELAY_BEACON", status: "active" } });
  state.tiles.set("9,9", { x: 9, y: 9, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
  state.buildingPlacement = { ...state.buildingPlacement, active: true, structureType: "AFC", x: 10, y: 10 };
  // Your own Palisade stays, so only the rival's beacon is doomed.
  expect(afcPlacementDoomedTiles(state)).toEqual([{ x: 11, y: 10 }]);

  const ctx = { save: vi.fn(), restore: vi.fn(), strokeRect: vi.fn(), fillRect: vi.fn(), strokeStyle: "", fillStyle: "", lineWidth: 1 };
  const deps = { state, keyFor: tileKey, wrapX: (x: number) => (x + WORLD_WIDTH) % WORLD_WIDTH, wrapY: (y: number) => (y + WORLD_HEIGHT) % WORLD_HEIGHT,
    tileVisibilityStateAt: () => "visible" as const, isPlacementValidForTile: () => true, sceneOrigin: { camX: 0, camY: 0 }, cornerYAt: () => 0 };
  renderBuildingPlacementPreview2D(state, { ...deps, ctx: ctx as unknown as CanvasRenderingContext2D, worldToScreen: (wx, wy) => ({ sx: wx * 20, sy: wy * 20 }) }, 20, 0, 0);
  expect(ctx.fillRect).toHaveBeenCalledTimes(1);
  expect(ctx.fillRect).toHaveBeenCalledWith(211, 191, 18, 18);

  const scene = new Scene();
  const overlay = createPlacementRangeOverlay(scene);
  overlay.sync(deps);
  const red = scene.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh && child.renderOrder === 16);
  expect(red).toHaveLength(1);
  expect(red[0]).toMatchObject({ visible: true, count: 1 });

  state.buildingPlacement.active = false;
  overlay.sync(deps);
  expect(red[0]?.visible).toBe(false);
});

// Review of #3348: the recovery popup's Choose site must not open on a site that blows up your buildings when a quiet one is in view.
it("picks a quiet recovery site first and warns when only a strike site is left", () => {
  const state = createInitialState();
  state.me = "me";
  state.tiles.set("10,10", { x: 10, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
  state.tiles.set("11,10", { x: 11, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "active" } });
  expect(pickAfcRecoverySite(state)?.warning).toContain("Destroys your Manufactory");
  state.tiles.set("30,30", { x: 30, y: 30, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
  expect(pickAfcRecoverySite(state)).toMatchObject({ tile: { x: 30, y: 30 }, warning: "" });
});

// Fast playtest run 4 (pt-techtree): the suggested site destroyed two of the player's own Manufactories.
it("suggests the crowded site that costs you least, not the first one", () => {
  const state = createInitialState();
  state.me = "me";
  state.playerNames.set("rival", "Rival");
  state.tiles.set("10,10", { x: 10, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
  state.tiles.set("11,10", { x: 11, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "active" } });
  state.tiles.set("30,30", { x: 30, y: 30, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
  state.tiles.set("31,30", { x: 31, y: 30, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED" });
  expect(pickAfcRecoverySite(state)).toMatchObject({ tile: { x: 30, y: 30 }, warning: "Takes 1 tile from Rival" });
});
