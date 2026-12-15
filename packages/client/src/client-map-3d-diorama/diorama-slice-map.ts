// Fixed 20x20-tile coastline used by the Diorama visual slice (Phase 2 of the
// visual upgrade, docs/visual-upgrade/art-directions-2.md). Deterministic so
// fixed-camera screenshots are comparable between runs. x runs east, z south.

export const DIORAMA_SLICE_SIZE = 20;

export type DioramaTileKind = "SEA" | "SAND" | "GRASS" | "FOREST" | "MOUNTAIN";

/** 0 = unowned, 1 = owned (dashes), 2 = garrisoned (solid fill). */
export type DioramaOwnershipState = 0 | 1 | 2;

export type DioramaBuildingKind = "AFC" | "TOWN" | "DOCK" | "BEACON";

export type DioramaBuilding = {
  readonly kind: DioramaBuildingKind;
  readonly x: number;
  readonly z: number;
  /** Radius in tiles of ground that must be level under the model. */
  readonly footprintRadius: number;
  readonly owner: number;
};

/** "coast" is the Phase 2 slice. "shapes" is a test sheet of mountain
 *  layouts (thin ridge, L chain, diagonal, single peak, coast, block) used to
 *  check that the massif recipe holds for any arrangement of mountain tiles. */
export type DioramaLayout = "coast" | "shapes";

let layout: DioramaLayout = "coast";

/** Choose the layout before building a slice; baked data follows it. */
export const setDioramaLayout = (next: DioramaLayout): void => {
  layout = next;
};

export const dioramaLayout = (): DioramaLayout => layout;

export type DioramaRegion = { readonly minX: number; readonly minZ: number; readonly maxX: number; readonly maxZ: number };

/** Tiles the rock carving covers: the mountain tiles plus room for scree. */
export const dioramaRockRegion = (): DioramaRegion =>
  layout === "coast" ? { minX: -9, minZ: -7, maxX: 11, maxZ: 8 } : { minX: -2, minZ: -1, maxX: 19, maxZ: 20 };

const COAST_ROWS: ReadonlyArray<string> = [
  "MMMMMMMggggffgg..~~~",
  "MMMMMMgggggfffg..~~~",
  "MMMMMggggggffgg.~~~~",
  "gMMMgggggggggg..~~~~",
  "ffgggggggggggg.~~~~~",
  "fffggggggggggg.~~~~~",
  "fffgggggggggg..~~~~~",
  "ffggggggggggg.~~~~~~",
  "fggggggggggg..~~~~~~",
  "gggggggggggg.~~~~~~~",
  "ggggggggggg..~~~~~~~",
  "gggfggggggg.~~~~~~~~",
  "ggfffgggggg.~~~~~~~~",
  "gfffffgggg..~~~~~~~~",
  "gffffffggg.~~~~~~~~~",
  "ggfffffgg..~~~~~~~~~",
  "gggfffggg.~~~~~~~~~~",
  "ggggggggg.~~~~~~~~~~",
  "gggggggg..~~~~~~~~~~",
  "gggggggg.~~~~~~~~~~~"
];

const SHAPE_ROWS: ReadonlyArray<string> = [
  "gggggggggggggggg.~~~",
  "gggggggggggggggg.~~~",
  "gMMMMMMMMMMggggg.~~~",
  "ggggggggggggggg..~~~",
  "gggggggggggggMM.~~~~",
  "ggMggggggggggMMM~~~~",
  "gggggggggggggMM.~~~~",
  "ggggggggggggggg.~~~~",
  "gggMMggggggggg..~~~~",
  "gggMMgggggMgggg.~~~~",
  "gggMMggggggMggg.~~~~",
  "gggMMMMMMgggMgg.~~~~",
  "gggMMMMMMggggMg.~~~~",
  "gggggggggggggg..~~~~",
  "ggggggggggggg..~~~~~",
  "gMMMggggffffg.~~~~~~",
  "gMMMggggffffg.~~~~~~",
  "gMMMgggggggg..~~~~~~",
  "gggggggggggg.~~~~~~~",
  "gggggggggggg.~~~~~~~"
];

const rowsNow = (): ReadonlyArray<string> => (layout === "coast" ? COAST_ROWS : SHAPE_ROWS);

const KIND_BY_CHAR: Readonly<Record<string, DioramaTileKind>> = {
  "~": "SEA",
  ".": "SAND",
  g: "GRASS",
  f: "FOREST",
  M: "MOUNTAIN"
};

const MASSIF_OVERHANG_TILES = 3;

const clampIndex = (value: number): number => Math.max(0, Math.min(DIORAMA_SLICE_SIZE - 1, Math.floor(value)));

/** Tile kind at a tile coordinate. Outside the slice the edge tile repeats, so
 *  terrain continues past the frame instead of ending in a cliff. */
export const dioramaTileKindAt = (tileX: number, tileZ: number): DioramaTileKind => {
  const row = rowsNow()[clampIndex(tileZ)] ?? "";
  const kind = KIND_BY_CHAR[row[clampIndex(tileX)] ?? "g"] ?? "GRASS";
  // The massif is a range with a far side, not an endless wall: past a few
  // tiles outside the slice it gives way to grass.
  if (layout === "coast" && kind === "MOUNTAIN" && (tileZ < -MASSIF_OVERHANG_TILES || tileX < -MASSIF_OVERHANG_TILES - 2)) return "GRASS";
  return kind;
};

export const dioramaIsInsideSlice = (tileX: number, tileZ: number): boolean =>
  tileX >= 0 && tileZ >= 0 && tileX < DIORAMA_SLICE_SIZE && tileZ < DIORAMA_SLICE_SIZE;

export const DIORAMA_PLAYER_OWNER = 1;
export const DIORAMA_RIVAL_OWNER = 2;

export const DIORAMA_OWNER_COLORS: Readonly<Record<number, string>> = {
  [DIORAMA_PLAYER_OWNER]: "#e4573d",
  [DIORAMA_RIVAL_OWNER]: "#2f6fd6"
};

const COAST_BUILDINGS: ReadonlyArray<DioramaBuilding> = [
  { kind: "AFC", x: 8, z: 8, footprintRadius: 1.7, owner: DIORAMA_PLAYER_OWNER },
  { kind: "TOWN", x: 5, z: 6, footprintRadius: 0.75, owner: DIORAMA_PLAYER_OWNER },
  // The tower in the style reference is the game's relay beacon.
  { kind: "BEACON", x: 9, z: 5, footprintRadius: 0.45, owner: DIORAMA_PLAYER_OWNER },
  { kind: "DOCK", x: 12, z: 9, footprintRadius: 0.6, owner: DIORAMA_PLAYER_OWNER },
  { kind: "TOWN", x: 4, z: 17, footprintRadius: 0.75, owner: DIORAMA_RIVAL_OWNER }
];

const NO_BUILDINGS: ReadonlyArray<DioramaBuilding> = [];

/** Buildings of the current layout; the shapes sheet has none. */
export const dioramaBuildings = (): ReadonlyArray<DioramaBuilding> => (layout === "coast" ? COAST_BUILDINGS : NO_BUILDINGS);

/** How far, in tiles, a point lies inside unexplored land (0 or less =
 *  explored). In the coast slice the north-east corner has not been seen
 *  yet; it lies well clear of every owned tile. The edge wanders so the
 *  cloud bank that covers it does not follow the grid. */
export const dioramaUnexploredDepth = (x: number, z: number): number => {
  if (layout !== "coast") return 0;
  const wander = Math.sin(x * 0.9 + z * 0.4) * 0.45 + Math.sin(z * 1.3 - x * 0.35 + 2.0) * 0.35;
  // The north-east corner, which takes in the east end of the mountain, and
  // a band that wraps round behind it.
  return Math.max(Math.min(x - 3.4, 2.3 - z), -3.6 - z) + wander;
};

const inBox = (x: number, z: number, x0: number, z0: number, x1: number, z1: number): boolean =>
  x >= x0 && x <= x1 && z >= z0 && z <= z1;

export type DioramaOwnership = { readonly owner: number; readonly state: DioramaOwnershipState };

const UNOWNED: DioramaOwnership = { owner: 0, state: 0 };

/** Ownership of a tile. Sea and mountain tiles are never owned in the slice. */
export const dioramaOwnershipAt = (tileX: number, tileZ: number): DioramaOwnership => {
  if (layout !== "coast" || !dioramaIsInsideSlice(tileX, tileZ)) return UNOWNED;
  const kind = dioramaTileKindAt(tileX, tileZ);
  if (kind === "SEA" || kind === "MOUNTAIN") return UNOWNED;
  if (inBox(tileX, tileZ, 7, 7, 9, 9)) return { owner: DIORAMA_PLAYER_OWNER, state: 2 };
  if (inBox(tileX, tileZ, 3, 4, 12, 11) || inBox(tileX, tileZ, 5, 12, 9, 12)) return { owner: DIORAMA_PLAYER_OWNER, state: 1 };
  if (inBox(tileX, tileZ, 3, 16, 5, 18)) return { owner: DIORAMA_RIVAL_OWNER, state: 2 };
  if (inBox(tileX, tileZ, 1, 15, 7, 19)) return { owner: DIORAMA_RIVAL_OWNER, state: 1 };
  return UNOWNED;
};

export const dioramaSliceRowsForTest = (): ReadonlyArray<string> => rowsNow();
