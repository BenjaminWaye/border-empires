import { fxHex, type FxScript } from "../fx-script.js";
import { fxArcaneBurst } from "./fx-arcane-burst.js";

// Unsettle landing on a tile (unsettleFxQueue).
// Placeholder: the generic arcane burst until this ability gets a bespoke physics recipe.
export const UNSETTLE_FX: FxScript = fxArcaneBurst(fxHex("#ff9b5c"));
