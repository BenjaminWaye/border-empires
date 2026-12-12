import { fxHex, type FxScript } from "../fx-script.js";
import { fxArcaneBurst } from "./fx-arcane-burst.js";

// Sovereign Siege Engine Strike landing on its target (sovereignSiegeEngineStrikeFxQueue).
// Placeholder: the generic arcane burst until this ability gets a bespoke physics recipe.
export const SOVEREIGN_SIEGE_ENGINE_STRIKE_FX: FxScript = fxArcaneBurst(fxHex("#ff5533"));
