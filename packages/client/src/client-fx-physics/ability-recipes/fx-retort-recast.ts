import { fxHex, type FxScript } from "../fx-script.js";
import { fxArcaneBurst } from "./fx-arcane-burst.js";

// Matterwright Retort recast of a resource tile (retortRecastFxQueue); tinted by the new resource.
// Placeholder: the generic arcane burst until this ability gets a bespoke physics recipe.
export type RetortTargetResource = "FARM" | "UMBRITE" | "TITANIUM" | "GEMS";
const TINT: Readonly<Record<RetortTargetResource, string>> = { FARM: "#9be36b", UMBRITE: "#9b6bff", TITANIUM: "#cfd8e3", GEMS: "#5fe0ff" };
export const retortRecastFx = (targetResource: RetortTargetResource): FxScript => fxArcaneBurst(fxHex(TINT[targetResource]));
