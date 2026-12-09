// What a Manifest's buildings need that you can't spare yet: for each structure
// it unlocks that takes resource slots, the build gate's own reason
// (missingResourceSlotReason: slot requirements, the Observatory's rising
// Crystal cost and waivers such as Fortification Patterns' free Fort slots).
// Playtest Run 6: the Titanium Forge Module was picked for its Fort with no
// hint that a Fort needs a free Titanium slot.

import { structureSlotRequirements, type SlotStructureType } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { missingResourceSlotReason } from "../client-tile-action-logic/client-resource-slot-gate.js";
import { STRUCTURE_DISPLAY_NAMES, type StructureInfoKey } from "../client-map-display.js";
import { relatedStructureTypesForTech } from "../client-tech-detail-ui/client-tech-structure-unlocks.js";
import type { TechInfo } from "../client-types.js";

export type ManifestSlotNeed = { readonly structure: StructureInfoKey; readonly text: string };

/** "Fort: Need a free TITANIUM slot" for each unlocked structure whose slots you lack; empty when you could build them all. */
export const manifestSlotNeeds = (
  tech: Pick<TechInfo, "effects">,
  missingSlotReason: (type: SlotStructureType) => string | undefined
): ManifestSlotNeed[] =>
  relatedStructureTypesForTech(tech).flatMap((structure) => {
    const type = structure as SlotStructureType;
    if (structureSlotRequirements(type).length === 0) return [];
    const reason = missingSlotReason(type);
    return reason ? [{ structure, text: `${STRUCTURE_DISPLAY_NAMES[structure] ?? structure}: ${reason}` }] : [];
  });

/** {@link manifestSlotNeeds} against the live build gate. */
export const clientManifestSlotNeeds = (state: ClientState) => (tech: Pick<TechInfo, "effects">): ManifestSlotNeed[] =>
  manifestSlotNeeds(tech, (type) => missingResourceSlotReason(state, type));
