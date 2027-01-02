// What the march and attack sheets check before Go (Playtest Run 7, PR 5 of
// docs/playtest/runs/run7-fix-plan.md). The sheets quoted odds and cost from
// straight-line helpers, so a beach across water read "Win chance 100%" and the
// march stopped with "No land route" after Go; Go stayed live when the march
// needed more manpower than the pool held; and Integrity fell after a win with
// no word before. These are estimates for the sheet only: the sim still
// validates every order.

import { MUSTER_MARCH_MAX_ROUTE_STEPS, WORLD_HEIGHT, WORLD_WIDTH, empireIntegrity, isSeaTerrain, terrainAt, worldSeedWasSet } from "@border-empires/shared";
import { marchRouteStepsFromTarget, type MarchRouteState } from "../client-march-attack-actions/client-march-route.js";
import type { ClientState } from "../client-state/client-state.js";

type Point = { x: number; y: number };

/**
 * What an Aether Bridge takes. The line named the bridge and not where it comes from, so a player with seven regiments
 * and a weak rival across a strait bought the wrong Manifest (six-player playtest 2027-01-06, pt-predator).
 */
export const AETHER_BRIDGE_NEEDS = "Tideway Lattice Module, an Aether Tower, and the far shore in a drone's sight";
export const NO_LAND_ROUTE_REASON = `No land route (water). Armies cross at docks or by Aether Bridge (${AETHER_BRIDGE_NEEDS})`;
/** Unscouted ground is judged by seeded terrain, which can differ from the live map, so the player may still send. */
export const SEND_ANYWAY_LABEL = "Send anyway";
/** Integrity drop (percentage points) that earns a line on the sheet. */
export const INTEGRITY_WARN_DROP_PCT = 5;

const wrap = (value: number, size: number): number => ((value % size) + size) % size;
const keyOf = (x: number, y: number): string => `${x},${y}`;

/**
 * Route steps from `origin` to `target` (marchRouteStepsFromTarget, the client
 * mirror of the server's march flood), or undefined when no land route exists
 * within the march cap. The flood stops at the origin's level, so a short march
 * floods a small square; only a march with no route floods the whole cap.
 * Callers run it once per sheet, not per refresh.
 */
export const marchRouteSteps = (state: MarchRouteState, origin: Point, target: Point, nowMs = Date.now()): number | undefined => {
  const originKey = keyOf(wrap(origin.x, WORLD_WIDTH), wrap(origin.y, WORLD_HEIGHT));
  let doneAt: number | undefined;
  // The server floods two steps past the cap (muster-march-route-plan.ts); match it so the client never refuses
  // a march the sim would take.
  const steps = marchRouteStepsFromTarget(state, target, nowMs, MUSTER_MARCH_MAX_ROUTE_STEPS + 2, {
    reached: (key, reachedSteps) => {
      if (key === originKey && doneAt === undefined) doneAt = reachedSteps;
    },
    doneAtSteps: () => doneAt
  });
  return steps.get(originKey);
};

/** What a march draws from the pool: the flag's top-up to the commitment plus the claims on the way. */
export const marchPoolNeed = (commitManpower: number, heldInFlag: number, claimPrices: readonly number[]): number =>
  Math.max(0, Math.ceil(commitManpower - heldInFlag)) + claimPrices.reduce((sum, price) => sum + Math.ceil(price), 0);

/**
 * "Needs ~1,910 MP · pool 3,276": the march's whole draw against the pool, with "may stop short" when it is more
 * than the pool holds now. Not a gate: the flag also fills as the pool refills. Empty without a known pool.
 */
export const marchPoolLine = (need: number, pool: number | undefined): string => {
  if (pool === undefined || !Number.isFinite(pool)) return "";
  const line = `Needs ~${need.toLocaleString("en-US")} MP · pool ${Math.floor(pool).toLocaleString("en-US")}`;
  return need > pool ? `${line} · may stop short` : line;
};

export type GoGate = { reason: string; overrideLabel?: string; sends?: true };

/**
 * Why Go is held, or undefined when it isn't: no land route found. The player can still send ("Send anyway"):
 * unscouted ground is judged by seeded terrain, and the sim validates the order. The pool is not a gate: a
 * commitment above it fills as manpower comes in (marchPoolLine says "may stop short").
 */
export const marchGoGate = (routeSteps: number | undefined): GoGate | undefined =>
  routeSteps === undefined ? { reason: NO_LAND_ROUTE_REASON, overrideLabel: SEND_ANYWAY_LABEL } : undefined;

/**
 * With regiments on the pool pays for the claims on the way and the regiments a march trains, and nothing else:
 * "Claims on the way 345 MP", with "you have 200" when it can't pay it all now. It is not a gate: the flag waits
 * while the pool refills. Six-player playtest 2026-12-29: the sheet never said a march was too dear.
 */
export const regimentMarchPoolLine = (claims: number, training: number, pool: number | undefined): string => {
  const parts = [claims > 0 ? `Claims on the way ${claims.toLocaleString("en-US")} MP` : "", training > 0 ? `training ${training.toLocaleString("en-US")} MP` : ""].filter(Boolean).join(" · ");
  if (!parts) return "";
  const line = parts.charAt(0).toUpperCase() + parts.slice(1);
  return pool !== undefined && Number.isFinite(pool) && claims + training > pool ? `${line} · you have ${Math.floor(pool).toLocaleString("en-US")}` : line;
};

/** The regiments pay for a rival's open land, not the pool, so it is a line of its own. */
export const regimentMarchWearLine = (wear: number): string =>
  wear > 0 ? `The way there wears your regiments by up to ${wear.toLocaleString("en-US")}: lower odds` : "";

/** A march through or onto defended land: where the army stands afterwards, and why it takes longer. */
export const REGIMENT_MARCH_MOVES_LINE = "The army moves to each tile it wins and regroups 1 min";

/** Holds Go when the land on the way costs more than the pool can ever hold; the player can still send. */
export const marchClaimsGate = (claims: number, manpowerCap: number): GoGate | undefined =>
  claims > manpowerCap && manpowerCap > 0
    ? { reason: `Land on the way costs ${claims.toLocaleString("en-US")} manpower. You can hold ${Math.floor(manpowerCap).toLocaleString("en-US")}.`, overrideLabel: SEND_ANYWAY_LABEL }
    : undefined;

type IntegrityState = Pick<ClientState, "tiles" | "me"> & Partial<Pick<ClientState, "defensibilityPct" | "ownedT" | "settledT" | "settledE">>;

const blocksIntegritySide = (state: Pick<ClientState, "tiles">, x: number, y: number): boolean => {
  const terrain = state.tiles.get(keyOf(x, y))?.terrain ?? (worldSeedWasSet() ? terrainAt(x, y) : "LAND");
  return isSeaTerrain(terrain) || terrain === "MOUNTAIN";
};

const ownedLand = (state: Pick<ClientState, "tiles" | "me">, key: string): boolean => {
  const tile = state.tiles.get(key);
  return Boolean(tile && tile.ownerId === state.me && tile.terrain === "LAND" && (tile.ownershipState === "SETTLED" || tile.ownershipState === "FRONTIER"));
};

/**
 * Open sides gained by owning `captured` as well (Integrity's shape, as the
 * server counts it in player-defensibility-metrics.ts: 4 sides, a side is open
 * when it faces land the player doesn't own; water and mountains block).
 */
export const openSidesDelta = (state: Pick<ClientState, "tiles" | "me">, captured: readonly Point[]): number => {
  const newKeys = new Set(captured.map((p) => keyOf(wrap(p.x, WORLD_WIDTH), wrap(p.y, WORLD_HEIGHT))).filter((key) => !ownedLand(state, key)));
  let delta = 0;
  for (const key of newKeys) {
    const [x, y] = key.split(",").map(Number) as [number, number];
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
      const nx = wrap(x + dx, WORLD_WIDTH);
      const ny = wrap(y + dy, WORLD_HEIGHT);
      const nKey = keyOf(nx, ny);
      if (newKeys.has(nKey)) continue;
      // An owned neighbour's side facing this tile closes; any other land side opens.
      if (ownedLand(state, nKey)) delta -= 1;
      else if (!blocksIntegritySide(state, nx, ny)) delta += 1;
    }
  }
  return delta;
};

/**
 * "Integrity 89% → 74%" when owning `captured` (the target and the claims on
 * the way, all frontier) would drop it by INTEGRITY_WARN_DROP_PCT points or
 * more; empty otherwise. The change is computed locally and applied to the
 * server's current value, so the left number matches the HUD.
 */
export const integrityAfterCaptureLine = (state: IntegrityState, captured: readonly Point[]): string => {
  // ownedT arrives with the first PLAYER_UPDATE; until then there is no honest "before" to compare with.
  const owned = state.ownedT;
  const open = state.settledE;
  const garrisoned = state.settledT;
  if (owned === undefined || open === undefined || garrisoned === undefined || captured.length === 0) return "";
  const added = captured.filter((p) => !ownedLand(state, keyOf(wrap(p.x, WORLD_WIDTH), wrap(p.y, WORLD_HEIGHT)))).length;
  if (added === 0) return "";
  const before = empireIntegrity(owned, open, garrisoned) * 100;
  const after = empireIntegrity(owned + added, Math.max(0, open + openSidesDelta(state, captured)), garrisoned) * 100;
  const current = state.defensibilityPct ?? before;
  const next = Math.max(0, Math.min(100, current + (after - before)));
  if (current - next < INTEGRITY_WARN_DROP_PCT) return "";
  return `Integrity ${Math.round(current)}% → ${Math.round(next)}%`;
};
