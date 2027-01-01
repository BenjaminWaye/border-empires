// What the Manifest screen shows, as one string: the tree is rebuilt only when this changes, not on every HUD tick.
import type { ClientState } from "../client-state/client-state.js";
import { coinShortText } from "./client-hud-v2-next-step.js";
import type { ManifestInput } from "./client-hud-v2-manifest.js";

type Spot = { x: number; y: number } | undefined;
const spotKey = (spot: Spot): string => (spot ? `${spot.x},${spot.y}` : "");

export const manifestScreenKey = (
  state: ClientState,
  view: Pick<ManifestInput, "selectedId" | "closedLanes" | "unseen"> & { pendingId: string; netPerMinute: number; manufactory: Spot; tower: Spot; bodyMode: string }
): string => {
  const nextCost = state.techCatalog.find((t) => !state.techIds.includes(t.id))?.requirements.gold ?? 0;
  return [
    coinShortText(state.gold, nextCost, view.netPerMinute),
    spotKey(view.manufactory),
    spotKey(view.tower),
    view.pendingId,
    state.pendingTechUnlockInDoubt,
    state.techIds.join(","),
    state.techChoices.join(","),
    state.techCatalog.filter((t) => t.requirements.canResearch).length,
    state.techCatalog.length,
    view.selectedId,
    [...view.closedLanes].join(","),
    state.gold >= nextCost,
    nextCost,
    view.bodyMode,
    JSON.stringify(state.resourceSlots.supply),
    JSON.stringify(state.resourceSlots.demand),
    state.domainIds.join(","),
    [...(view.unseen ?? [])].join(",")
  ].join("|");
};
