// Why a support-ring building (Manufactory, Incubation Engine, refineries...)
// can't be ordered from this tile right now, or undefined when it can.
//
// On a support tile the only local blocker is a structure already standing
// there. On the town tile itself the building never goes on the town: the town
// screen's Place picks an open support plot (client-hud-v2-town-build-target.ts)
// and the server does the same (resolveTownSupportTarget in apps/simulation/src/
// runtime-structure-town-support-target.ts). With no open plot that press used
// to do nothing at all, so the row is disabled here with the reason instead.
import { structureRequiresTownOrSupportTile, type BuildableStructureType, type SlotStructureType } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { townBuildPlots } from "../client-hud-v2/client-hud-v2-town-plots.js";
import { structureTypeForTileAction } from "../client-tile-action-support/client-build-action-dispatch.js";
import { openTownPlots, plotRefusalFor } from "../client-town-plot-targets/client-town-plot-targets.js";
import { pendingSlotUse, slotFitAfterPending, type PendingSlotUse } from "./client-resource-slot-pending.js";

export const TOWN_PLOT_NEEDS_GARRISON_REASON = "Garrison a tile next to this town first";
export const TOWN_PLOTS_TAKEN_REASON = "No open build plot next to this town";
/** Every plot is taken and at least one holds a finished building the player can remove. */
export const TOWN_PLOTS_FULL_REASON = "Plots full. Remove a building first";
/** Plots are open, but none of them can take this building. */
export const NO_PLOT_TAKES_THIS_REASON = "No open plot can take this";
export const NO_PLOT_RESOURCE_TILES_REASON = "No open plot can take this: all are resource tiles";

type GateState = Pick<ClientState, "tiles" | "me" | "developmentQueue" | "settleProgressByTile" | "autoSettleTargets">;

const plotStructure = (tile: Tile | undefined): { status?: string } | undefined =>
  tile?.economicStructure ?? tile?.observatory ?? tile?.siegeBattery;

/**
 * Whether removing a building is the way to free one of these plots (playtest Run 7: players with full towns never
 * learned they could). Not while a removal is queued or running, since a plot is already on its way, and not when
 * the plots only hold builds in progress or the AFC.
 */
const removalWouldFreePlot = (state: GateState, plotKeys: readonly string[]): boolean => {
  const queuedRemovals = new Set(state.developmentQueue.flatMap((entry) => (entry.kind === "BUILD" && entry.payload.type === "REMOVE_STRUCTURE" ? [entry.tileKey] : [])));
  let removable = false;
  for (const key of plotKeys) {
    const tile = state.tiles.get(key);
    const structure = plotStructure(tile);
    if (!tile || !structure) continue;
    if (structure.status === "removing" || tile.optimisticPending === "structure_remove" || queuedRemovals.has(key)) return false;
    if (tile.ownershipState === "SETTLED" && !tile.optimisticPending && structure.status !== "under_construction") removable = true;
  }
  return removable;
};

/** The town tile's reason when none of its support plots can take a building, or undefined when one can. */
export const townTileOpenPlotReason = (state: GateState, town: Tile): string | undefined => {
  // Same in-progress set as the Build plots card: a queued build or garrison already holds its plot.
  const inProgress = new Set([...state.developmentQueue.map((entry) => entry.tileKey), ...state.settleProgressByTile.keys(), ...state.autoSettleTargets]);
  const plots = townBuildPlots(state.tiles, town, state.me, inProgress);
  // No known ground around the town (not loaded yet): leave it to the server rather than guess.
  if (!plots || plots.length === 0 || plots.some((plot) => plot.state === "open")) return undefined;
  if (plots.some((plot) => plot.state === "locked")) return TOWN_PLOT_NEEDS_GARRISON_REASON;
  return removalWouldFreePlot(state, plots.map((plot) => plot.key)) ? TOWN_PLOTS_FULL_REASON : TOWN_PLOTS_TAKEN_REASON;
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

/** The structure `tile` already holds that a build there would replace in place, for the slot netting. */
const plotCurrentType = (tile: Tile): SlotStructureType | undefined => tile.economicStructure?.type as SlotStructureType | undefined;

/**
 * Plot-placed build rows, each disabled unless the free resource slots still cover one after the builds already
 * queued (slotFitAfterPending, which the batch count uses too). On a town tile each row also needs an open plot
 * that can take that very building now (the placement test the town screen's Place runs, townPlotTakesType).
 * Rows offered on a plot itself get the same slot check, so the town and the plot never disagree. Cheap: one
 * walk of the ring, then a placement check per open plot; no plot's tile menu is built.
 */
export const gateTownPlotBuilds = (state: GateState & ClientState, tile: Tile, actions: TileActionDef[]): TileActionDef[] => {
  if (tile.ownershipState !== "SETTLED" || tile.ownerId !== state.me) return actions;
  if (!actions.some((action) => !action.disabled && plotPlacedBuildType(action))) return actions;
  let pending: PendingSlotUse | undefined;
  const slotReason = (type: BuildableStructureType, current?: SlotStructureType): string | undefined =>
    slotFitAfterPending(state, type as SlotStructureType, (pending ??= pendingSlotUse(state)), current, current ? tile : undefined).reason;
  if (!tile.town) {
    return actions.map((action) => {
      const type = action.disabled ? undefined : plotPlacedBuildType(action);
      const reason = type && slotReason(type, plotCurrentType(tile));
      return reason ? { ...action, disabled: true, disabledReason: reason } : action;
    });
  }
  if (tile.town.populationTier === "SETTLEMENT") return actions;
  const inProgress = new Set([...state.developmentQueue.map((entry) => entry.tileKey), ...state.settleProgressByTile.keys(), ...state.autoSettleTargets]);
  const plots = townBuildPlots(state.tiles, tile, state.me, inProgress);
  // No known ground around the town (not loaded yet): leave it to the server rather than guess.
  if (!plots || plots.length === 0) return actions;
  const noOpenPlot = townTileOpenPlotReason(state, tile);
  const open = noOpenPlot ? [] : openTownPlots(state, tile);
  return actions.map((action) => {
    const type = action.disabled ? undefined : plotPlacedBuildType(action);
    if (!type) return action;
    let reason = noOpenPlot;
    // Open plots are never in an AFC or relic footprint (townPlotOpen), so a refusal is a resource tile.
    if (!reason && !open.some((plot) => !plotRefusalFor(plot, type))) reason = open.length > 0 ? NO_PLOT_RESOURCE_TILES_REASON : NO_PLOT_TAKES_THIS_REASON;
    if (!reason) reason = slotReason(type);
    return reason ? { ...action, disabled: true, disabledReason: reason } : action;
  });
};
