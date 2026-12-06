// Opens the Sector number store and builds the numbering for the main gateway
// (wire-gateway-galaxy.ts). In-memory without a SQLite path, as the other
// galaxy stores are.
import type { CurrentSeasonSummary, SeasonArchiveRow } from "@border-empires/sim-protocol";

import { InMemorySectorNumberStore, type SectorNumberStore } from "./sector-number-store.js";
import { createSectorNumbering, type SectorNumbering } from "./sector-numbering.js";

export const wireSectorNumbering = async (deps: {
  existingStore?: SectorNumberStore;
  storeOptions: { sqlitePath?: string; applySchema?: boolean };
  listArchives: () => Promise<SeasonArchiveRow[]>;
  getCurrentSeasonSummary: () => Promise<CurrentSeasonSummary>;
  onSummaryNumberFailed?: (error: unknown) => void;
}): Promise<SectorNumbering> => {
  const store = deps.existingStore ?? (await createSectorNumberStore(deps.storeOptions));
  return createSectorNumbering({
    store,
    listArchives: deps.listArchives,
    getCurrentSeasonSummary: deps.getCurrentSeasonSummary,
    ...(deps.onSummaryNumberFailed ? { onSummaryNumberFailed: deps.onSummaryNumberFailed } : {})
  });
};

const createSectorNumberStore = async (options: { sqlitePath?: string; applySchema?: boolean }): Promise<SectorNumberStore> => {
  if (!options.sqlitePath) return new InMemorySectorNumberStore();
  const [{ SqliteSectorNumberStore }, { openSqliteDatabase }] = await Promise.all([import("./sqlite-sector-number-store.js"), import("../sqlite-db.js")]);
  const store = new SqliteSectorNumberStore(openSqliteDatabase(options.sqlitePath));
  if (options.applySchema) await store.applySchema();
  return store;
};
