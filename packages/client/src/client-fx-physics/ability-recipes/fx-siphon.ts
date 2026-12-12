import { fxHex, type FxScript } from "../fx-script.js";
import { fxArcaneBurst } from "./fx-arcane-burst.js";

// Siphon cast on a target tile (siphonFxQueue).
// Placeholder: the generic arcane burst until this ability gets a bespoke physics recipe.
export const SIPHON_FX: FxScript = fxArcaneBurst(fxHex("#ff6d73"));
