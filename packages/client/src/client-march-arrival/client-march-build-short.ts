// What a march under way still needs from the manpower pool, said at a building's Place button: a player spent 600 on a
// Manufactory with seven regiments marching, and the army stood 16 tiles short of its rival for an hour and a half
// (six-player playtest round 18, pt-warlord). March land is paid from the same pool as buildings.
import type { ClientState } from "../client-state/client-state.js";
import { expandManpowerCostForTarget } from "../client-expand-price/client-expand-price.js";
import { marchClaimTiles } from "../client-march-attack-actions/client-march-claim-cost.js";

type BuildShortState = Pick<ClientState, "me" | "tiles" | "expandPriceAnchors" | "expandDistanceCostMult"> & Partial<Pick<ClientState, "manpower" | "dockPairs" | "activeAetherBridges">>;

const NEED_TTL_MS = 2_000;
const keyFor = (x: number, y: number): string => `${x},${y}`;
let cached: { at: number; tiles: ClientState["tiles"]; need: number } | undefined;

/** Manpower the land ahead of every march of yours costs; looked up again every two seconds, since a screen repaints often. */
export const marchLandStillToPay = (state: BuildShortState, nowMs: number): number => {
  if (cached && cached.tiles === state.tiles && nowMs - cached.at < NEED_TTL_MS) return cached.need;
  let need = 0;
  for (const tile of state.tiles.values()) {
    const muster = tile.muster;
    if (muster?.ownerId !== state.me || muster.mode !== "MARCH" || muster.targetX === undefined || muster.targetY === undefined) continue;
    for (const claim of marchClaimTiles(state, tile, { x: muster.targetX, y: muster.targetY }, keyFor)) need += Math.ceil(expandManpowerCostForTarget(state, claim));
  }
  cached = { at: nowMs, tiles: state.tiles, need };
  return need;
};

/** "Leaves your march 160 MP short"; "" when the pool covers both, nothing marches, or the building costs no manpower. */
export const marchShortAfterBuild = (state: BuildShortState, costText: string | undefined, nowMs: number): string => {
  const cost = Number((/([\d,]+) manpower/.exec(costText ?? "")?.[1] ?? "0").replace(/,/g, ""));
  if (cost <= 0 || state.manpower === undefined) return "";
  const need = marchLandStillToPay(state, nowMs);
  const short = Math.ceil(Math.min(need, need + cost - state.manpower));
  return need > 0 && short > 0 ? `Leaves your march ${short.toLocaleString("en-US")} MP short` : "";
};

/** Test seam. */
export const resetMarchBuildShortForTest = (): void => {
  cached = undefined;
};
