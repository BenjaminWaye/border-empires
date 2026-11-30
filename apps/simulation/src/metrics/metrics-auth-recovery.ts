// Extracted from metrics.ts (which sits at the repo's 500-line file cap) to make
// room for new metrics without growing that file past the cap. Holds the
// spawn-placement counters: auth_recovery respawns, rally-linked spawns and
// which AI House band rule placed a human join.
import type { AiHouseBandPath } from "../spawn-placement/ai-house-band.js";
import type { RespawnMetricHookKey, SimulationRuntimeOptions } from "../runtime-types.js";

export const createAuthRecoveryMetrics = () => {
  let simAuthRecoveryRespawnTotal = 0;
  let simAuthRecoveryRespawnGuardedTotal = 0;
  let simRallySpawnTotal = 0;
  let simRallySpawnFallbackTotal = 0;
  let simSpawnAiBandHitTotal = 0;
  let simSpawnAiBandNearestFallbackTotal = 0;
  let simSpawnAiBandNoAiFallbackTotal = 0;

  return {
    snapshot: () => ({
      simAuthRecoveryRespawnTotal,
      simAuthRecoveryRespawnGuardedTotal,
      simRallySpawnTotal,
      simRallySpawnFallbackTotal,
      simSpawnAiBandHitTotal,
      simSpawnAiBandNearestFallbackTotal,
      simSpawnAiBandNoAiFallbackTotal
    }),
    // Spread into the simulation metrics object so metrics.ts needs one line for all of these.
    increments: {
      // Fires whenever ensurePlayerHasSpawnTerritory actually places a fresh
      // auth_recovery spawn (i.e. the player read zero territory tiles at
      // subscribe/login time and the world-sanity guard did not suppress it).
      // Every occurrence overwrites the player's prior empire location, so a
      // nonzero rate here is worth alerting on.
      incrementSimAuthRecoveryRespawn: (): void => {
        simAuthRecoveryRespawnTotal += 1;
      },
      // Fires when the auth_recovery respawn path would have fired but was
      // suppressed because the world-sanity guard could not confirm territory
      // data was actually loaded (ctx.tiles was empty) — see
      // ensurePlayerHasSpawnTerritory in runtime-respawn-helpers.ts.
      incrementSimAuthRecoveryRespawnGuarded: (): void => {
        simAuthRecoveryRespawnGuardedTotal += 1;
      },
      // Every rally-linked spawn that was actually placed (the denominator for the fallback counter below).
      incrementSimRallySpawn: (): void => {
        simRallySpawnTotal += 1;
      },
      // A rally-linked spawn landed farther from the inviter than RALLY_SPAWN_RADIUS, so the "spawn next to
      // them" promise was broken. Expected baseline ~0 on a healthy map; a rising ratio to
      // sim_rally_spawn_total means the rally search or the fair-spawn-site claim is missing the anchor.
      incrementSimRallySpawnFallback: (): void => {
        simRallySpawnFallbackTotal += 1;
      },
      // One per human landing (a join or a knock-out re-landing) placed by the AI House band
      // rule (ai-house-band.ts): in the 20-35 band, nearest-to-band fallback, or no AI House on the map.
      // A rising nearest_band share means the roster has no sites in the band.
      incrementSimSpawnAiBand: (path: AiHouseBandPath): void => {
        if (path === "band") simSpawnAiBandHitTotal += 1;
        else if (path === "nearest_band") simSpawnAiBandNearestFallbackTotal += 1;
        else simSpawnAiBandNoAiFallbackTotal += 1;
      }
    }
  };
};

type AuthRecoveryIncrements = ReturnType<typeof createAuthRecoveryMetrics>["increments"];

/** The runtime's respawn callbacks, fed into these counters (SimulationRuntimeOptions). */
export const runtimeRespawnMetricHooks = (metrics: AuthRecoveryIncrements): Required<Pick<SimulationRuntimeOptions, RespawnMetricHookKey>> => ({
  onAuthRecoveryRespawn: () => { metrics.incrementSimAuthRecoveryRespawn(); },
  onAuthRecoveryRespawnGuarded: () => { metrics.incrementSimAuthRecoveryRespawnGuarded(); },
  onSpawnAiBandPick: (path) => { metrics.incrementSimSpawnAiBand(path); }
});
