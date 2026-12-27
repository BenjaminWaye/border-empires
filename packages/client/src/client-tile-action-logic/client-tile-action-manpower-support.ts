// Manpower-branch support-tile build rows (Ancillary Depot, Vivarium) --
// extracted from client-tile-action-logic.ts (over the 500-line file-size
// limit) so adding a row there does not grow that file.
import { ANCILLARY_DEPOT_BASE_CAP_SHARE_LATTICE, ANCILLARY_DEPOT_MANPOWER_CAP_BONUS, VIVARIUM_BIOTA_SLOTS } from "@border-empires/shared";
import { economicBuildMsForState } from "../client-build-speed/client-build-speed.js";
import { buildTimeLabel } from "../client-relay-beacon-build-time/client-relay-beacon-build-time.js";
import { upkeepSuffixFor } from "../client-structure-upkeep-text/client-structure-upkeep-text.js";
import type { ClientState } from "../client-state/client-state.js";
import { hasBuildTech } from "../client-afc-module-access/client-afc-module-access.js";
import { buildShowsOnTile } from "../client-tile-action-support/client-tile-action-support.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { tileActionAvailability } from "./client-tile-action-availability.js";
import type { TileActionLogicDeps } from "./client-tile-action-logic.js";
import { hasFreeResourceSlots, missingResourceSlotReason } from "./client-resource-slot-gate.js";

export const GARRISONS_FIRST_NOTE = "garrisons this tile first";
export const frontierBuildDetailSuffix = (tile: Tile): string =>
  tile.ownershipState === "FRONTIER" ? ` • ${GARRISONS_FIRST_NOTE}` : "";

type ManpowerSupportType = "ANCILLARY_DEPOT" | "VIVARIUM";
/** The tile-action file's chainedBuildAvailability closure (settle-first cost, reach and manpower gates). */
export type ChainedBuildAvailability = (structureType: ManpowerSupportType, eligible: boolean, ineligible: string, cost: string) => [boolean, string, string];

const ROWS: readonly { type: ManpowerSupportType; id: "build_ancillary_depot" | "build_vivarium"; label: string; techId: string; techName: string; effect: string }[] = [
  {
    type: "ANCILLARY_DEPOT", id: "build_ancillary_depot", label: "Build Ancillary Depot", techId: "organized-supply", techName: "Reserve Custody Cadre",
    effect: `+${ANCILLARY_DEPOT_MANPOWER_CAP_BONUS} manpower cap plus +10% of this town's terrain-adjusted base capacity • +${Math.round(ANCILLARY_DEPOT_BASE_CAP_SHARE_LATTICE * 100)}% instead when covered by a Reserve Lattice network`
  },
  {
    type: "VIVARIUM", id: "build_vivarium", label: "Build Vivarium", techId: "census-records", techName: "Census Office",
    effect: `covers ${VIVARIUM_BIOTA_SLOTS} of this town's sedative biota ${VIVARIUM_BIOTA_SLOTS === 1 ? "slot" : "slots"}, so it needs one less from biota sites`
  }
];

export const manpowerSupportBuildActions = (
  state: ClientState,
  tile: Tile,
  deps: TileActionLogicDeps,
  chained: ChainedBuildAvailability,
  supportedTownCount: number,
  supportedDockCount: number,
  // supportPlacementBlockedReason: on the town tile, why no support plot can take a building (like the other
  // plot buildings); on a support tile, a structure already standing there.
  supportBlockedReason: string | undefined
): TileActionDef[] => {
  const out: TileActionDef[] = [];
  for (const row of ROWS) {
    if (!buildShowsOnTile(row.type, tile, supportedTownCount, supportedDockCount)) continue;
    const researched = hasBuildTech(state, row.techId);
    const blocked = supportBlockedReason ?? (tile.siegeBattery || tile.observatory ? "Tile already has structure" : undefined);
    out.push({
      id: row.id,
      label: row.label,
      detail: (deps.buildDetailTextForAction(row.id, tile) ?? "") + frontierBuildDetailSuffix(tile),
      ...tileActionAvailability(
        ...chained(
          row.type,
          !blocked && researched && hasFreeResourceSlots(state, row.type),
          blocked
            ? blocked
            : !researched
              ? `Requires ${row.techName}`
              : missingResourceSlotReason(state, row.type) ?? "Unavailable",
          `${deps.structureCostText(row.type)} • ${buildTimeLabel(economicBuildMsForState(state, row.type))} • ${row.effect}${upkeepSuffixFor(row.type)}`
        )
      )
    });
  }
  return out;
};
