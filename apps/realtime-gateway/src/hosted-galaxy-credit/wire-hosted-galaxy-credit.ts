// Wiring for the galaxy credit of open hosted sectors, kept out of
// gateway-app.ts (over the file-line cap).
//
// The store is always opened and its rows always read: credits already
// recorded keep counting in the galaxy even if HOSTED_GALAXY_CREDIT_PUBLIC_KEY
// is later unset or rotated away. Only the receiving route needs the key.
import type { CurrentSeasonSummary, SeasonArchiveRow } from "@border-empires/sim-protocol";

import { createHostedCosmeticGrantVerifier, type HostedCosmeticGrantVerifier } from "../account-cosmetics/hosted-cosmetic-grant-route.js";
import { createHostedCosmeticOwnershipVerifier, type HostedCosmeticOwnershipVerifier } from "../account-cosmetics/hosted-cosmetic-ownership-route.js";
import type { GatewayAuthBindingStore } from "../auth-binding-store/auth-binding-store.js";
import { createGalaxyArchiveSource, createHostedArchiveRows } from "./hosted-galaxy-archives.js";
import { createHostedGalaxyCreditVerifier, type HostedGalaxyCreditRouteDeps } from "./hosted-galaxy-credit-route.js";
import { InMemoryHostedGalaxyCrowningStore, type HostedGalaxyCrowningStore } from "./hosted-galaxy-crowning-store.js";

export type HostedGalaxyCreditWiring = {
  /**
   * Adds the credited hosted sectors to an archive source. The HTTP galaxy
   * routes wrap their display-name-hydrated archives with it; the galaxy
   * ticks and the login Duke check wrap the simulation's archives.
   */
  withHostedCrownings: (listSeasonArchives: () => Promise<SeasonArchiveRow[]>) => () => Promise<SeasonArchiveRow[]>;
  /** The receiving route's deps, absent when no key is configured. */
  route?: Omit<HostedGalaxyCreditRouteDeps, "onEvent">;
  /** Checks the web shop's signed grant instructions with the same key (account-cosmetics/hosted-cosmetic-grant-route.ts). */
  cosmeticGrantVerifier?: HostedCosmeticGrantVerifier;
  /** And its signed ownership questions, asked before the shop takes payment (account-cosmetics/hosted-cosmetic-ownership-route.ts). */
  cosmeticOwnershipVerifier?: HostedCosmeticOwnershipVerifier;
};

export const lastEndedSeasonSequence = (summary: Pick<CurrentSeasonSummary, "status" | "seasonSequence">): number =>
  summary.status === "ended" ? summary.seasonSequence : summary.seasonSequence - 1;

export type HostedGalaxyStoreOptions = { sqlitePath?: string; applySchema?: boolean };

export const wireHostedGalaxyCredit = async (deps: {
  /** Base64 SPKI of the hosting service's ticket key (HOSTED_GALAXY_CREDIT_PUBLIC_KEY). */
  publicKey: string | undefined;
  storeOptions: HostedGalaxyStoreOptions;
  getCurrentSeasonSummary: () => Promise<CurrentSeasonSummary>;
  authBindingStore: Pick<GatewayAuthBindingStore, "getByUid">;
  existingStore?: HostedGalaxyCrowningStore;
  /** A stored row that could not be read and was skipped. */
  onCounter?: (counter: "hosted_galaxy_crowning_row_skipped", details: { sectorId: string }) => void;
  now?: () => number;
}): Promise<HostedGalaxyCreditWiring> => {
  const store = deps.existingStore ?? (await createHostedGalaxyCrowningStore(deps.storeOptions, deps.onCounter));
  const hostedRows = createHostedArchiveRows({
    store,
    playerIdFor: async (authUid) => (await deps.authBindingStore.getByUid(authUid))?.playerId,
    ...(deps.now ? { now: deps.now } : {})
  });
  return {
    withHostedCrownings: (listSeasonArchives) => createGalaxyArchiveSource({ listSeasonArchives, hostedRows }),
    ...(deps.publicKey
      ? {
          route: {
            verify: createHostedGalaxyCreditVerifier(deps.publicKey),
            store,
            lastEndedSeasonSequence: async () => lastEndedSeasonSequence(await deps.getCurrentSeasonSummary())
          },
          cosmeticGrantVerifier: createHostedCosmeticGrantVerifier(deps.publicKey),
          cosmeticOwnershipVerifier: createHostedCosmeticOwnershipVerifier(deps.publicKey)
        }
      : {})
  };
};

const createHostedGalaxyCrowningStore = async (
  options: HostedGalaxyStoreOptions,
  onCounter: Parameters<typeof wireHostedGalaxyCredit>[0]["onCounter"]
): Promise<HostedGalaxyCrowningStore> => {
  if (!options.sqlitePath) return new InMemoryHostedGalaxyCrowningStore();
  const [{ SqliteHostedGalaxyCrowningStore }, { openSqliteDatabase }] = await Promise.all([
    import("../sqlite-hosted-galaxy-crowning-store.js"),
    import("../sqlite-db.js")
  ]);
  const store = new SqliteHostedGalaxyCrowningStore(openSqliteDatabase(options.sqlitePath), (sectorId) => {
    onCounter?.("hosted_galaxy_crowning_row_skipped", { sectorId });
  });
  if (options.applySchema) await store.applySchema();
  return store;
};
