// How long a march takes to strike, for the Commit march sheet. It said "Flag fills in ~5m" and the town 13 tiles off
// fell after 10: the march still had to claim and fight its way there, and each fight on the way drew on the flag
// (fast playtest run 12, pt-warlord).
import { COMBAT_LOCK_MS, FRONTIER_CLAIM_MS, MUSTER_SAIL_MAX_MS, MUSTER_TRANSIT_MAX_TILES, MUSTER_TRANSIT_MS_PER_TILE, musterMarchDistanceTiles, musterSailMs } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { marchRoutePath, type MarchRouteState } from "./client-march-route.js";
import { FILL_WHILE_ATTACKABLE, fillDurationText } from "../client-muster-fill-eta/client-muster-fill-eta.js";

/** The march's pace on open land, claim to claim, as played (25 steps, run 12): a claim is over sooner, but the next waits. */
const CLAIM_PACE_MS = 23_000;

/** One tile of the march's route, in order, the target last. `sailMs`: sailing from the flag to it, all crossings. */
export type MarchStep = { kind: "OWN" | "CLAIM" | "FIGHT"; sailMs: number };
type Point = { x: number; y: number };

/**
 * What each tile of the march's own route asks for. Read off the route, not the straight arrow: a march round a bay met
 * land the arrow never crossed, and one over the map's edge met land the long way round (review of #3432).
 */
export const marchTravel = (state: Pick<ClientState, "tiles"> & Partial<MarchRouteState>, origin: Point, target: Point, keyFor: (x: number, y: number) => string): MarchStep[] => {
  const route = marchRoutePath({ me: state.me ?? "", tiles: state.tiles, dockPairs: state.dockPairs ?? [], activeAetherBridges: state.activeAetherBridges ?? [] }, origin, target) ?? [];
  let from = origin;
  let sailed = 0;
  return route.map((point) => {
    // A step that isn't to a neighbour is a dock lane or an Aether Bridge.
    if (musterMarchDistanceTiles(from.x, from.y, point.x, point.y) > 1) sailed += musterSailMs(from, point);
    from = point;
    const owner = state.tiles.get(keyFor(point.x, point.y))?.ownerId;
    return { kind: !owner ? "CLAIM" : owner === state.me ? "OWN" : "FIGHT", sailMs: Math.min(sailed, MUSTER_SAIL_MAX_MS) };
  });
};

/** Time to cross to the target: companies set out from the flag for every step, so a far step takes longer. */
export const marchTravelMs = (route: readonly MarchStep[]): number =>
  route.reduce((total, { kind, sailMs }, index) => {
    const there = Math.min(index + 1, MUSTER_TRANSIT_MAX_TILES) * MUSTER_TRANSIT_MS_PER_TILE + sailMs;
    if (kind === "FIGHT") return total + COMBAT_LOCK_MS + there;
    return kind === "CLAIM" ? total + Math.max(CLAIM_PACE_MS, FRONTIER_CLAIM_MS + there) : total;
  }, 0);

/** Time to the strike. Fights on the way spend what filled, so the flag fills again; otherwise it fills as it walks. */
export const marchStrikeMs = (fillMs: number, route: readonly MarchStep[]): number => {
  const crossing = marchTravelMs(route);
  return route.filter(({ kind }) => kind === "FIGHT").length > 1 ? crossing + fillMs : Math.max(crossing, fillMs);
};

/** "Strikes in ~12m, 13 tiles away". */
export const marchStrikeNote = (fillMs: number, route: readonly MarchStep[]): string => {
  return `Strikes in ~${fillDurationText(marchStrikeMs(fillMs, route))}, ${route.length} ${route.length === 1 ? "tile" : "tiles"} away${fillMs > 0 ? ` · ${FILL_WHILE_ATTACKABLE}` : ""}`;
};
