import { WORLD_HEIGHT, WORLD_WIDTH } from "../config.js";
import { wrapX, wrapY } from "../math/math.js";
import { isAfcFootprintClear, type AfcFootprintTile } from "./afc-landing-site.js";
import { followsLandmarkOwnership, type SuperTileMember } from "./landmark-footprint.js";

/** Structural boundary shared by domain tiles and client tiles. */
type CallDownTile = AfcFootprintTile & SuperTileMember & { ownerId?: string | undefined };

/** Why a tile can't take a called-down AFC; undefined when it can. */
export type AfcCallDownSiteProblem = "unexplored" | "not_land" | "rival_land" | "footprint";

export const AFC_CALL_DOWN_PROBLEM_TEXT: Record<AfcCallDownSiteProblem, string> = {
  unexplored: "Explore this land first",
  not_land: "Needs open land",
  rival_land: "Another House holds this land",
  footprint: "Needs a clear 3×3 footprint"
};

/** Free AFCs a House may still call down: Orbital Drop Clearance grants minus those already used. */
export const afcCallDownChargesLeft = (granted: number, used: number | undefined): number =>
  Math.max(0, Math.floor(granted) - Math.max(0, used ?? 0));

/**
 * Orbital Drop Clearance landing rule, shared by the simulation (authoritative) and the client
 * (placement highlight). The site must be land the House has explored (visible or fogged), empty,
 * neutral or the House's own, with a clear 3×3 footprint that holds no other House's plain land.
 * The client judges fogged tiles from memory; the simulation re-checks against the real world.
 */
export function afcCallDownSiteProblem(
  getTile: (x: number, y: number) => CallDownTile | undefined,
  isExplored: (x: number, y: number) => boolean,
  playerId: string,
  x: number,
  y: number
): AfcCallDownSiteProblem | undefined {
  if (!isExplored(x, y)) return "unexplored";
  const tile = getTile(x, y);
  if (!tile || tile.terrain !== "LAND") return "not_land";
  if (tile.ownerId && tile.ownerId !== playerId) return "rival_land";
  if (!isAfcFootprintClear(getTile, x, y)) return "footprint";
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
    const member = getTile(wrapX(x + dx, WORLD_WIDTH), wrapY(y + dy, WORLD_HEIGHT));
    if (member?.ownerId && member.ownerId !== playerId && followsLandmarkOwnership(member)) return "rival_land";
  }
  return undefined;
}
