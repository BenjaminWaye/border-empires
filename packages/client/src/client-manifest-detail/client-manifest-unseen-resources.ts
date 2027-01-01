// "No sign of Crystal near your land yet" on a Manifest's card: 70 coin went on Aether Resonance Core with no Crystal
// anywhere near, and the card said only "Need a free CRYSTAL slot" (six-player playtest 2027-01-02, pt-techtree).
// It says only what the player's own map and surveys say: the client never knows where an unrevealed deposit is.
import { structureSlotRequirements, type ProspectSignature, type SlotResource, type SlotStructureType } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { TechInfo } from "../client-types.js";
import { occupationSurveyController, type OccupationSurveyResource } from "../client-occupation-survey.js";
import { hasProspectClueNearTerritory } from "./client-manifest-fit.js";
import type { ManifestSlotNeed } from "./client-manifest-slot-needs.js";

type DepositResource = Exclude<SlotResource, "FOOD">;
type UnseenState = Pick<ClientState, "tiles" | "tilesRevision" | "me" | "resourceSlots">;

const DEPOSITS: ReadonlyArray<{ slot: DepositResource; label: string; tile: OccupationSurveyResource; signature: ProspectSignature }> = [
  { slot: "TITANIUM", label: "Titanium", tile: "TITANIUM", signature: "FERROUS_DUST" },
  { slot: "UMBRITE", label: "Umbrite", tile: "UMBRITE", signature: "BLACKWOOD_CANOPY" },
  { slot: "CRYSTAL", label: "Crystal", tile: "GEMS", signature: "REFRACTIVE_GROUND" }
];

// The scan walks every known tile, and the screen asks on each HUD tick: one answer per tile revision.
let onMapKey = "";
let onMap: ReadonlySet<SlotResource> = new Set();
const resourcesOnMap = (state: UnseenState): ReadonlySet<SlotResource> => {
  const key = `${state.me}:${state.tilesRevision}`;
  if (key === onMapKey) return onMap;
  onMapKey = key;
  const deposits = new Set([...state.tiles.values()].map((tile) => tile.resource));
  onMap = new Set(DEPOSITS.filter((d) => deposits.has(d.tile) || hasProspectClueNearTerritory(state.tiles.values(), state.me, d.signature)).map((d) => d.slot));
  return onMap;
};

/** Resources the player has no slot of, knows no deposit of, and has neither a clue nor a town's survey for. */
export const unseenResources = (state: UnseenState): ReadonlySet<SlotResource> => {
  const seen = resourcesOnMap(state);
  return new Set(DEPOSITS.filter((d) => !seen.has(d.slot) && (state.resourceSlots.supply[d.slot] ?? 0) === 0 && !occupationSurveyController.currentForResource(d.tile)).map((d) => d.slot));
};

/** One line for each of `unseen` that this Manifest reveals or that its buildings lack a slot of. */
export const unseenResourceLines = (tech: Pick<TechInfo, "effects">, slotNeeds: readonly ManifestSlotNeed[], unseen: ReadonlySet<SlotResource>): string[] => {
  const reveals = String(tech.effects?.revealResource ?? "").toUpperCase();
  const wanted = new Set<string>([reveals, ...slotNeeds.flatMap((need) => structureSlotRequirements(need.structure as SlotStructureType).map((r) => r.resource))]);
  return DEPOSITS.filter((d) => wanted.has(d.slot) && unseen.has(d.slot)).map((d) => `No sign of ${d.label} near your land yet`);
};
