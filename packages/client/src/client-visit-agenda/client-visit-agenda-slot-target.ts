// Where the agenda's "development slots are free" row sends the player (client-visit-agenda.ts): a garrisoned
// town with an open build plot (the town screen builds there), else a plot by a town that a Garrison would open.
// With neither, an idle slot has nothing to do and the row is left out.
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { townBuildPlots } from "../client-hud-v2/client-hud-v2-town-plots.js";
import { garrisonableTownPlotsFor } from "../client-town-plot-garrison/client-town-plot-garrison.js";
import type { SlotTarget } from "./client-visit-agenda.js";

export type SlotTargetState = Parameters<typeof garrisonableTownPlotsFor>[0] & Pick<ClientState, "developmentQueue" | "settleProgressByTile" | "autoSettleTargets">;

const townName = (tile: Tile): string => tile.town?.name ?? tile.townName ?? `Town ${tile.x}, ${tile.y}`;

/** `towns`: the player's town tiles. */
export const slotTargetForTowns = (state: SlotTargetState, towns: readonly Tile[]): SlotTarget | undefined => {
  const own = towns.filter((tile) => tile.town && tile.ownerId === state.me && !tile.fogged);
  const inProgress = new Set([...state.developmentQueue.map((entry) => entry.tileKey), ...state.settleProgressByTile.keys(), ...state.autoSettleTargets]);
  for (const town of own) {
    if (town.ownershipState !== "SETTLED") continue;
    if (townBuildPlots(state.tiles, town, state.me, inProgress)?.some((plot) => plot.state === "open")) {
      return { kind: "build", town: townName(town), x: town.x, y: town.y };
    }
  }
  for (const town of own) {
    const plot = garrisonableTownPlotsFor(state, town)[0];
    if (plot) return { kind: "garrison", town: townName(town), x: plot.x, y: plot.y };
  }
  return undefined;
};
