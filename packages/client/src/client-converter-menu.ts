import { converterModeOf } from "@border-empires/shared";
import { economicStructureName } from "./client-map-display.js";
import type { Tile, TileActionDef } from "./client-types.js";

// Converter menu logic extracted out of client-tile-action-logic.ts and
// client-tile-menu-view.ts so those oversized files stay net-smaller
// (500-line budget, AGENTS.md). All converter-facing menu entries, detail
// text, and mode status lines live here.

export const isConverterStructureType = (type: NonNullable<Tile["economicStructure"]>["type"]): boolean =>
  type === "UMBRITE_WORKS" ||
  type === "HIGH_YIELD_UMBRITE_WORKS" ||
  type === "TITANIUM_WORKS" ||
  type === "HIGH_YIELD_TITANIUM_WORKS" ||
  type === "AETHER_CONDENSER" ||
  type === "HIGH_YIELD_AETHER_CONDENSER";

export type ConverterMenuDeps = {
  buildDetailTextForAction: (actionId: string, tile: Tile) => string | undefined;
  formatCooldownShort: (ms: number) => string;
  tileActionAvailability: (
    enabled: boolean,
    reason: string,
    cost?: string
  ) => Pick<TileActionDef, "disabled" | "disabledReason" | "cost">;
};

export const converterStructureMenuEntries = (tile: Tile, deps: ConverterMenuDeps): TileActionDef[] => {
  const out: TileActionDef[] = [];
  if (!tile.economicStructure) return out;
  const downtimeRemainingMs = Math.max(0, (tile.economicStructure.disabledUntil ?? 0) - Date.now());
  const isConverter = isConverterStructureType(tile.economicStructure.type);
  if (tile.economicStructure.status === "active") {
    out.push({
      id: "disable_converter_structure" as TileActionDef["id"],
      label: `Disable ${economicStructureName(tile.economicStructure.type)}`,
      detail: deps.buildDetailTextForAction("disable_converter_structure", tile)
    });
  } else if (tile.economicStructure.status === "inactive") {
    const tileNotSettled = tile.ownershipState === "FRONTIER";
    out.push({
      id: "enable_converter_structure" as TileActionDef["id"],
      label: `Enable ${economicStructureName(tile.economicStructure.type)}`,
      detail: deps.buildDetailTextForAction("enable_converter_structure", tile),
      ...deps.tileActionAvailability(
        downtimeRemainingMs <= 0 && !tileNotSettled,
        tileNotSettled
          ? "Tile is not garrisoned"
          : downtimeRemainingMs > 0
            ? `Recovering for ${Math.ceil(downtimeRemainingMs / 3600000)}h`
            : "Needs enough coin for one upkeep tick",
        isConverter ? "Pays one upkeep tick immediately" : "Resource slots and bonuses resume"
      )
    });
  }
  if (isConverter) {
    const currentMode = converterModeOf(tile.economicStructure);
    const lockRemainingMs = Math.max(0, (tile.economicStructure.modeLockedUntil ?? 0) - Date.now());
    const flipLabel = currentMode === "SYNTHESIZE" ? "Switch to Sell Off mode" : "Switch to Refine mode";
    out.push({
      id: "set_converter_structure_mode" as TileActionDef["id"],
      label: flipLabel,
      detail: deps.buildDetailTextForAction("set_converter_structure_mode", tile),
      ...deps.tileActionAvailability(
        lockRemainingMs <= 0,
        lockRemainingMs > 0 ? `Cooldown ${deps.formatCooldownShort(lockRemainingMs)}` : "Ready",
        `${currentMode === "SYNTHESIZE" ? "Refine" : "Sell Off"} → ${currentMode === "SYNTHESIZE" ? "Sell Off" : "Refine"}`
      )
    });
  }
  return out;
};

export const converterStructureDetailText = (actionId: string, tile: Tile): string | undefined => {
  if (actionId === "upgrade_umbrite_works")
    return "No extra slot. 45 coin/day in Refine, +20% coin when selling off.";
  if (actionId === "upgrade_titanium_works")
    return "No extra slot. 45 coin/day in Refine, +20% coin when selling off.";
  if (actionId === "upgrade_aether_condenser")
    return "No extra slot. 60 coin/day.";
  if (actionId === "enable_converter_structure")
    return "Turns on: uses slots and upkeep.";
  if (actionId === "disable_converter_structure")
    return "Turns off: no slots, no upkeep, no bonus.";
  if (actionId === "set_converter_structure_mode") {
    const currentMode = converterModeOf(tile.economicStructure);
    return currentMode === "SYNTHESIZE"
      ? "You earn coin each day, but lose the slot. 60-minute cooldown."
      : "Costs coin each day, gives the slot. 60-minute cooldown.";
  }
  return undefined;
};

