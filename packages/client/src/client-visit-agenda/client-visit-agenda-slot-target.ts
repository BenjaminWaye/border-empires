// Where the agenda's "development slots are free" row sends the player (client-visit-agenda.ts): a garrisoned
// town with an open build plot and a plot building it can start now (its own build rows, gated on a plot that
// takes them), else a plot by one of your towns that a Garrison would open. With neither the row is left out:
// garrisoning frontier land away from towns is Expand/auto-garrison work, and finding it would mean scanning
// every known tile each time Ahead is rebuilt.
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { townBuildPlots } from "../client-hud-v2/client-hud-v2-town-plots.js";
import { garrisonableTownPlotsFor } from "../client-town-plot-garrison/client-town-plot-garrison.js";
import type { SlotTarget } from "./client-visit-agenda.js";

export type SlotTargetState = Parameters<typeof garrisonableTownPlotsFor>[0] & Pick<ClientState, "developmentQueue" | "settleProgressByTile" | "autoSettleTargets">;

/**
 * canBuildOnPlot builds a town tile's whole gated menu (tens of ms in a large world), so Ahead asks at most this
 * many towns with an open plot each time it is rebuilt (every 5 s at most); past them it falls back to a garrison.
 */
export const MAX_BUILD_CHECKS = 3;

const townName = (tile: Tile): string => tile.town?.name ?? tile.townName ?? `Town ${tile.x}, ${tile.y}`;

/**
 * `towns`: the player's town tiles. `canBuildOnPlot`: whether the town's own build rows offer a plot building now
 * (the town tile's gated menu); asked only of towns with an open plot, in list order, at most MAX_BUILD_CHECKS.
 */
export const slotTargetForTowns = (state: SlotTargetState, towns: readonly Tile[], canBuildOnPlot: (town: Tile) => boolean): SlotTarget | undefined => {
  const own = towns.filter((tile) => tile.town && tile.ownerId === state.me && !tile.fogged);
  const inProgress = new Set([...state.developmentQueue.map((entry) => entry.tileKey), ...state.settleProgressByTile.keys(), ...state.autoSettleTargets]);
  let asked = 0;
  for (const town of own) {
    if (asked >= MAX_BUILD_CHECKS) break;
    if (town.ownershipState !== "SETTLED") continue;
    if (!townBuildPlots(state.tiles, town, state.me, inProgress)?.some((plot) => plot.state === "open")) continue;
    asked += 1;
    if (canBuildOnPlot(town)) return { kind: "build", town: townName(town), x: town.x, y: town.y };
  }
  for (const town of own) {
    const plot = garrisonableTownPlotsFor(state, town)[0];
    if (plot) return { kind: "garrison", town: townName(town), x: plot.x, y: plot.y };
  }
  return undefined;
};
