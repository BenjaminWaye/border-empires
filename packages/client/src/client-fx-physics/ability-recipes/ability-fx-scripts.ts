import type { FxScript } from "../fx-script.js";
import { AEGIS_LOCK_FX } from "./fx-aegis-lock.js";
import { AETHER_LANCE_FX } from "./fx-aether-lance.js";
import { ASTRAL_DOCK_LAUNCH_FX } from "./fx-astral-dock-launch.js";
import { IMPERIAL_EXCHANGE_LEVY_FX } from "./fx-imperial-exchange-levy.js";
import { retortRecastFx, type RetortTargetResource } from "./fx-retort-recast.js";
import { REVEAL_EMPIRE_FX } from "./fx-reveal-empire.js";
import { REVEAL_EMPIRE_STATS_FX } from "./fx-reveal-empire-stats.js";
import { SIPHON_FX } from "./fx-siphon.js";
import { SOVEREIGN_SIEGE_ENGINE_CHARGE_FX } from "./fx-sovereign-siege-engine-charge.js";
import { SOVEREIGN_SIEGE_ENGINE_STRIKE_FX } from "./fx-sovereign-siege-engine-strike.js";
import { SURVEY_SWEEP_FX } from "./fx-survey-sweep.js";
import { UNSETTLE_FX } from "./fx-unsettle.js";

// One physics script per crystal ability and monument effect, played on top
// of each ability's own 3D layer by client-map-3d-fx-cast-overlays.ts and on
// its own by the 2D map (client-map-render-2d-fx-scripts/fx-2d-queue-drains.ts).
// Each recipe lives in its own file in this folder.

export type AbilityFxId =
  | "aetherLance"
  | "surveySweep"
  | "siphon"
  | "retortRecast"
  | "revealEmpire"
  | "revealEmpireStats"
  | "sovereignSiegeEngineCharge"
  | "sovereignSiegeEngineStrike"
  | "imperialExchangeLevy"
  | "aegisLock"
  | "astralDockLaunch"
  | "unsettle";

export type AbilityFxCast = { readonly targetResource?: RetortTargetResource };

const FIXED: Readonly<Record<Exclude<AbilityFxId, "retortRecast">, FxScript>> = {
  aetherLance: AETHER_LANCE_FX,
  surveySweep: SURVEY_SWEEP_FX,
  siphon: SIPHON_FX,
  revealEmpire: REVEAL_EMPIRE_FX,
  revealEmpireStats: REVEAL_EMPIRE_STATS_FX,
  sovereignSiegeEngineCharge: SOVEREIGN_SIEGE_ENGINE_CHARGE_FX,
  sovereignSiegeEngineStrike: SOVEREIGN_SIEGE_ENGINE_STRIKE_FX,
  imperialExchangeLevy: IMPERIAL_EXCHANGE_LEVY_FX,
  aegisLock: AEGIS_LOCK_FX,
  astralDockLaunch: ASTRAL_DOCK_LAUNCH_FX,
  unsettle: UNSETTLE_FX
};

export const abilityFxScript = (id: AbilityFxId, cast: AbilityFxCast = {}): FxScript =>
  id === "retortRecast" ? retortRecastFx(cast.targetResource ?? "GEMS") : FIXED[id];
