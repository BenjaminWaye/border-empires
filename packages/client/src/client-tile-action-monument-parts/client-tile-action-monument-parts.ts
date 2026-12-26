import type { ClientState } from "../client-state/client-state.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { assignedTownForSupportTile, type SupportTownStructureKey } from "../client-support-structures/client-support-structures.js";
import { structureDisplayName } from "@border-empires/shared";

// Extracted out of client-tile-action-logic.ts so that file stays net-smaller
// (500-line budget, AGENTS.md) -- the monument-component build-menu data and
// its per-player ownership check, pulled out as one cohesive piece with its
// own ownership.

// All 18 monument component types, across all 6 monuments — used to check
// "does this town already host a monument component of any kind" without
// hand-listing 6 or 18 types at each call site.
export const MONUMENT_COMPONENT_TYPES: readonly SupportTownStructureKey[] = [
  "IMPERIAL_EXCHANGE_PART_1", "IMPERIAL_EXCHANGE_PART_2", "IMPERIAL_EXCHANGE_PART_3",
  "SOVEREIGN_SIEGE_ENGINE_PART_1", "SOVEREIGN_SIEGE_ENGINE_PART_2", "SOVEREIGN_SIEGE_ENGINE_PART_3",
  "AEGIS_DOME_PART_1", "AEGIS_DOME_PART_2", "AEGIS_DOME_PART_3",
  "ASTRAL_DOCK_PART_1", "ASTRAL_DOCK_PART_2", "ASTRAL_DOCK_PART_3",
  "CENSUS_DIRECTORATE_PART_1", "CENSUS_DIRECTORATE_PART_2", "CENSUS_DIRECTORATE_PART_3",
  "TITANIUM_LEVY_PART_1", "TITANIUM_LEVY_PART_2", "TITANIUM_LEVY_PART_3"
];

// Every monument's 3 uniquely-named components share the exact same gating
// shape (Great City/Monumental City, no other monument component already in
// that city, the monument's own tech researched) — generated from one table
// instead of 18 hand-copied blocks.
export type MonumentComponentBuildDef = {
  actionId: TileActionDef["id"];
  structureType: NonNullable<Tile["economicStructure"]>["type"];
  actionLabel: string;
  techId: string;
  techLabel: string;
  monumentLabel: string;
};

export const MONUMENT_COMPONENT_BUILD_DEFS: readonly MonumentComponentBuildDef[] = [
  { actionId: "build_imperial_exchange_part_1", structureType: "IMPERIAL_EXCHANGE_PART_1", actionLabel: "Build Golden Ledger", techId: "urban-mintworks", techLabel: "Imperial Exchange", monumentLabel: "Imperial Exchange" },
  { actionId: "build_imperial_exchange_part_2", structureType: "IMPERIAL_EXCHANGE_PART_2", actionLabel: "Build Counting Engine", techId: "urban-mintworks", techLabel: "Imperial Exchange", monumentLabel: "Imperial Exchange" },
  { actionId: "build_imperial_exchange_part_3", structureType: "IMPERIAL_EXCHANGE_PART_3", actionLabel: "Build Sovereign Seal", techId: "urban-mintworks", techLabel: "Imperial Exchange", monumentLabel: "Imperial Exchange" },
  { actionId: "build_sovereign_siege_engine_part_1", structureType: "SOVEREIGN_SIEGE_ENGINE_PART_1", actionLabel: "Build The Long Barrel", techId: "world-engine", techLabel: "Sovereign Siege Engine", monumentLabel: "Sovereign Siege Engine" },
  { actionId: "build_sovereign_siege_engine_part_2", structureType: "SOVEREIGN_SIEGE_ENGINE_PART_2", actionLabel: "Build Fracture Core", techId: "world-engine", techLabel: "Sovereign Siege Engine", monumentLabel: "Sovereign Siege Engine" },
  { actionId: "build_sovereign_siege_engine_part_3", structureType: "SOVEREIGN_SIEGE_ENGINE_PART_3", actionLabel: "Build Sky-Marking Array", techId: "world-engine", techLabel: "Sovereign Siege Engine", monumentLabel: "Sovereign Siege Engine" },
  { actionId: "build_aegis_dome_part_1", structureType: "AEGIS_DOME_PART_1", actionLabel: "Build Shield Lattice", techId: "aegis-dome", techLabel: "Aegis Dome", monumentLabel: "Aegis Dome" },
  { actionId: "build_aegis_dome_part_2", structureType: "AEGIS_DOME_PART_2", actionLabel: "Build Ward Anchor", techId: "aegis-dome", techLabel: "Aegis Dome", monumentLabel: "Aegis Dome" },
  { actionId: "build_aegis_dome_part_3", structureType: "AEGIS_DOME_PART_3", actionLabel: "Build Aegis Crown", techId: "aegis-dome", techLabel: "Aegis Dome", monumentLabel: "Aegis Dome" },
  { actionId: "build_astral_dock_part_1", structureType: "ASTRAL_DOCK_PART_1", actionLabel: "Build Launch Cradle", techId: "astral-dock", techLabel: "Astral Dock", monumentLabel: "Astral Dock" },
  { actionId: "build_astral_dock_part_2", structureType: "ASTRAL_DOCK_PART_2", actionLabel: "Build Orbital Array", techId: "astral-dock", techLabel: "Astral Dock", monumentLabel: "Astral Dock" },
  { actionId: "build_astral_dock_part_3", structureType: "ASTRAL_DOCK_PART_3", actionLabel: "Build Aether Sail", techId: "astral-dock", techLabel: "Astral Dock", monumentLabel: "Astral Dock" },
  { actionId: "build_census_directorate_part_1", structureType: "CENSUS_DIRECTORATE_PART_1", actionLabel: "Build Census Engine", techId: "demographic-registry", techLabel: "Demographic Registry", monumentLabel: "Census Directorate" },
  { actionId: "build_census_directorate_part_2", structureType: "CENSUS_DIRECTORATE_PART_2", actionLabel: "Build Registry Vault", techId: "demographic-registry", techLabel: "Demographic Registry", monumentLabel: "Census Directorate" },
  { actionId: "build_census_directorate_part_3", structureType: "CENSUS_DIRECTORATE_PART_3", actionLabel: "Build Levy Charter", techId: "demographic-registry", techLabel: "Demographic Registry", monumentLabel: "Census Directorate" },
  { actionId: "build_titanium_levy_part_1", structureType: "TITANIUM_LEVY_PART_1", actionLabel: "Build Muster Klaxon", techId: "grand-levy-doctrine", techLabel: "Grand Levy Doctrine", monumentLabel: "The Titanium Levy" },
  { actionId: "build_titanium_levy_part_2", structureType: "TITANIUM_LEVY_PART_2", actionLabel: "Build Titanium Standard", techId: "grand-levy-doctrine", techLabel: "Grand Levy Doctrine", monumentLabel: "The Titanium Levy" },
  { actionId: "build_titanium_levy_part_3", structureType: "TITANIUM_LEVY_PART_3", actionLabel: "Build Levy Writ", techId: "grand-levy-doctrine", techLabel: "Grand Levy Doctrine", monumentLabel: "The Titanium Levy" }
];

// Mirrors the server's per-player "already built this exact part" gate
// (runtime-structure-command-handlers.ts: a part only counts while active or
// under_construction, so one mid-demolition elsewhere doesn't block it).
// Returns where the player's copy of `partType` (active or under construction)
// stands -- the town its support tile serves, so the build menu can say
// "Already built in this city" vs "Already built in <town>" instead of a vague "nearby town".
const ownedMonumentPartTown = (
  state: ClientState,
  partType: NonNullable<Tile["economicStructure"]>["type"]
): { found: boolean; town: Tile | undefined } => {
  for (const tile of state.tiles.values()) {
    const structure = tile.economicStructure;
    if (
      structure?.ownerId === state.me &&
      structure.type === partType &&
      (structure.status === "active" || structure.status === "under_construction")
    ) {
      return { found: true, town: tile.town ? tile : assignedTownForSupportTile(state.tiles, tile, state.me) };
    }
  }
  return { found: false, town: undefined };
};

type PartType = NonNullable<Tile["economicStructure"]>["type"];

const PART_TYPE_SET: ReadonlySet<string> = new Set(MONUMENT_COMPONENT_TYPES);

const baseTypeForPart = (partType: string): string => partType.replace(/_PART_\d$/, "");

const MONUMENT_BASE_TYPES: ReadonlySet<string> = new Set(MONUMENT_COMPONENT_TYPES.map(baseTypeForPart));

// What the 18 part buttons are gated on, read once per menu build: each field
// is a ring, map or queue scan that would otherwise repeat for every button.
export type MonumentPartPlacementContext = {
  /** Parts standing in this town's own support ring. */
  partsInTown: readonly SupportTownStructureKey[];
  /**
   * Finished monuments standing now: the player's own, and rivals' in current sight. While one stands nobody can
   * build its parts, but a destroyed one reopens them, so a rival's last seen in fog doesn't count (the server
   * still rejects the order if it stands).
   */
  finishedMonuments: ReadonlySet<string>;
  /** Parts ordered but not started yet, one entry per order, with the town its plot serves. */
  queuedParts: readonly { type: string; town: Tile | undefined }[];
};

export const monumentPartPlacementContext = (
  state: ClientState,
  town: Tile,
  townHasSupportStructure: (townTile: Tile | undefined, structureType: SupportTownStructureKey) => boolean
): MonumentPartPlacementContext => {
  const finishedMonuments = new Set<string>();
  for (const { economicStructure, fogged } of state.tiles.values()) {
    if (!economicStructure || !MONUMENT_BASE_TYPES.has(economicStructure.type)) continue;
    if (fogged && economicStructure.ownerId !== state.me) continue;
    // A switched-off monument is still built.
    if (economicStructure.status === "active" || economicStructure.status === "inactive") finishedMonuments.add(economicStructure.type);
  }
  const queuedParts: { type: string; town: Tile | undefined }[] = [];
  const addQueued = (structureType: string, tileKey: string): void => {
    if (!PART_TYPE_SET.has(structureType)) return;
    const tile = state.tiles.get(tileKey);
    queuedParts.push({ type: structureType, town: tile?.town ? tile : tile && assignedTownForSupportTile(state.tiles, tile, state.me) });
  };
  for (const entry of state.developmentQueue) {
    if (entry.kind === "BUILD" && entry.payload.type === "BUILD_STRUCTURE") addQueued(entry.payload.structureType, entry.tileKey);
  }
  // Builds waiting for their plot to be claimed or garrisoned first.
  for (const [tileKey, structureType] of state.autoBuildTargets) addQueued(structureType, tileKey);
  return {
    partsInTown: MONUMENT_COMPONENT_TYPES.filter((type) => townHasSupportStructure(town, type)),
    finishedMonuments,
    queuedParts
  };
};

const isSameTown = (a: Tile | undefined, b: Tile): boolean => a !== undefined && a.x === b.x && a.y === b.y;

const whereReason = (verb: "built" | "queued", partTown: Tile | undefined, town: Tile): string =>
  isSameTown(partTown, town) ? `Already ${verb} in this city` : `Already ${verb} in ${partTown?.town?.name ?? "another town"}`;

// Why a monument part can't go up in `town`, most specific first: the monument
// itself is finished, the part already stands or is queued (here or in a named
// town), or this city already holds or has queued a different part (one Great
// Project part per city). Returns undefined when none of these gates block it.
export const monumentPartPlacementBlockedReason = (
  state: ClientState,
  town: Tile,
  partType: PartType,
  context: MonumentPartPlacementContext
): string | undefined => {
  const baseType = baseTypeForPart(partType);
  if (context.finishedMonuments.has(baseType)) return `${structureDisplayName(baseType)} already built`;
  const owned = ownedMonumentPartTown(state, partType);
  if (owned.found) return whereReason("built", owned.town, town);
  const queued = context.queuedParts.filter((part) => part.type === partType);
  if (queued.length > 0) return whereReason("queued", (queued.find((part) => isSameTown(part.town, town)) ?? queued[0])?.town, town);
  const otherPartHere = context.partsInTown.find((type) => type !== partType);
  if (otherPartHere) return `This city already has ${structureDisplayName(otherPartHere)} (one Great Project part per city)`;
  const otherQueuedHere = context.queuedParts.find((part) => isSameTown(part.town, town))?.type;
  if (otherQueuedHere) return `This city already has ${structureDisplayName(otherQueuedHere)} queued (one Great Project part per city)`;
  return undefined;
};
