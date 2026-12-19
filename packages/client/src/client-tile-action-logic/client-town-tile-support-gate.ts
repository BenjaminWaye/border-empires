// Why a support-ring building (Manufactory, Incubation Engine, refineries...)
// can't be ordered from this tile right now, or undefined when it can.
//
// On a support tile the only local blocker is a structure already standing
// there. On the town tile itself the building never goes on the town: the town
// screen's Place picks an open support plot (client-hud-v2-town-build-target.ts)
// and the server does the same (resolveTownSupportTarget in apps/simulation/src/
// runtime-structure-town-support-target.ts). With no open plot that press used
// to do nothing at all, so the row is disabled here with the reason instead.
import { structureRequiresTownOrSupportTile } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { townBuildPlots } from "../client-hud-v2/client-hud-v2-town-plots.js";
import { gateTileConstructionActions } from "../client-afc-recovery/client-afc-recovery-actions.js";
import { structureTypeForTileAction } from "../client-tile-action-support/client-build-action-dispatch.js";
import { townPlotTakesAction, townRingTiles, type PlotActions } from "../client-town-plot-targets/client-town-plot-targets.js";

export const TOWN_PLOT_NEEDS_GARRISON_REASON = "Garrison a tile next to this town first";
export const TOWN_PLOTS_TAKEN_REASON = "No open build plot next to this town";
/** Plots are open, but none of them can take this building (playtest Run 7: Vivarium, Ancillary Depot). */
export const NO_FREE_PLOT_REASON = "No free plot";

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

/** A build row on the town tile that the town screen places on a support plot (Place picks the plot). */
const placedOnPlot = (action: TileActionDef): boolean => {
  if (action.disabled || !action.id.startsWith("build_")) return false;
  const type = structureTypeForTileAction(action.id);
  return Boolean(type && structureRequiresTownOrSupportTile(type));
};

/**
 * The town tile's plot-placed build rows, each disabled unless an open plot can take that very building now:
 * the same test the town screen's Place runs (townPlotTakesAction), so a live row never then fails with
 * "No open build plot". `plotActions` reads a plot's own rows; each plot is read once, and only as far as needed.
 */
export const gateTownPlotBuilds = (
  state: GateState & Pick<ClientState, "afcRecovery">,
  tile: Tile,
  actions: TileActionDef[],
  plotActions: PlotActions
): TileActionDef[] => {
  if (!tile.town || tile.town.populationTier === "SETTLEMENT" || tile.ownershipState !== "SETTLED" || tile.ownerId !== state.me) return actions;
  if (!actions.some(placedOnPlot)) return actions;
  const inProgress = new Set([...state.developmentQueue.map((entry) => entry.tileKey), ...state.settleProgressByTile.keys(), ...state.autoSettleTargets]);
  const plots = townBuildPlots(state.tiles, tile, state.me, inProgress);
  // No known ground around the town (not loaded yet): leave it to the server rather than guess.
  if (!plots || plots.length === 0) return actions;
  const noOpenPlot = townTileOpenPlotReason(state, tile);
  const ring = noOpenPlot ? [] : townRingTiles(state, tile);
  const rowsByPlot = new Map<string, readonly TileActionDef[]>();
  const rowsOf = (plot: Tile): readonly TileActionDef[] => {
    const key = `${plot.x},${plot.y}`;
    let rows = rowsByPlot.get(key);
    if (!rows) {
      rows = gateTileConstructionActions([...plotActions(plot)], state, plot);
      rowsByPlot.set(key, rows);
    }
    return rows;
  };
  return actions.map((action) => {
    if (!placedOnPlot(action)) return action;
    const reason = noOpenPlot ?? (ring.some((plot) => townPlotTakesAction(state, tile, plot, action.id, rowsOf)) ? undefined : NO_FREE_PLOT_REASON);
    return reason ? { ...action, disabled: true, disabledReason: reason } : action;
  });
};
