// Wiring for the galaxy credit of open hosted sectors, kept out of
// gateway-app.ts (over the file-line cap). On a server without the hosting
// service's public key, nothing is credited and the galaxy reads the public
// contests' archives exactly as before.
import type { CurrentSeasonSummary, SeasonArchiveRow } from "@border-empires/sim-protocol";

import type { GatewayAuthBindingStore } from "../auth-binding-store/auth-binding-store.js";
import { createGalaxyArchiveSource } from "./hosted-galaxy-archives.js";
import { createHostedGalaxyCreditVerifier, type HostedGalaxyCreditRouteDeps } from "./hosted-galaxy-credit-route.js";
import { InMemoryHostedGalaxyCrowningStore, type HostedGalaxyCrowningStore } from "./hosted-galaxy-crowning-store.js";

export type HostedGalaxyCreditWiring = {
  /** What every galaxy reader uses in place of the simulation's archives. */
  listGalaxyArchives: () => Promise<SeasonArchiveRow[]>;
  /** The receiving route's deps, absent when no key is configured. */
  route?: Omit<HostedGalaxyCreditRouteDeps, "onEvent">;
};

export const lastEndedSeasonSequence = (summary: Pick<CurrentSeasonSummary, "status" | "seasonSequence">): number =>
  summary.status === "ended" ? summary.seasonSequence : summary.seasonSequence - 1;

export const wireHostedGalaxyCredit = async (deps: {
  /** Base64 SPKI of the hosting service's ticket key (HOSTED_GALAXY_CREDIT_PUBLIC_KEY). */
  publicKey: string | undefined;
  storeOptions: { sqlitePath?: string; applySchema?: boolean };
  listSeasonArchives: () => Promise<SeasonArchiveRow[]>;
  getCurrentSeasonSummary: () => Promise<CurrentSeasonSummary>;
  authBindingStore: Pick<GatewayAuthBindingStore, "getByUid">;
  existingStore?: HostedGalaxyCrowningStore;
}): Promise<HostedGalaxyCreditWiring> => {
  if (!deps.publicKey && !deps.existingStore) return { listGalaxyArchives: deps.listSeasonArchives };
  const store = deps.existingStore ?? (await createHostedGalaxyCrowningStore(deps.storeOptions));
  const listGalaxyArchives = createGalaxyArchiveSource({
    listSeasonArchives: deps.listSeasonArchives,
    store,
    playerIdFor: async (authUid) => (await deps.authBindingStore.getByUid(authUid))?.playerId
  });
  return {
    listGalaxyArchives,
    ...(deps.publicKey
      ? { route: { verify: createHostedGalaxyCreditVerifier(deps.publicKey), store, lastEndedSeasonSequence: async () => lastEndedSeasonSequence(await deps.getCurrentSeasonSummary()) } }
      : {})
  };
};

const createHostedGalaxyCrowningStore = async (options: { sqlitePath?: string; applySchema?: boolean }): Promise<HostedGalaxyCrowningStore> => {
  if (!options.sqlitePath) return new InMemoryHostedGalaxyCrowningStore();
  const [{ SqliteHostedGalaxyCrowningStore }, { openSqliteDatabase }] = await Promise.all([
    import("../sqlite-hosted-galaxy-crowning-store.js"),
    import("../sqlite-db.js")
  ]);
  const store = new SqliteHostedGalaxyCrowningStore(openSqliteDatabase(options.sqlitePath));
  if (options.applySchema) await store.applySchema();
  return store;
};
