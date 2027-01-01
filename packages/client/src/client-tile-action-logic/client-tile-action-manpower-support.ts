// Support-tile build rows (Ancillary Depot, Vivarium, Hydroworks, Ministry Hall) --
// extracted from client-tile-action-logic.ts (over the 500-line file-size
// limit) so adding a row there does not grow that file.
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

type ManpowerSupportType = "ANCILLARY_DEPOT" | "VIVARIUM" | "HYDROWORKS" | "MINISTRY_HALL";
/** The tile-action file's chainedBuildAvailability closure (settle-first cost, reach and manpower gates). */
export type ChainedBuildAvailability = (structureType: ManpowerSupportType, eligible: boolean, ineligible: string, cost: string) => [boolean, string, string];

const ROWS: readonly { type: ManpowerSupportType; id: "build_ancillary_depot" | "build_vivarium" | "build_hydroworks" | "build_ministry_hall"; label: string; techId: string; techName: string; onePerTown?: "HYDROWORKS" | "MINISTRY_HALL" }[] = [
  {
    type: "ANCILLARY_DEPOT", id: "build_ancillary_depot", label: "Build Ancillary Depot", techId: "organized-supply", techName: "Reserve Custody Cadre"
  },
  {
    type: "MINISTRY_HALL", id: "build_ministry_hall", label: "Build Ministry Hall", techId: "civil-service", techName: "Bureaucratic Reform", onePerTown: "MINISTRY_HALL"
  },
  {
    type: "HYDROWORKS", id: "build_hydroworks", label: "Build Hydroworks", techId: "irrigation", techName: "Hydroworks Engineering Crew", onePerTown: "HYDROWORKS"
  },
  {
    type: "VIVARIUM", id: "build_vivarium", label: "Build Vivarium", techId: "census-records", techName: "Census Office"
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
  supportBlockedReason: string | undefined,
  townBuildSource: Tile | undefined
): TileActionDef[] => {
  const out: TileActionDef[] = [];
  for (const row of ROWS) {
    if (!buildShowsOnTile(row.type, tile, supportedTownCount, supportedDockCount)) continue;
    const researched = hasBuildTech(state, row.techId);
    const taken = row.onePerTown && townBuildSource && deps.townHasSupportStructure(townBuildSource, row.onePerTown) ? `Nearby town already has ${row.label.replace("Build ", "")}` : undefined;
    const blocked = supportBlockedReason ?? taken ?? (tile.siegeBattery || tile.observatory ? "Tile already has structure" : undefined);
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
          `${deps.structureCostText(row.type)} • ${buildTimeLabel(economicBuildMsForState(state, row.type))}${upkeepSuffixFor(row.type)}`
        )
      )
    });
  }
  return out;
};
