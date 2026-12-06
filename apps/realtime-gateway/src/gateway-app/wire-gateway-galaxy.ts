// Creates the galactic layer's stores and schedulers for gateway-app.ts (over
// the file-line cap): Planets, the Senate, Defense Campaigns, the economy
// Cycle, fleets, battle logs, exploration, AI Dukes, and the galaxy credit of
// open hosted sectors. Every galaxy reader here sees the public contests'
// archives plus the credited hosted sectors (hosted-galaxy-credit/), with the
// Sector numbers the main gateway stored (sector-numbering/).
import type { SeasonArchiveRow } from "@border-empires/sim-protocol";

import type { GatewayAuthBindingStore } from "../auth-binding-store/auth-binding-store.js";
import { createGalaxyBattleLogStore } from "../galaxy-battle-log-store-factory/galaxy-battle-log-store-factory.js";
import { createGalaxyDefenseCampaignStore } from "../galaxy-defense-campaign-store-factory/galaxy-defense-campaign-store-factory.js";
import { wireGalaxyDuke } from "../galaxy-duke-wiring/galaxy-duke-wiring.js";
import { wireGalaxyEconomy } from "../galaxy-economy-wiring/galaxy-economy-wiring.js";
import { createGalaxyExplorationStore } from "../galaxy-exploration-store-factory/galaxy-exploration-store-factory.js";
import { wireGalaxyFleets } from "../galaxy-fleet-wiring/galaxy-fleet-wiring.js";
import { createGalaxyPlanetStore } from "../galaxy-planet-store-factory/galaxy-planet-store-factory.js";
import { createGalaxySenateStore } from "../galaxy-senate-store-factory/galaxy-senate-store-factory.js";
import { wireGalaxySenate } from "../galaxy-senate-wiring/galaxy-senate-wiring.js";
import { wireHostedGalaxyCredit } from "../hosted-galaxy-credit/wire-hosted-galaxy-credit.js";
import { wireSectorNumbering } from "../sector-numbering/wire-sector-numbering.js";
import type { RealtimeGatewayAppOptions } from "./realtime-gateway-app-options.js";

type StoreOptions = NonNullable<Parameters<typeof wireGalaxyDuke>[0]["storeOptions"]> &
  NonNullable<Parameters<typeof wireGalaxyEconomy>[0]["storeOptions"]> &
  NonNullable<Parameters<typeof wireGalaxyFleets>[0]["storeOptions"]>;

export type GatewayGalaxyDeps = {
  options: Pick<
    RealtimeGatewayAppOptions,
    | "galaxyPlanetStore"
    | "galaxySenateStore"
    | "galaxyDefenseCampaignStore"
    | "galaxyEconomyStore"
    | "galaxyBattleLogStore"
    | "galaxyExplorationStore"
    | "galaxyFleetStore"
    | "hostedGalaxyCreditPublicKey"
    | "hostedGalaxyCrowningStore"
    | "sectorNumberStore"
  >;
  /** False on a hosted sector's server: only the main gateway numbers Sectors. */
  numberSectors: boolean;
  storeOptions: StoreOptions;
  simulationClient: Pick<NonNullable<RealtimeGatewayAppOptions["simulationClient"]>, "listSeasonArchives" | "getCurrentSeasonSummary">;
  authBindingStore: GatewayAuthBindingStore;
  log: {
    warn: (details: Record<string, unknown>, message: string) => void;
    error: (details: Record<string, unknown>, message: string) => void;
  };
};

export const wireGatewayGalaxy = async (deps: GatewayGalaxyDeps) => {
  const { options, storeOptions, simulationClient, authBindingStore, log } = deps;
  const rawCurrentSeasonSummary = () => simulationClient.getCurrentSeasonSummary();
  const galaxyPlanetStore = options.galaxyPlanetStore ?? (await createGalaxyPlanetStore(storeOptions));
  const hostedGalaxy = await wireHostedGalaxyCredit({
    publicKey: options.hostedGalaxyCreditPublicKey,
    ...(options.hostedGalaxyCrowningStore ? { existingStore: options.hostedGalaxyCrowningStore } : {}),
    storeOptions,
    getCurrentSeasonSummary: rawCurrentSeasonSummary,
    authBindingStore,
    onCounter: (counter, details) => log.warn({ counter, ...details }, "hosted galaxy credit guard fired")
  });
  // The simulation's archives as they are (no display-name hydration, as before), plus credited hosted sectors.
  const rawGalaxyArchives: () => Promise<SeasonArchiveRow[]> = hostedGalaxy.withHostedCrownings(() => simulationClient.listSeasonArchives());
  const sectorNumbering = deps.numberSectors
    ? await wireSectorNumbering({
        ...(options.sectorNumberStore ? { existingStore: options.sectorNumberStore } : {}),
        storeOptions,
        listArchives: rawGalaxyArchives,
        getCurrentSeasonSummary: rawCurrentSeasonSummary,
        onSummaryNumberFailed: (error) => log.warn({ err: error, counter: "sector_number_unavailable" }, "current season served without its Sector number")
      })
    : undefined;
  const listGalaxyArchives = sectorNumbering ? sectorNumbering.withArchiveNumbers(rawGalaxyArchives) : rawGalaxyArchives;
  const getCurrentSeasonSummary = sectorNumbering ? sectorNumbering.withSummaryNumber(rawCurrentSeasonSummary) : rawCurrentSeasonSummary;
  const galaxySenateStore = options.galaxySenateStore ?? (await createGalaxySenateStore(storeOptions));
  const galaxyDefenseCampaignStore = options.galaxyDefenseCampaignStore ?? (await createGalaxyDefenseCampaignStore(storeOptions));
  const { galaxyEconomyStore, stop: stopGalaxyCycleScheduler } = await wireGalaxyEconomy({
    ...(options.galaxyEconomyStore ? { existingStore: options.galaxyEconomyStore } : {}),
    storeOptions,
    authBindingStore,
    galaxySenateStore,
    listSeasonArchives: listGalaxyArchives,
    getCurrentSeasonSummary,
    onError: (error) => log.error({ err: error }, "galaxy cycle tick failed")
  });
  const { stop: stopGalaxySenateScheduler } = await wireGalaxySenate({
    existingStore: galaxySenateStore,
    storeOptions,
    authBindingStore,
    galaxyEconomyStore,
    galaxyDefenseCampaignStore,
    listSeasonArchives: listGalaxyArchives,
    getCurrentSeasonSummary,
    onError: (error) => log.error({ err: error }, "galaxy senate tick failed")
  });
  const galaxyBattleLogStore = options.galaxyBattleLogStore ?? (await createGalaxyBattleLogStore(storeOptions));
  const galaxyExplorationStore = options.galaxyExplorationStore ?? (await createGalaxyExplorationStore(storeOptions));
  const { galaxyFleetStore, stop: stopGalaxyFleetScheduler } = await wireGalaxyFleets({
    ...(options.galaxyFleetStore ? { existingStore: options.galaxyFleetStore } : {}),
    storeOptions,
    galaxyEconomyStore,
    galaxyBattleLogStore,
    galaxyDefenseCampaignStore,
    galaxyExplorationStore,
    onError: (error) => log.error({ err: error }, "galaxy fleet tick failed")
  });
  const { galaxyDukeService, stop: stopGalaxyDukeScheduler } = await wireGalaxyDuke({
    storeOptions,
    authBindingStore,
    galaxyEconomyStore,
    galaxyBattleLogStore,
    galaxyDefenseCampaignStore,
    galaxyExplorationStore,
    galaxyPlanetStore,
    listSeasonArchives: listGalaxyArchives,
    getCurrentSeasonSummary,
    onCounter: (counter) => log.warn({ counter }, "galaxy duke guard fired"),
    onError: (error) => log.error({ err: error }, "galaxy duke tick failed")
  });
  return {
    galaxyPlanetStore,
    hostedGalaxy,
    listGalaxyArchives,
    sectorNumbering,
    galaxySenateStore,
    galaxyDefenseCampaignStore,
    galaxyEconomyStore,
    galaxyBattleLogStore,
    galaxyExplorationStore,
    galaxyFleetStore,
    galaxyDukeService,
    stopGalaxySchedulers: () => {
      stopGalaxyCycleScheduler();
      stopGalaxySenateScheduler();
      stopGalaxyFleetScheduler();
      stopGalaxyDukeScheduler();
    }
  };
};
