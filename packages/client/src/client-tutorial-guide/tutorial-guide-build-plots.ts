// Which of the player's garrisoned towns can take the Manufactory the build chapter asks for: one with an open
// plot beside it (the town screen's Place and the server both put it on an open support plot). With none, the
// step points at a plot to take instead of marking a town whose Build list reads "No open build plot next to
// this town" (first-15 playtest round 3, pt-oldphone: three Farm Plots filled the town's plots, the step stayed
// "★ Recommended" on a disabled row, and the player was stuck).
//
// Only the player's own land and the ground next to it is read.

import { tileKey } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { townBuildPlots } from "../client-hud-v2/client-hud-v2-town-plots.js";
import { townTileOpenPlotReason } from "../client-tile-action-logic/client-town-tile-support-gate.js";

export type GuideBuildPlots = {
  /** Marked towns (nearest home first) with an open plot, or whose plots aren't known yet: the Manufactory can go there. */
  towns: ReadonlyArray<{ x: number; y: number }>;
  /** With no such town: a plot by the nearest town to take, and the button that takes it. */
  claim?: { x: number; y: number; action: "Garrison" | "Expand To" };
};

export type GuideBuildPlotsState = Pick<ClientState, "tiles" | "me" | "developmentQueue" | "settleProgressByTile" | "autoSettleTargets">;

/** A plot by `town` that is not the player's garrisoned land yet: their frontier first (Garrison), else neutral ground. */
const claimablePlot = (state: GuideBuildPlotsState, town: Tile): GuideBuildPlots["claim"] => {
  const inProgress = new Set([...state.developmentQueue.map((entry) => entry.tileKey), ...state.settleProgressByTile.keys(), ...state.autoSettleTargets]);
  let neutral: GuideBuildPlots["claim"];
  for (const plot of townBuildPlots(state.tiles, town, state.me, inProgress) ?? []) {
    if (plot.state !== "locked") continue;
    const tile = state.tiles.get(plot.key);
    if (!tile) continue;
    if (tile.ownerId === state.me) return { x: tile.x, y: tile.y, action: "Garrison" };
    neutral ??= { x: tile.x, y: tile.y, action: "Expand To" };
  }
  return neutral;
};

/** `towns`: the guide's build targets, the player's garrisoned towns nearest home first. */
export const guideBuildPlots = (state: GuideBuildPlotsState, towns: ReadonlyArray<{ x: number; y: number }>): GuideBuildPlots => {
  const open = towns.filter((at) => {
    const town = state.tiles.get(tileKey(at.x, at.y));
    return !town || townTileOpenPlotReason(state, town) === undefined;
  });
  if (open.length > 0 || towns.length === 0) return { towns: open };
  const nearest = state.tiles.get(tileKey(towns[0]!.x, towns[0]!.y));
  const claim = nearest ? claimablePlot(state, nearest) : undefined;
  return { towns: [], ...(claim ? { claim } : {}) };
};
