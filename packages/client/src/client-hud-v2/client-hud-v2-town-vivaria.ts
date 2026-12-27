// Biota slots a town's Vivaria will cover once the ones being built or queued are done, so the build list's Fix Unruly
// card doesn't ask for them again while they go up.
import { VIVARIUM_BIOTA_SLOTS } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { townBuildPlots } from "./client-hud-v2-town-plots.js";

export const townVivariaComing = (state: Pick<ClientState, "tiles" | "me" | "developmentQueue">, town: Tile): number => {
  const queued = new Set(state.developmentQueue
    .filter((entry) => entry.kind === "BUILD" && entry.payload.type === "BUILD_STRUCTURE" && entry.payload.structureType === "VIVARIUM")
    .map((entry) => entry.tileKey));
  const plots = townBuildPlots(state.tiles, town, state.me, queued) ?? [];
  const coming = plots.filter((plot) => plot.state === "building" && (queued.has(plot.key) || state.tiles.get(plot.key)?.economicStructure?.type === "VIVARIUM"));
  return coming.length * VIVARIUM_BIOTA_SLOTS;
};
