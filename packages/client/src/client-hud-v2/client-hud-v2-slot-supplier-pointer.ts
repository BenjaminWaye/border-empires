// A build greyed with "Need a free CRYSTAL slot" (an Aether Tower, ...) names the building that supplies one:
// an Aether Condenser, or an Umbrite or Titanium Works, in the player's nearest town with a free plot. Fast playtest
// run 9, pt-techtree: they bought three Aether unlocks and scouted for a Crystal vein, then found the Condenser by
// accident. Same link as the Farm Plot's (client-hud-v2-farm-plot-pointer.ts), whose town rule it shares. Unlike
// that one it stays while the player is short of manpower: knowing what to save for is the point, and the town
// screen says what is missing. No link while one is queued or building, or for a Works the player already has
// (only Condensers stack).

import { structureDisplayName, structureStacksPerTown, SYNTHESIZER_FAMILY_RESOURCE, TECH_REQUIREMENTS_BY_STRUCTURE, type SlotResource } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { TileActionDef } from "../client-types.js";
import { hasBuildTech } from "../client-afc-module-access/client-afc-module-access.js";
import { firstOpenTech } from "./client-hud-v2-first-open-tech.js";
import { farmPlotPointerState, farmPlotPointerTown } from "./client-hud-v2-farm-plot-pointer.js";

type Supplier = { type: "AETHER_CONDENSER" | "TITANIUM_WORKS" | "UMBRITE_WORKS"; actionId: TileActionDef["id"] };
export type SlotSupplierPointer = { x: number; y: number; actionId: TileActionDef["id"]; label: string };

const SUPPLIERS: Partial<Record<SlotResource, Supplier>> = {
  CRYSTAL: { type: "AETHER_CONDENSER", actionId: "build_aether_condenser" },
  TITANIUM: { type: "TITANIUM_WORKS", actionId: "build_titanium_works" },
  UMBRITE: { type: "UMBRITE_WORKS", actionId: "build_umbrite_works" }
};
const SLOT_REASON = /^Need (?:a|\d+) free (CRYSTAL|TITANIUM|UMBRITE) slots?\b/;

let cache: { key: string; blocked: ReadonlySet<SlotResource> } | undefined;

/** The resources whose supplier is on its way, or already stands and can't be doubled; cached per tiles/queue revision. */
const blockedSuppliers = (state: ClientState): ReadonlySet<SlotResource> => {
  const key = `${state.me}|${state.tilesRevision}|${state.developmentQueue.length}`;
  if (cache?.key === key) return cache.blocked;
  const blocked = new Set<SlotResource>();
  const resourceOf = (type: string): SlotResource | undefined => SYNTHESIZER_FAMILY_RESOURCE[type as keyof typeof SYNTHESIZER_FAMILY_RESOURCE];
  for (const tile of state.tiles.values()) {
    const built = tile.economicStructure;
    const resource = built?.ownerId === state.me ? resourceOf(built.type) : undefined;
    if (built && resource && (built.status === "under_construction" || !structureStacksPerTown(built.type))) blocked.add(resource);
  }
  for (const entry of state.developmentQueue) {
    const resource = entry.kind === "BUILD" && entry.payload.type === "BUILD_STRUCTURE" ? resourceOf(entry.payload.structureType) : undefined;
    if (resource) blocked.add(resource);
  }
  cache = { key, blocked };
  return blocked;
};

/**
 * A row short of a slot whose supplier is not researched: the Manifest that leads to it, first one first. "Need a free
 * UMBRITE slot" said nothing of where a slot comes from (fast playtest run 12, pt-predator).
 */
export const slotSupplierManifestFor = (disabledReason: string | undefined): { techId: string; label: string } | undefined => {
  const resource = SLOT_REASON.exec(disabledReason?.trim() ?? "")?.[1] as SlotResource | undefined;
  const supplier = resource && SUPPLIERS[resource];
  const state = farmPlotPointerState();
  const tech = supplier && TECH_REQUIREMENTS_BY_STRUCTURE[supplier.type];
  if (!supplier || !state || !tech || hasBuildTech(state, tech)) return undefined;
  const first = firstOpenTech(tech, state.techIds, state.techCatalog);
  return first && { techId: first.techId, label: `${structureDisplayName(supplier.type)}: ${first.techName}${first.of > 1 ? ` (1 of ${first.of})` : ""}` };
};

/** Where a row greyed with `disabledReason` should point; undefined unless a building the player has researched supplies that slot. */
export const slotSupplierPointerFor = (disabledReason: string | undefined): SlotSupplierPointer | undefined => {
  const resource = SLOT_REASON.exec(disabledReason?.trim() ?? "")?.[1] as SlotResource | undefined;
  const supplier = resource && SUPPLIERS[resource];
  const state = farmPlotPointerState();
  if (!resource || !supplier || !state) return undefined;
  const tech = TECH_REQUIREMENTS_BY_STRUCTURE[supplier.type];
  if ((tech && !hasBuildTech(state, tech)) || blockedSuppliers(state).has(resource)) return undefined;
  const town = farmPlotPointerTown(state);
  return town ? { x: town.x, y: town.y, actionId: supplier.actionId, label: `${structureDisplayName(supplier.type)}${town.name ? ` in ${town.name}` : ""}` } : undefined;
};

export const slotSupplierPointerAttrs = (at: SlotSupplierPointer): string => ` data-hud-v2-supplier-x="${at.x}" data-hud-v2-supplier-y="${at.y}" data-hud-v2-supplier="${at.actionId}"`;

/** A pointer's tap: `go` to its town with the building picked. True when `target` was one. */
export const slotSupplierPointerClick = (target: Element, go: (x: number, y: number, actionId: TileActionDef["id"]) => void): boolean => {
  const el = target.closest<HTMLElement>("[data-hud-v2-supplier]");
  if (!el) return false;
  const x = Number(el.dataset.hudV2SupplierX);
  const y = Number(el.dataset.hudV2SupplierY);
  if (Number.isFinite(x) && Number.isFinite(y)) go(x, y, el.dataset.hudV2Supplier as TileActionDef["id"]);
  return true;
};
