// When a march already on its way lands its strike, for the flag's status line. The order said "Strikes in ~15m", and
// from then on only "755 / 731 to strike": a player waited at the screen, and left without knowing whether anything was
// still moving (fast playtest run 16, pt-predator).
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { musterFillEtaMs } from "../client-muster-fill-eta/client-muster-fill-eta.js";
import type { MarchRouteState } from "./client-march-route.js";
import { marchStrikeMs, marchTravel, type MarchStep } from "./client-march-time.js";

/** The route search floods the map around the target, and the flag lists redraw many times a second. */
const ROUTE_KEPT_MS = 5_000;
type Kept = { at: number; aim: string; route: MarchStep[] };
/** One entry per marching flag of ours; a flag that is gone goes with the next sweep. */
const kept = new Map<string, Kept>();

export type MarchEtaState = Pick<ClientState, "tiles" | "manpower"> & Partial<MarchRouteState>;
export type MarchEta = (tile: Tile, amount: number, strike: number | undefined, ratePerMin: number, nowMs: number) => number | undefined;

/** ms until the flag's march strikes; undefined for no march, no way there, or a pool that can't fill the flag yet. */
export const marchEtaFor = (state: MarchEtaState): MarchEta => (tile, amount, strike, ratePerMin, nowMs) => {
  const muster = tile.muster;
  if (muster?.mode !== "MARCH" || muster.targetX === undefined || muster.targetY === undefined || muster.routeBlockedBy) return undefined;
  const fillMs = musterFillEtaMs((strike ?? 0) - amount, ratePerMin, state.manpower);
  if (fillMs === undefined) return undefined;
  const key = `${tile.x},${tile.y}`;
  const aim = `${state.me ?? ""}|${muster.targetX},${muster.targetY}`;
  let known = kept.get(key);
  if (!known || known.aim !== aim || Math.abs(nowMs - known.at) > ROUTE_KEPT_MS) {
    for (const [other, entry] of kept) if (Math.abs(nowMs - entry.at) > ROUTE_KEPT_MS * 2) kept.delete(other);
    known = { at: nowMs, aim, route: marchTravel(state, tile, { x: muster.targetX, y: muster.targetY }, (x, y) => `${x},${y}`) };
    kept.set(key, known);
  }
  return known.route.length > 0 ? marchStrikeMs(fillMs, known.route) : undefined;
};
