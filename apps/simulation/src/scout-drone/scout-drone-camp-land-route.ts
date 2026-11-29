// Whether the player could march to a camp over land, judged only on what the player knows (first-15 round 2,
// pt-oldphone: the guide's camp was one the drone could fly to but no flag could march to, so "March Attack from
// your flag" stopped short three times). A flood from the camp over the 8 neighbours, at most
// MUSTER_MARCH_MAX_ROUTE_STEPS steps, looking for the player's own land: tiles the player has explored count only
// when they are LAND; tiles they haven't explored count as passable, as the client's march route does
// (client-march-route.ts). Dock crossings are left out: this asks for a route by land.
import type { DomainTileState } from "@border-empires/game-domain";
import { MUSTER_MARCH_MAX_ROUTE_STEPS } from "@border-empires/shared";
import type { ScoutExploredLookup } from "./scout-drone-findings.js";

type Point = { readonly x: number; readonly y: number };

export type CampLandRouteInput = {
  readonly playerId: string;
  readonly camp: Point;
  readonly tiles: ReadonlyMap<string, DomainTileState>;
  readonly isExplored: ScoutExploredLookup;
  readonly worldWidth: number;
  readonly worldHeight: number;
  readonly maxSteps?: number;
};

const wrap = (value: number, size: number): number => ((value % size) + size) % size;

export const campHasKnownLandRoute = (input: CampLandRouteInput): boolean => {
  const { playerId, camp, tiles, isExplored, worldWidth, worldHeight } = input;
  const maxSteps = input.maxSteps ?? MUSTER_MARCH_MAX_ROUTE_STEPS;
  const seen = new Set<string>([`${camp.x},${camp.y}`]);
  let frontier: Point[] = [camp];
  for (let step = 0; step < maxSteps && frontier.length > 0; step += 1) {
    const next: Point[] = [];
    for (const at of frontier) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const x = wrap(at.x + dx, worldWidth);
          const y = wrap(at.y + dy, worldHeight);
          const key = `${x},${y}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const tile = tiles.get(key);
          if (tile?.ownerId === playerId && tile.terrain === "LAND") return true;
          const known = isExplored(playerId, x, y);
          if (known && tile?.terrain !== "LAND") continue;
          next.push({ x, y });
        }
      }
    }
    frontier = next;
  }
  return false;
};
