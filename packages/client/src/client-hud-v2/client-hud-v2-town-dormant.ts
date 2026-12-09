// Why a building gives nothing, said on the building and on its town's screen (playtest Run 6, day 6: the
// Colonial Charter's Incubation Engines landed dormant and only the top bar's "-5 short" said so). The only
// dormancy reason in the rules is an upkeep slot the empire can't fill: each structure holds slots of FOOD,
// TITANIUM, CRYSTAL or UMBRITE (structureSlotRequirements, packages/shared/src/structure-slots), and the
// simulation lists the ones left without a slot in PLAYER_UPDATE's dormantStructures ("x,y:field").
import { structureDisplayName, type SlotResource } from "@border-empires/shared";
import { assignedTownForSupportTile } from "../client-support-structures/client-support-structures.js";
import type { Tile } from "../client-types.js";

const SLOT_RESOURCE_NAME: Record<SlotResource, string> = { FOOD: "Food", TITANIUM: "Titanium", CRYSTAL: "Crystal", UMBRITE: "Umbrite" };

/**
 * "a Food slot", "a Titanium / Crystal slot": the free upkeep slot the building is short of. A slot, not the
 * stockpile: "needs Food" read as a shortage of stored Food, when the fix is another Farm or Fish tile.
 */
export const dormancyNeeds = (resources: readonly SlotResource[]): string => `a ${resources.map((r) => SLOT_RESOURCE_NAME[r]).join(" / ")} slot`;

/** "Needs a Food slot", "Needs a Titanium / Crystal slot". */
export const dormancyReason = (resources: readonly SlotResource[]): string => `Needs ${dormancyNeeds(resources)}`;

export type TownDormantRow = { key: string; name: string; reason: string };

const structureTypeFor = (tile: Tile, field: string): string | undefined => {
  if (field === "economicStructure") return tile.economicStructure?.type;
  if (field === "fort") return tile.fort ? tile.fort.variant ?? "FORT" : undefined;
  if (field === "siegeBattery") return tile.siegeBattery ? tile.siegeBattery.variant ?? "SIEGE_BATTERY" : undefined;
  if (field === "observatory") return tile.observatory ? "OBSERVATORY" : undefined;
  return undefined;
};

/** This town's own dormant buildings: on the town tile or on a support tile that belongs to it. */
export const townDormantRows = (
  state: { me: string; tiles: ReadonlyMap<string, Tile>; dormantStructures: ReadonlyArray<{ key: string; resources: SlotResource[] }> },
  town: Tile
): TownDormantRow[] => {
  const rows: TownDormantRow[] = [];
  for (const entry of state.dormantStructures) {
    if (entry.resources.length === 0) continue;
    const [tileKey, field] = entry.key.split(":");
    if (!tileKey || !field) continue;
    const tile = state.tiles.get(tileKey);
    if (!tile || tile.ownerId !== state.me) continue;
    const isTownTile = tile.x === town.x && tile.y === town.y;
    if (!isTownTile) {
      const assigned = assignedTownForSupportTile(state.tiles, tile, state.me);
      if (assigned?.x !== town.x || assigned.y !== town.y) continue;
    }
    const type = structureTypeFor(tile, field);
    if (!type) continue;
    rows.push({ key: tileKey, name: structureDisplayName(type), reason: dormancyReason(entry.resources) });
  }
  return rows;
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The town screen's "Dormant" list; empty when nothing in the town is dormant. */
export const townDormantHtml = (rows: readonly TownDormantRow[]): string =>
  rows.length === 0
    ? ""
    : `<div class="v2t-h">Dormant</div><div class="v2t-built-list">${rows.map((row) => `<div class="v2t-built"><span><span class="v2t-built-name">${esc(row.name)}</span><span class="v2t-built-mods"><span class="v2t-mod-negative">${esc(row.reason)}</span></span></span></div>`).join("")}</div>`;
