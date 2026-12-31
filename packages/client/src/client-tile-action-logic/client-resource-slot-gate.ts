import { fortIsWithinSlotWaiver, SYNTHESIZER_STRUCTURE_TYPES, structureSlotRequirements, observatoryCrystalSlotCostForOwnedCount, type SlotResource, type SlotStructureType, type StructureSlotRequirement } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import type { ClientState } from "../client-state/client-state.js";
import { freeSlotsOf, resourceSlotReasonText } from "./client-resource-slot-reason.js";
import { ownedActiveOrBuildingObservatoryCount } from "../client-tile-action-support/client-tile-action-support.js";

// Resource slots: the real
// build-time affordability gate for FOOD/TITANIUM/CRYSTAL/UMBRITE now that Step 5
// item 4 Slice A retired their build-time stockpile spend server-side
// (hasFreeResourceSlots, runtime-structure-command-handlers.ts). Mirrors
// that gate exactly, including the in-place-upgrade netting
// (currentTileFieldSlotRequirements) and the synthesizer skip (a
// synthesizer PROVIDES a slot, never consumes one, §6.4).
const freeResourceSlotCount = (state: ClientState, resource: SlotResource): number => freeSlotsOf(state.resourceSlots, resource);

const FORT_TYPES: ReadonlySet<string> = new Set(["FORT", "PALISADE", "TITANIUM_BASTION", "THUNDER_BASTION"]);

const ownedFortCount = (state: ClientState): number => {
  let forts = 0;
  for (const tile of state.tiles.values()) if (tile.ownerId === state.me && tile.fort?.ownerId === state.me) forts += 1;
  return forts;
};

/**
 * Builds of the same kind queued ahead of this one (client-resource-slot-pending.ts): each Observatory costs more
 * CRYSTAL than the last and the waivers cover only the first few, so a queued one counts as already owned.
 */
export type SlotBuildsAhead = { observatories?: number; forts?: number };

const slotWaiverCount = (state: Pick<ClientState, "domainCatalog" | "domainIds">, key: string): number =>
  Math.max(0, ...state.domainCatalog.filter(item => state.domainIds.includes(item.id)).map(item => typeof item.effects?.[key] === "number" ? item.effects[key] : 0));

/** How many first Aether Towers need no CRYSTAL slot (Starter Resonance Cell). */
export const freeCrystalTowers = (state: Pick<ClientState, "domainCatalog" | "domainIds">): number => slotWaiverCount(state, "observatoryCrystalSlotWaiverCount");

export const additionalResourceSlotRequirements = (
  state: ClientState,
  type: SlotStructureType,
  currentType?: SlotStructureType,
  target?: Tile,
  ahead: SlotBuildsAhead = {}
): StructureSlotRequirement[] => {
  if (SYNTHESIZER_STRUCTURE_TYPES.includes(type as (typeof SYNTHESIZER_STRUCTURE_TYPES)[number])) return [];
  const observatories = type === "OBSERVATORY" ? ownedActiveOrBuildingObservatoryCount(state) + (ahead.observatories ?? 0) : 0;
  const newRequirements =
    type === "OBSERVATORY"
      ? [{ resource: "CRYSTAL" as const, count: observatoryCrystalSlotCostForOwnedCount(observatories) }]
      : structureSlotRequirements(type);
  const effect = (key: string): number => slotWaiverCount(state, key);
  // Fort waiver only: counting owned forts walks every known tile, so it runs only for a fort with a waiver to
  // spend (it used to run on every slot check, including each building row of every tile menu).
  const fortWaiver = (): boolean => {
    const waiverCount = effect("fortTitaniumSlotWaiverCount");
    if (waiverCount <= 0) return false;
    if (!currentType && ownedFortCount(state) + (ahead.forts ?? 0) < waiverCount) return true;
    return Boolean(target && fortIsWithinSlotWaiver(target, state.tiles.values(), state.me, waiverCount));
  };
  const waived = newRequirements.filter(req => !(
    (req.resource === "CRYSTAL" && type === "OBSERVATORY" && observatories < freeCrystalTowers(state)) ||
    (req.resource === "TITANIUM" && FORT_TYPES.has(type) && fortWaiver())
  ));
  if (!currentType) return waived;
  const currentByResource = new Map(structureSlotRequirements(currentType).map((r) => [r.resource, r.count]));
  return waived
    .map((r) => ({ resource: r.resource, count: r.count - (currentByResource.get(r.resource) ?? 0) }))
    .filter((r) => r.count > 0);
};

export const hasFreeResourceSlots = (state: ClientState, type: SlotStructureType, currentType?: SlotStructureType, target?: Tile): boolean =>
  additionalResourceSlotRequirements(state, type, currentType, target).every((r) => freeResourceSlotCount(state, r.resource) >= r.count);

// First unmet requirement's reason text, or undefined when all are met.
// Names the actual count still required, not just the resource -- a
// requirement of 2+ slots (e.g. SIEGE_TOWER needs 2 free UMBRITE, DREAD_TOWER
// needs 3) previously always read as "Need a free UMBRITE slot" regardless of
// how many were missing, so freeing exactly one slot left the message
// unchanged and looked like a stuck/buggy button instead of "still short one
// more".
export const missingResourceSlotReason = (state: ClientState, type: SlotStructureType, currentType?: SlotStructureType, target?: Tile): string | undefined => {
  const missing = additionalResourceSlotRequirements(state, type, currentType, target).find((r) => freeResourceSlotCount(state, r.resource) < r.count);
  if (!missing) return undefined;
  return resourceSlotReasonText(missing.resource, missing.count, freeResourceSlotCount(state, missing.resource));
};
