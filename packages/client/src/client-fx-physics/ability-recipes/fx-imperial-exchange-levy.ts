import { fxHex, type FxScript } from "../fx-script.js";
import { fxArcaneBurst } from "./fx-arcane-burst.js";

// Imperial Exchange Levy fired from the monument (imperialExchangeLevyFxQueue).
// Placeholder: the generic arcane burst until this ability gets a bespoke physics recipe.
export const IMPERIAL_EXCHANGE_LEVY_FX: FxScript = fxArcaneBurst(fxHex("#ffd166"));
