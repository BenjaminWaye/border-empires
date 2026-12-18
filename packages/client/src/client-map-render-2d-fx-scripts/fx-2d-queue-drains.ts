import { abilityFxScript, type AbilityFxCast, type AbilityFxId } from "../client-fx-physics/ability-recipes/ability-fx-scripts.js";
import type { FxScript } from "../client-fx-physics/fx-script.js";
import { siegeFireFxScript, siegeFireSourceFor, type SiegeFireCast } from "../client-fx-physics/siege-fire-recipes/fx-siege-fire.js";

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
  | "sovereignSiegeEngineChargeFxQueue"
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
  sovereignSiegeEngineChargeFxQueue: "sovereignSiegeEngineCharge",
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

/**
 * Empties the siege-structure firing queue (client-siege-bombardment.ts):
 * each cast plays at its battle tile, with the muzzle blast and shell arc
 * starting from the firing structure the shortest way round the wrapped world.
 */
export const drainSiegeFireFxQueue2D = (
  queue: SiegeFireCast[],
  world: { readonly width: number; readonly height: number },
  play: (wx: number, wy: number, script: FxScript) => void
): void => {
  for (const cast of queue.splice(0)) {
    play(cast.x, cast.y, siegeFireFxScript(cast.tier ?? "SIEGE_BATTERY", { source: siegeFireSourceFor(cast, world.width, world.height), view: "2d" }));
  }
};
