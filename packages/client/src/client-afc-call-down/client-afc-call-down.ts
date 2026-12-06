import {
  AFC_CALL_DOWN_PROBLEM_TEXT,
  AFC_SPECIALIZATIONS,
  afcCallDownChargesLeft,
  afcCallDownSiteProblem,
  afcLandingTileHasObstruction,
  type AfcCallDownSiteProblem,
  type AfcSpecializationEffects
} from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { tileActionAvailability } from "../client-tile-action-logic/client-tile-action-availability.js";

/** Same words the simulation rejects a second call-down with. */
export const AFC_CALL_DOWN_SPENT_TEXT = "Your free AFC has already been called down";

type CallDownState = Pick<ClientState, "domainIds"> & { callDownsUsed?: number | undefined };
type CallDownSiteState = Pick<ClientState, "tiles" | "discoveredTiles" | "me">;

/** Free AFCs left to call down: Orbital Drop Clearance (AFC Dominion III) grants, minus those used. */
export const afcCallDownChargesForState = (state: CallDownState): number => {
  const granted = AFC_SPECIALIZATIONS.reduce((total, upgrade) =>
    total + (state.domainIds.includes(upgrade.id) ? ((upgrade.effects as AfcSpecializationEffects).afcCallDownCharges ?? 0) : 0), 0);
  return afcCallDownChargesLeft(granted, state.callDownsUsed);
};

/** The shared landing rule, judged from what this client has seen; fogged tiles are judged from memory. */
export const afcCallDownProblemForTile = (state: CallDownSiteState, x: number, y: number): AfcCallDownSiteProblem | undefined =>
  afcCallDownSiteProblem((tx, ty) => state.tiles.get(`${tx},${ty}`), (tx, ty) => state.discoveredTiles.has(`${tx},${ty}`), state.me, x, y);

/**
 * "Call down free AFC" for empty explored land that is neutral or the House's own, visible or fogged.
 * Shown disabled with the reason when the 3×3 footprint isn't clear; hidden on tiles that could
 * never take one (water, rival land, buildings), so it doesn't clutter every menu.
 */
export const callDownAfcActionForTile = (state: CallDownState & CallDownSiteState, tile: Tile): TileActionDef | undefined => {
  const left = afcCallDownChargesForState(state);
  if (left <= 0 || tile.terrain !== "LAND" || (tile.ownerId && tile.ownerId !== state.me) || tile.afc || afcLandingTileHasObstruction(tile)) return undefined;
  const problem = afcCallDownProblemForTile(state, tile.x, tile.y);
  if (problem === "unexplored" || problem === "not_land") return undefined;
  return {
    id: "call_down_afc",
    label: "Call down free AFC",
    ...tileActionAvailability(!problem, problem ? AFC_CALL_DOWN_PROBLEM_TEXT[problem] : "", `Free • lands at once • ${left} left`)
  };
};

/** Label and confirm-prompt copy for the AFC_CALL_DOWN placement session at (x, y). */
export const afcCallDownPlacementCopy = (state: CallDownState & CallDownSiteState, x: number, y: number): { label: string; prompt: { label: string; cost?: string; disabled?: boolean } } => {
  const label = "Placing free AFC — tap explored land, then confirm";
  if (afcCallDownChargesForState(state) <= 0) return { label, prompt: { label: AFC_CALL_DOWN_SPENT_TEXT, disabled: true } };
  const problem = afcCallDownProblemForTile(state, x, y);
  return { label, prompt: problem ? { label: AFC_CALL_DOWN_PROBLEM_TEXT[problem], disabled: true } : { label: "Call down AFC", cost: "Free" } };
};

/**
 * Colour rule for the AFC 3×3 marker, shared by the 2D and 3D renderers: the pending replacement's own
 * marker always reads valid, but a placement being armed (a call-down or a build) is judged on its tile.
 */
export const afcPlacementMarkerValid = (placementArmed: boolean, replacementPending: boolean, tileValid: boolean): boolean =>
  (!placementArmed && replacementPending) || tileValid;
