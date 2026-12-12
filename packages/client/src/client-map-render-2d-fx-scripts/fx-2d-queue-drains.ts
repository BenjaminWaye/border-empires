import { abilityFxScript, type AbilityFxCast, type AbilityFxId } from "../client-fx-physics/ability-recipes/ability-fx-scripts.js";
import type { FxScript } from "../client-fx-physics/fx-script.js";

// Which client fx queues the 2D map plays, and with which physics script.
// The true-3D map drains these same queues in client-map-3d-fx-cast-overlays.ts;
// only one renderer runs at a time, so each cast plays exactly once. Before
// this existed the 2D map never drained them: 2D players saw no ability
// effects and the queues grew for the whole session.

type QueuedCast = { readonly x: number; readonly y: number } & AbilityFxCast;

export type FxQueueKey2D =
  | "aetherLanceFxQueue"
  | "surveySweepFxQueue"
  | "siphonFxQueue"
  | "retortRecastFxQueue"
  | "revealEmpireFxQueue"
  | "revealEmpireStatsFxQueue"
  | "sovereignSiegeEngineStrikeFxQueue"
  | "imperialExchangeLevyFxQueue"
  | "aegisLockFxQueue"
  | "astralDockLaunchFxQueue"
  | "unsettleFxQueue";

export const FX_QUEUES_2D: Readonly<Record<FxQueueKey2D, AbilityFxId>> = {
  aetherLanceFxQueue: "aetherLance",
  surveySweepFxQueue: "surveySweep",
  siphonFxQueue: "siphon",
  retortRecastFxQueue: "retortRecast",
  revealEmpireFxQueue: "revealEmpire",
  revealEmpireStatsFxQueue: "revealEmpireStats",
  sovereignSiegeEngineStrikeFxQueue: "sovereignSiegeEngineStrike",
  imperialExchangeLevyFxQueue: "imperialExchangeLevy",
  aegisLockFxQueue: "aegisLock",
  astralDockLaunchFxQueue: "astralDockLaunch",
  unsettleFxQueue: "unsettle"
};

export type FxQueueState2D = { [K in FxQueueKey2D]: QueuedCast[] };

/** Empties every ability fx queue, handing each cast's tile and script to `spawn`. */
export const drainAbilityFxQueues2D = (queues: FxQueueState2D, spawn: (wx: number, wy: number, script: FxScript) => void): void => {
  for (const key of Object.keys(FX_QUEUES_2D) as FxQueueKey2D[]) {
    const id = FX_QUEUES_2D[key];
    for (const cast of queues[key].splice(0)) spawn(cast.x, cast.y, abilityFxScript(id, cast));
  }
};
