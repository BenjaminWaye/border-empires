// One short map marker when something the player earned first happens (playtest Run 6, day 6: the Colonial
// Charter's engines, an AFC Module and Umbrite all arrived with no sign). Each is detected as a transition in
// server data, never from a plain refresh:
// - Colonial Charter: the simulation places the free Incubation Engines in a TILE_DELTA_BATCH whose command id
//   starts "afc-colonial-charter:" (apps/simulation/src/afc-specializations/afc-colonial-charter.ts).
// - AFC Module: detectAfcModuleDeliveries (client-afc-module-delivery-detect.ts) finds a module that newly docked
//   on one of the player's own AFCs; INIT never goes through that path.
// - First Umbrite: the Umbrite stockpile going from none to some, after a first reading (the baseline) was taken.
import type { Tile } from "../client-types.js";
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import { AFC_MODULE_TOUCHDOWN_MS } from "../client-afc-module-delivery/client-afc-module-landing-timeline.js";

export const COLONIAL_CHARTER_COMMAND_PREFIX = "afc-colonial-charter:";

export const UNLOCK_NOTICE_LABELS = {
  colonialEngines: (count: number): string => (count === 1 ? "Free Incubation Engine" : `${count} free Incubation Engines`),
  afcModuleDocked: (moduleName: string): string => `${moduleName} docked`,
  firstUmbrite: "First Umbrite"
} as const;

type Point = { x: number; y: number };

/** The charter's engines in one batch, as one marker on the first engine's tile. */
export const announceColonialCharterEngines = (
  commandId: unknown,
  tileUpdates: readonly Point[],
  tileAt: (x: number, y: number) => Tile | undefined,
  me: string
): Point | undefined => {
  if (typeof commandId !== "string" || !commandId.startsWith(COLONIAL_CHARTER_COMMAND_PREFIX)) return undefined;
  const engines = tileUpdates.filter((update) => {
    const structure = tileAt(update.x, update.y)?.economicStructure;
    return structure?.type === "INCUBATION_ENGINE" && structure.ownerId === me;
  });
  const first = engines[0];
  if (!first) return undefined;
  showActionMarker(first.x, first.y, UNLOCK_NOTICE_LABELS.colonialEngines(engines.length));
  return first;
};

/** "Masonry docked" on the AFC for each module that newly docked, held until the landing touches down. */
export const announceAfcModulesDocked = (
  deliveries: ReadonlyArray<Point & { techId: string }>,
  techCatalog: ReadonlyArray<{ id: string; name: string }>,
  nowEpochMs = Date.now()
): void => {
  for (const delivery of deliveries) {
    const name = techCatalog.find((tech) => tech.id === delivery.techId)?.name ?? "Module";
    showActionMarker(delivery.x, delivery.y, UNLOCK_NOTICE_LABELS.afcModuleDocked(name), nowEpochMs + AFC_MODULE_TOUCHDOWN_MS);
  }
};

let umbriteBaseline: number | undefined;
let umbriteAnnounced = false;

/**
 * Called with the Umbrite stockpile after each player update. The first call only takes the baseline, so a
 * stockpile that was already there on login is never news. Fires once, the first time it goes from none to
 * some, on one of the player's Umbrite tiles; with none in view it stays quiet and may fire on a later gain.
 */
export const noteUmbriteStock = (stock: number | undefined, tiles: Iterable<Tile>, me: string): Point | undefined => {
  if (typeof stock !== "number" || !Number.isFinite(stock)) return undefined;
  const before = umbriteBaseline;
  umbriteBaseline = stock;
  if (before === undefined || umbriteAnnounced || before > 0 || stock <= 0) return undefined;
  for (const tile of tiles) {
    if (tile.ownerId !== me || tile.resource !== "UMBRITE") continue;
    umbriteAnnounced = true;
    showActionMarker(tile.x, tile.y, UNLOCK_NOTICE_LABELS.firstUmbrite);
    return { x: tile.x, y: tile.y };
  }
  return undefined;
};

/** Test helper. */
export const resetUnlockNotices = (): void => {
  umbriteBaseline = undefined;
  umbriteAnnounced = false;
};
