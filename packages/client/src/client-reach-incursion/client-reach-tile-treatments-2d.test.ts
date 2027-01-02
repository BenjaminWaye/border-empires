import { describe, expect, it } from "vitest";
import { drawReachTileTreatments2D } from "./client-reach-tile-treatments-2d.js";
import type { Tile } from "../client-types.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const land = (over: Partial<Tile>): Tile => ({ x: 3, y: 3, terrain: "LAND", ...over });

/** Canvas calls that put ink on the map, each with the colour it used. */
const draw = (tile: Tile): string[] => {
  const ink: string[] = [];
  const ctx = {
    globalAlpha: 1, fillStyle: "", strokeStyle: "", lineWidth: 1, lineCap: "butt",
    save: () => undefined, restore: () => undefined, setLineDash: () => undefined,
    beginPath: () => undefined, moveTo: () => undefined, lineTo: () => undefined,
    fillRect: () => void ink.push("fillRect"),
    strokeRect: () => void ink.push("strokeRect"),
    fill: () => void ink.push("fill"),
    drawImage: () => void ink.push("drawImage"),
    stroke: () => void ink.push(`stroke ${ctx.strokeStyle}`)
  };
  drawReachTileTreatments2D(ctx as unknown as CanvasRenderingContext2D, tile, tile.x, tile.y, 0, 0, 32, {
    tiles: new Map([[keyFor(tile.x, tile.y), tile]]),
    keyFor,
    wrapX: (x) => x,
    wrapY: (y) => y,
    me: "me",
    ownerColor: (ownerId) => (ownerId === "rival" ? "#ff0000" : "#0000ff")
  });
  return ink;
};

describe("drawReachTileTreatments2D", () => {
  // Owner request 2027-01-01: the two-colour hatch and pocket edge are gone.
  it("draws only the rival's reach line on my tile inside a rival's reach", () => {
    expect(draw(land({ ownerId: "me", reachOwnerId: "rival", ownershipState: "FRONTIER" }))).toEqual(["stroke #ff0000"]);
  });

  it("draws nothing on a rival's tile inside my reach", () => {
    expect(draw(land({ ownerId: "rival", reachOwnerId: "me", ownershipState: "FRONTIER" }))).toEqual([]);
  });

  it("draws nothing on my tile inside my own reach", () => {
    expect(draw(land({ ownerId: "me", reachOwnerId: "me", ownershipState: "FRONTIER" }))).toEqual([]);
  });

  it("still treats my own dormant frontier", () => {
    const dormant = land({ ownerId: "me", reachOwnerId: "me", ownershipState: "FRONTIER", fort: { ownerId: "me", status: "active" } });
    expect(draw(dormant).length).toBeGreaterThan(0);
  });
});
