// Fixed 20x20-tile coastline used by the Diorama visual slice (Phase 2 of the
// visual upgrade, docs/visual-upgrade/art-directions-2.md). Deterministic so
// fixed-camera screenshots are comparable between runs. x runs east, z south.

export const DIORAMA_SLICE_SIZE = 20;

export type DioramaTileKind = "SEA" | "SAND" | "GRASS" | "FOREST" | "MOUNTAIN";

/** 0 = unowned, 1 = owned (dashes), 2 = garrisoned (solid fill). */
export type DioramaOwnershipState = 0 | 1 | 2;

export type DioramaBuildingKind = "AFC" | "TOWN" | "DOCK";

export type DioramaBuilding = {
  readonly kind: DioramaBuildingKind;
  readonly x: number;
  readonly z: number;
  /** Radius in tiles of ground that must be level under the model. */
  readonly footprintRadius: number;
  readonly owner: number;
};

const ROWS: ReadonlyArray<string> = [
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
  const row = ROWS[clampIndex(tileZ)] ?? "";
  const kind = KIND_BY_CHAR[row[clampIndex(tileX)] ?? "g"] ?? "GRASS";
  // The massif is a range with a far side, not an endless wall: past a few
  // tiles outside the slice it gives way to grass.
  if (kind === "MOUNTAIN" && (tileZ < -MASSIF_OVERHANG_TILES || tileX < -MASSIF_OVERHANG_TILES - 2)) return "GRASS";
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

export const DIORAMA_BUILDINGS: ReadonlyArray<DioramaBuilding> = [
  { kind: "AFC", x: 8, z: 8, footprintRadius: 1.7, owner: DIORAMA_PLAYER_OWNER },
  { kind: "TOWN", x: 5, z: 6, footprintRadius: 0.75, owner: DIORAMA_PLAYER_OWNER },
  { kind: "DOCK", x: 12, z: 9, footprintRadius: 0.6, owner: DIORAMA_PLAYER_OWNER },
  { kind: "TOWN", x: 4, z: 17, footprintRadius: 0.75, owner: DIORAMA_RIVAL_OWNER }
];

const inBox = (x: number, z: number, x0: number, z0: number, x1: number, z1: number): boolean =>
  x >= x0 && x <= x1 && z >= z0 && z <= z1;

export type DioramaOwnership = { readonly owner: number; readonly state: DioramaOwnershipState };

const UNOWNED: DioramaOwnership = { owner: 0, state: 0 };

/** Ownership of a tile. Sea and mountain tiles are never owned in the slice. */
export const dioramaOwnershipAt = (tileX: number, tileZ: number): DioramaOwnership => {
  if (!dioramaIsInsideSlice(tileX, tileZ)) return UNOWNED;
  const kind = dioramaTileKindAt(tileX, tileZ);
  if (kind === "SEA" || kind === "MOUNTAIN") return UNOWNED;
  if (inBox(tileX, tileZ, 7, 7, 9, 9)) return { owner: DIORAMA_PLAYER_OWNER, state: 2 };
  if (inBox(tileX, tileZ, 3, 4, 12, 11) || inBox(tileX, tileZ, 5, 12, 9, 12)) return { owner: DIORAMA_PLAYER_OWNER, state: 1 };
  if (inBox(tileX, tileZ, 3, 16, 5, 18)) return { owner: DIORAMA_RIVAL_OWNER, state: 2 };
  if (inBox(tileX, tileZ, 1, 15, 7, 19)) return { owner: DIORAMA_RIVAL_OWNER, state: 1 };
  return UNOWNED;
};

export const dioramaSliceRowsForTest = (): ReadonlyArray<string> => ROWS;
