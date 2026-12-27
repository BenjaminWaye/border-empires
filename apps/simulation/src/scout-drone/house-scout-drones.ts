import { createAiScoutFlights } from "./ai-scout-flights.js";
import { createHouseSightings, type HouseSightings } from "./house-sightings.js";
import { createScoutDroneRuntime, type ScoutDroneRuntime, type ScoutDroneRuntimeDeps } from "./scout-drone-runtime.js";

// The scout drones as the simulation runs them: every House's flights (scout-drone-runtime.ts), the AI Houses' own
// launches (ai-scout-flights.ts), and which Houses have seen a player's land (house-sightings.ts).

export type HouseScoutDrones = ScoutDroneRuntime & Pick<HouseSightings, "onTileOwned">;

export const createHouseScoutDrones = (deps: ScoutDroneRuntimeDeps): HouseScoutDrones => {
  const sightings = createHouseSightings(deps);
  const drones = createScoutDroneRuntime({
    ...deps,
    // The Activity log is shared: nobody reads an AI House's own reports, and they would push players' cards out.
    recordPersonalImpact: (event) => {
      if (event.kind === "SCOUT_REPORT" && deps.players().get(event.playerId)?.isAi === true) return;
      deps.recordPersonalImpact(event);
    }
  });
  const aiFlights = createAiScoutFlights({ ...deps, explore: drones.handleExplore, isFlying: (playerId) => drones.flightFor(playerId) !== undefined });
  return {
    ...drones,
    tick: (nowMs) => {
      sightings.arm();
      drones.tick(nowMs);
      aiFlights.tick(nowMs);
    },
    sendTo: (playerId) => {
      drones.sendTo(playerId);
      sightings.sendTo(playerId);
    },
    onTileSighted: (playerId, tileKey, firstSighting) => {
      drones.onTileSighted(playerId, tileKey, firstSighting);
      sightings.onTileSighted(playerId, tileKey);
    },
    onTileOwned: sightings.onTileOwned
  };
};
