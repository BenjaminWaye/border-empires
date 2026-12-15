// Territory drawn as one kind of land inside a wall (owner trial, 2026-12-15):
// owned and garrisoned land look the same, diagonal dashes, and the solid
// outline round a territory becomes a low, solid wall in the owner's colour.
// Like the buildings it is a game piece on the board: polished, lit by the
// sun and casting a shadow. It has no posts: posts joined by a glowing line
// are the reach border (diorama-reach.ts), and the two must not be confused.

import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3, type Scene } from "three";
import { dioramaHeightAt } from "./diorama-height.js";
import { DIORAMA_OWNER_COLORS, DIORAMA_SLICE_SIZE, dioramaOwnershipAt } from "./diorama-slice-map.js";

export type DioramaTerritoryWall = { readonly segments: number; readonly dispose: () => void };

export type DioramaWallStyle = { readonly height: number; readonly thickness: number };
/** The low curb round everything an empire holds or has in reach. */
export const DIORAMA_CURB: DioramaWallStyle = { height: 0.07, thickness: 0.085 };

/** Pieces a tile edge's wall is cut into, so it follows the ground. */
const PIECES = 4;

type Piece = { readonly x: number; readonly y: number; readonly z: number; readonly sx: number; readonly sy: number; readonly sz: number; readonly owner: number };

const heldOwnerAt = (x: number, z: number): number => (x < 0 || z < 0 || x >= DIORAMA_SLICE_SIZE || z >= DIORAMA_SLICE_SIZE ? 0 : dioramaOwnershipAt(x, z).state === 0 ? 0 : dioramaOwnershipAt(x, z).owner);

const collect = (ownerAt: (x: number, z: number) => number, style: DioramaWallStyle): Piece[] => {
  const WALL_HEIGHT = style.height;
  const WALL_THICKNESS = style.thickness;
  const pieces: Piece[] = [];
  // A block the wall's own size closes each corner, where two runs meet.
  const corners = new Map<string, Piece>();
  const corner = (x: number, z: number, owner: number): void => {
    const key = `${x.toFixed(3)},${z.toFixed(3)},${owner}`;
    if (!corners.has(key)) corners.set(key, { x, y: dioramaHeightAt(x, z) + WALL_HEIGHT / 2 - 0.01, z, sx: WALL_THICKNESS, sy: WALL_HEIGHT, sz: WALL_THICKNESS, owner });
  };
  for (let z = 0; z < DIORAMA_SLICE_SIZE; z += 1) {
    for (let x = 0; x < DIORAMA_SLICE_SIZE; x += 1) {
      const owner = ownerAt(x, z);
      if (owner === 0) continue;
      // Each edge of the tile that borders someone else's land, or nobody's.
      const edges: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
        [x, z, x + 1, z, 0, -1], [x, z + 1, x + 1, z + 1, 0, 1], [x, z, x, z + 1, -1, 0], [x + 1, z, x + 1, z + 1, 1, 0]
      ];
      for (const [x0, z0, x1, z1, nx, nz] of edges) {
        if (ownerAt(x + nx, z + nz) === owner) continue;
        // The wall stands just inside its own land, so two rivals' walls run side by side.
        const inset = WALL_THICKNESS * 0.75;
        for (let k = 0; k < PIECES; k += 1) {
          const t = (k + 0.5) / PIECES;
          const px = x0 + (x1 - x0) * t - nx * inset;
          const pz = z0 + (z1 - z0) * t - nz * inset;
          const along = 1 / PIECES + 0.005;
          pieces.push({ x: px, y: dioramaHeightAt(px, pz) + WALL_HEIGHT / 2 - 0.01, z: pz, sx: nx === 0 ? along : WALL_THICKNESS, sy: WALL_HEIGHT, sz: nx === 0 ? WALL_THICKNESS : along, owner });
        }
        // Ends pulled in along the run as well, to where a wall turning the corner would stand.
        const tx = Math.sign(x1 - x0);
        const tz = Math.sign(z1 - z0);
        corner(x0 - nx * inset + tx * inset, z0 - nz * inset + tz * inset, owner);
        corner(x1 - nx * inset - tx * inset, z1 - nz * inset - tz * inset, owner);
      }
    }
  }
  return [...pieces, ...corners.values()];
};

export const createDioramaTerritoryWall = (scene: Scene, ownerOf?: (x: number, z: number) => number, style: DioramaWallStyle = DIORAMA_CURB): DioramaTerritoryWall => {
  const pieces = collect(ownerOf ?? heldOwnerAt, style);
  const geometry = new BoxGeometry(1, 1, 1);
  const material = new MeshStandardMaterial({ roughness: 0.28, metalness: 0.05 });
  const mesh = new InstancedMesh(geometry, material, Math.max(1, pieces.length));
  const matrix = new Matrix4();
  const still = new Quaternion();
  const color = new Color();
  pieces.forEach((piece, index) => {
    mesh.setMatrixAt(index, matrix.compose(new Vector3(piece.x, piece.y, piece.z), still, new Vector3(piece.sx, piece.sy, piece.sz)));
    mesh.setColorAt(index, color.set(DIORAMA_OWNER_COLORS[piece.owner] ?? "#ffffff"));
  });
  mesh.count = pieces.length;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = "diorama-territory-wall";
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  return {
    segments: pieces.length,
    dispose: () => {
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    }
  };
};
