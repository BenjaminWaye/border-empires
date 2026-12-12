import { fxHex, type FxScript } from "../fx-script.js";
import { fxArcaneBurst } from "./fx-arcane-burst.js";

// Aegis Lock cast (aegisLockFxQueue).
// Placeholder: the generic arcane burst until this ability gets a bespoke physics recipe.
export const AEGIS_LOCK_FX: FxScript = fxArcaneBurst(fxHex("#7fb8ff"));
