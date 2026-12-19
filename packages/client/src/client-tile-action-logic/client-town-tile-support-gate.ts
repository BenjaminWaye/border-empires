// Why a support-ring building (Manufactory, Incubation Engine, refineries...)
// can't be ordered from this tile right now, or undefined when it can.
//
// On a support tile the only local blocker is a structure already standing
// there. On the town tile itself the building never goes on the town: the town
// screen's Place picks an open support plot (client-hud-v2-town-build-target.ts)
// and the server does the same (resolveTownSupportTarget in apps/simulation/src/
// runtime-structure-town-support-target.ts). With no open plot that press used
// to do nothing at all, so the row is disabled here with the reason instead.
import { structureRequiresTownOrSupportTile, type BuildableStructureType } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { townBuildPlots } from "../client-hud-v2/client-hud-v2-town-plots.js";
import { structureTypeForTileAction } from "../client-tile-action-support/client-build-action-dispatch.js";
import { openTownPlots, plotRefusalFor, type PlotRefusal } from "../client-town-plot-targets/client-town-plot-targets.js";
import { pendingSlotUse, slotFitAfterPending } from "./client-resource-slot-pending.js";

export const TOWN_PLOT_NEEDS_GARRISON_REASON = "Garrison a tile next to this town first";
export const TOWN_PLOTS_TAKEN_REASON = "No open build plot next to this town";
/** Plots are open, but none of them can take this building. */
export const NO_PLOT_TAKES_THIS_REASON = "No open plot can take this";
export const NO_PLOT_RESOURCE_TILES_REASON = "No open plot can take this: all are resource tiles";
export const NO_PLOT_LANDMARK_REASON = "No open plot can take this: all are by an AFC or relic";

type GateState = Pick<ClientState, "tiles" | "me" | "developmentQueue" | "settleProgressByTile" | "autoSettleTargets">;

/** The town tile's reason when none of its support plots can take a building, or undefined when one can. */
export const townTileOpenPlotReason = (state: GateState, town: Tile): string | undefined => {
  // Same in-progress set as the Build plots card: a queued build or garrison already holds its plot.
  const inProgress = new Set([...state.developmentQueue.map((entry) => entry.tileKey), ...state.settleProgressByTile.keys(), ...state.autoSettleTargets]);
  const plots = townBuildPlots(state.tiles, town, state.me, inProgress);
  // No known ground around the town (not loaded yet): leave it to the server rather than guess.
  if (!plots || plots.length === 0 || plots.some((plot) => plot.state === "open")) return undefined;
  return plots.some((plot) => plot.state === "locked") ? TOWN_PLOT_NEEDS_GARRISON_REASON : TOWN_PLOTS_TAKEN_REASON;
};

export const supportPlacementBlockedReason = (
  state: GateState,
  tile: Tile,
  townBuildSource: Tile | undefined,
  hasBlockingStructure: boolean
): string | undefined => {
  if (!townBuildSource) return undefined;
  if (townBuildSource !== tile) return hasBlockingStructure ? "Tile already has structure" : undefined;
  return townTileOpenPlotReason(state, tile);
};

/** The structure a town-tile build row puts on a support plot (the town screen's Place picks the plot), if it does. */
export const plotPlacedBuildType = (action: TileActionDef): BuildableStructureType | undefined => {
  if (!action.id.startsWith("build_")) return undefined;
  const type = structureTypeForTileAction(action.id);
  return type && structureRequiresTownOrSupportTile(type) ? type : undefined;
};

/** Why no open plot takes `type`: the one shared reason when there is one, else the general line. */
const noPlotTakesReason = (refusals: ReadonlySet<PlotRefusal | "busy">): string =>
  refusals.size === 1 && refusals.has("resource_tile") ? NO_PLOT_RESOURCE_TILES_REASON
    : refusals.size === 1 && refusals.has("landmark") ? NO_PLOT_LANDMARK_REASON
      : NO_PLOT_TAKES_THIS_REASON;

/**
 * The town tile's plot-placed build rows, each disabled unless an open plot can take that very building now (the
 * same placement test the town screen's Place runs, townPlotTakesType) and the free resource slots still cover one
 * after the builds already queued or sent (slotFitAfterPending, which the batch count uses too). Cheap: one walk of
 * the ring, then a footprint and placement check per open plot; no plot's tile menu is built.
 */
export const gateTownPlotBuilds = (state: GateState & ClientState, tile: Tile, actions: TileActionDef[]): TileActionDef[] => {
  if (!tile.town || tile.town.populationTier === "SETTLEMENT" || tile.ownershipState !== "SETTLED" || tile.ownerId !== state.me) return actions;
  if (!actions.some((action) => !action.disabled && plotPlacedBuildType(action))) return actions;
  const inProgress = new Set([...state.developmentQueue.map((entry) => entry.tileKey), ...state.settleProgressByTile.keys(), ...state.autoSettleTargets]);
  const plots = townBuildPlots(state.tiles, tile, state.me, inProgress);
  // No known ground around the town (not loaded yet): leave it to the server rather than guess.
  if (!plots || plots.length === 0) return actions;
  const noOpenPlot = townTileOpenPlotReason(state, tile);
  const open = noOpenPlot ? [] : openTownPlots(state, tile);
  let pending: ReturnType<typeof pendingSlotUse> | undefined;
  return actions.map((action) => {
    const type = action.disabled ? undefined : plotPlacedBuildType(action);
    if (!type) return action;
    let reason = noOpenPlot;
    if (!reason) {
      const refusals = new Set<PlotRefusal | "busy">();
      const taken = open.some((plot) => {
        const refusal = plotRefusalFor(state, plot, type);
        if (refusal) refusals.add(refusal);
        return !refusal;
      });
      if (!taken) reason = noPlotTakesReason(open.length > 0 ? refusals : new Set(["busy"]));
    }
    if (!reason) reason = slotFitAfterPending(state, type, (pending ??= pendingSlotUse(state))).reason;
    return reason ? { ...action, disabled: true, disabledReason: reason } : action;
  });
};
