import { fxHex, type FxScript } from "../fx-script.js";
import { fxArcaneBurst } from "./fx-arcane-burst.js";

// Aether Purge / Aether Lance cast (aetherLanceFxQueue).
// Placeholder: the generic arcane burst until this ability gets a bespoke physics recipe.
export const AETHER_LANCE_FX: FxScript = fxArcaneBurst(fxHex("#7fd8ff"));
