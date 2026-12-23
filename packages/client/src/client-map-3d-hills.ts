import type { Post, SummitAt } from "./client-garrison-post/post.js";
import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  MeshStandardMaterial,
  Scene
} from "three";
import { terrainShadeVariantAt } from "./client-map-3d-terrain-variation/client-map-3d-terrain-variation.js";
import {
  heightfieldFlatTileElevation,
  heightfieldTileColor,
  HEIGHTFIELD_HILLS_ELEVATION_BONUS,
  SKIRT_BOTTOM_Y,
  SKIRT_SHADE,
  type HeightfieldTerrainKind
} from "./client-map-3d-heightfield/client-map-3d-heightfield.js";
import { accumulateHeightfieldNormals } from "./client-map-3d-heightfield-normals.js";
import { hillBumpsWithCorridorAt, hillShapeHeight, HILL_CORE_RADIUS, HILL_DOME_RADIUS, type RoadCutDirections } from "./client-map-3d-hill-shape.js";
import { createFlatCornerResolver } from "./client-map-3d-hills-corner.js";
import type { HeightfieldCornerAttributes } from "./client-map-3d-heightfield/client-map-3d-heightfield-corners.js";
import { markUnexploredStormClip } from "./client-map-3d-unexplored-storm/client-map-3d-unexplored-storm-clip.js";
import { createSkirtMaterial } from "./client-map-3d-heightfield/client-map-3d-heightfield-skirt.js";

// Hills tiles are excluded entirely from the shared-vertex heightfield grid
// (see isHillsAt in client-map-3d-heightfield.ts) — that grid's corner
// averaging would otherwise dilute a lone hills tile's rise to ~1/4 height
// and bleed it into flat neighbours. Instead every hills tile gets its own
// small, independently-subdivided dome mesh, confined to that tile's
// footprint: height follows an organic cluster of 2-3 small offset bumps
// (see client-map-3d-hill-shape.ts) rather than one centered radial dome, so
// a hill tile reads as a few uneven mounds instead of a stamped bump — and
// always reaches ground level before it ever touches the tile's edges.
//
// Every attribute at the dome's edge is *stitched* to the main grid's real
// data instead of invented locally — same technique used to blend any
// decoration mesh into a base terrain seamlessly:
//  - height: bilinear-blended from the tile's real 4 corner elevations
//    (heightfieldFlatTileElevation), so it matches flat/jittered neighbours
//    exactly, and blends toward sand/grass/etc. the same way the main grid
//    would if this tile weren't a hill.
//  - colour: bilinear-blended from the tile's real 4 corner colours
//    (heightfieldTileColor + terrainShadeVariantAt) the same way, so a hill
//    sitting near a grass/sand border fades correctly instead of showing
//    one fixed biome tint for its whole footprint.
//  - normals: computed by the same bounded accumulator the main grid uses
//    (accumulateHeightfieldNormals), never three.js's own
//    computeVertexNormals(), which ignores drawRange and corrupts normals
//    with stale data from the rest of a mostly-unused preallocated buffer.
//  - material: the *exact same* MeshStandardMaterial instance as the main
//    heightfield (passed in, not created here), so the painted grass/sand
//    textures, normal map and lighting all match exactly. That shared
//    shader expects a world-tile-coordinate `uv` and a `forestZone`
//    attribute (see its onBeforeCompile), both provided below even though
//    hill tops don't participate in the forest halo.
const SUBDIV = 10;
// Re-exported for backward-compat call sites (a regression test uses
// HILL_DOME_RADIUS as "definitely outside every bump"); the actual shape
// constants and curve now live in client-map-3d-hill-shape.ts, the single
// source of truth every drape overlay shares.
export { HILL_DOME_RADIUS, HILL_CORE_RADIUS };

const hillPeakBonus = (): number => HEIGHTFIELD_HILLS_ELEVATION_BONUS;

const wrap = (n: number, dim: number): number => {
  const m = n % dim;
  return m < 0 ? m + dim : m;
};

export type HillTerrainRebuildInputs = {
  readonly camX: number;
  readonly camY: number;
  readonly halfW: number;
  readonly halfH: number;
  readonly worldWidth: number;
  readonly worldHeight: number;
  readonly tileKindAt: (wx: number, wy: number) => HeightfieldTerrainKind;
  readonly isExploredAt?: (wx: number, wy: number) => boolean;
  readonly isHillsAt: (wx: number, wy: number) => boolean;
  // A road crossing this hill tile flattens a graded cut through the dome
  // toward that direction instead of climbing over every peak in its path
  // (see hillRoadCutMask). Absent/undefined-returning ⇒ no cut, same as
  // before this existed.
  readonly roadDirsAt?: (wx: number, wy: number) => RoadCutDirections | undefined;
  // The main grid's forest-floor halo at a (wrapped) world corner, see
  // forestZoneFromHeightfield. Absent ⇒ 0 (no halo on the dome).
  readonly forestZoneAt?: (cornerWorldX: number, cornerWorldZ: number) => number;
};

export type HillTerrain = {
  readonly mesh: Mesh;
  readonly summitAt: SummitAt;
  readonly rebuild: (inputs: HillTerrainRebuildInputs) => void;
  readonly dispose: () => void;
};

// `sharedMaterial` must be the main heightfield's own material instance —
// see the module comment above.
export const createHillTerrain = (scene: Scene, maxTiles: number, sharedMaterial: MeshStandardMaterial): HillTerrain => {
  // Shared with the main heightfield: hill domes on the fog's first ring
  // would rise through the storm, so its ground is pressed under it too.
  markUnexploredStormClip(sharedMaterial, "ground");
  const vertsPerTile = (SUBDIV + 1) * (SUBDIV + 1);
  const indicesPerTile = SUBDIV * SUBDIV * 6;
  const positions = new Float32Array(maxTiles * vertsPerTile * 3);
  const colors = new Float32Array(maxTiles * vertsPerTile * 3);
  const uvs = new Float32Array(maxTiles * vertsPerTile * 2);
  const forestZones = new Float32Array(maxTiles * vertsPerTile);
  // The shared material's fragment shader (client-map-3d-heightfield.ts's
  // onBeforeCompile) reads a `tundraZone` attribute to pick the TUNDRA
  // texture explicitly rather than inferring it from vertex color — without
  // this, a TUNDRA dome's bilinear-blended pale color reads as SAND in that
  // color-inferred fallback (its greenBias lands just below the grass
  // threshold), same misclassification risk the main grid's own tundraZone
  // was added to avoid.
  const tundraZones = new Float32Array(maxTiles * vertsPerTile);
  // Per-vertex bare-rock strength (this vertex's own bumpHeight) — see
  // rockZone in client-map-3d-heightfield-shader.ts's explicit rock mask.
  const rockZones = new Float32Array(maxTiles * vertsPerTile);
  // Own normals buffer, filled by accumulateHeightfieldNormals (bounded by
  // the *actual* index count) — never geometry.computeVertexNormals(),
  // which walks the whole preallocated index attribute regardless of
  // setDrawRange() and corrupts real vertices with stale/degenerate data.
  const normals = new Float32Array(maxTiles * vertsPerTile * 3);
  const indices = new Uint32Array(maxTiles * indicesPerTile);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setAttribute("forestZone", new BufferAttribute(forestZones, 1));
  geometry.setAttribute("tundraZone", new BufferAttribute(tundraZones, 1));
  geometry.setAttribute("rockZone", new BufferAttribute(rockZones, 1));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.setDrawRange(0, 0);
  const mesh = new Mesh(geometry, sharedMaterial);
  mesh.frustumCulled = false;
  // Matches the flat heightfield ground -- previously unset (both default
  // false), so hills neither shadowed their own base nor received shade.
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  scene.add(mesh);

  // A hill dome has zero thickness at its own edge, same as the main
  // heightfield grid — see SKIRT_BOTTOM_Y's comment in
  // client-map-3d-heightfield.ts for the "black crack at grazing angles"
  // failure mode this prevents. The main grid's own skirt pass explicitly
  // excludes hills tiles (they aren't part of that grid at all), so without
  // this, a hill bordering sea or unexplored territory had no wall bridging
  // its edge down to a safe depth — this is what "tiles lost their bottoms"
  // in the reported bug actually was.
  //
  // One quad per tile-edge, not one per SUBDIV segment: the dome's own
  // boundary ring is flat (hillShapeHeight is 0 at r >= HILL_DOME_RADIUS, well
  // inside the tile edge at r=0.5), so a straight line between the tile's
  // two real corner values is geometrically exact, not an approximation —
  // matching the main grid's own per-tile-edge skirt granularity instead of
  // the dome surface's SUBDIV=10, which keeps this buffer's cost in the
  // same ballpark as the main grid's skirt rather than 10x larger.
  const maxHillSkirtEdges = maxTiles * 4;
  const skirtPositions = new Float32Array(maxHillSkirtEdges * 4 * 3);
  const skirtColors = new Float32Array(maxHillSkirtEdges * 4 * 3);
  const skirtNormals = new Float32Array(maxHillSkirtEdges * 4 * 3);
  const skirtIndices = new Uint32Array(maxHillSkirtEdges * 6);
  const skirtGeometry = new BufferGeometry();
  skirtGeometry.setAttribute("position", new BufferAttribute(skirtPositions, 3));
  skirtGeometry.setAttribute("color", new BufferAttribute(skirtColors, 3));
  skirtGeometry.setAttribute("normal", new BufferAttribute(skirtNormals, 3));
  skirtGeometry.setIndex(new BufferAttribute(skirtIndices, 1));
  skirtGeometry.setDrawRange(0, 0);
  // Built by the same factory as the main grid's skirt material
  // (client-map-3d-heightfield-skirt.ts), so the two match exactly, depth
  // bias under the beach fringe included.
  const skirtMaterial = createSkirtMaterial();
  const skirtMesh = new Mesh(skirtGeometry, skirtMaterial);
  skirtMesh.frustumCulled = false;
  skirtMesh.receiveShadow = false;
  skirtMesh.castShadow = false;
  scene.add(skirtMesh);

  // One entry per emitted hill, bounded by the maxTiles geometry budget.
  const summits = new Map<string, Post>();
  const summitAt: SummitAt = (x, y) => summits.get(`${x},${y}`);
  const rebuild = (inputs: HillTerrainRebuildInputs): void => {
    summits.clear();
    const { camX, camY, halfW, halfH, worldWidth, worldHeight, tileKindAt, isExploredAt, isHillsAt, roadDirsAt, forestZoneAt } = inputs;
    const forestAt = (cx: number, cz: number): number => forestZoneAt?.(wrap(cx, worldWidth), wrap(cz, worldHeight)) ?? 0;
    const exploredAt = isExploredAt ?? ((): boolean => true);

    let vertCount = 0;
    let idxCount = 0;

    const spanX = Math.max(2, 2 * halfW + 3);
    const spanY = Math.max(2, 2 * halfH + 3);
    const offsetX = -Math.floor(spanX / 2);
    const offsetY = -Math.floor(spanY / 2);

    // Real ground elevation/colour at world grid corner (cx, cz), matching
    // the main grid's own corner exactly (including its coastal-corner pin
    // where a hill borders the sea) so a dome edge lines up with no seam —
    // see client-map-3d-hills-corner.ts for the full resolution logic.
    const flatCorner = createFlatCornerResolver({ worldWidth, worldHeight, wrap, tileKindAt, exploredAt, isHillsAt });

    // Mirrors isHole in client-map-3d-heightfield.ts's own skirt pass
    // exactly: a hills-tile neighbour is not a hole (the neighbouring dome
    // covers its own footprint fully, no wall needed at that shared edge),
    // only sea and unexplored territory are.
    const isHole = (nwx: number, nwy: number): boolean => {
      const wnwx = wrap(nwx, worldWidth);
      const wnwy = wrap(nwy, worldHeight);
      if (!exploredAt(wnwx, wnwy)) return true;
      const nk = tileKindAt(wnwx, wnwy);
      return nk === "SEA" || nk === "COASTAL_SEA";
    };
    // Is this neighbour a hill dome we'd also render (mirrors the top-of-
    // loop skip condition exactly) — used to raise a low corridor of land
    // toward that edge (see hillCorridorBumpsFor) so two adjacent hill
    // tiles read as one connected range instead of separate stamped mounds.
    const isHillNeighbor = (nwx: number, nwy: number): boolean => {
      const wnwx = wrap(nwx, worldWidth);
      const wnwy = wrap(nwy, worldHeight);
      if (!exploredAt(wnwx, wnwy)) return false;
      const nk = tileKindAt(wnwx, wnwy);
      return nk !== "SEA" && nk !== "COASTAL_SEA" && nk !== "MOUNTAIN" && isHillsAt(wnwx, wnwy);
    };

    let skirtVertCount = 0;
    let skirtIdxCount = 0;
    const emitHillSkirtEdge = (
      ax: number, az: number, ay: number, ar: number, ag: number, ab: number,
      bx: number, bz: number, by: number, br: number, bg: number, bb: number
    ): void => {
      if (skirtVertCount + 4 > maxHillSkirtEdges * 4) return;
      const base = skirtVertCount;
      const p = base * 3;
      skirtPositions[p + 0] = ax; skirtPositions[p + 1] = ay; skirtPositions[p + 2] = az;
      skirtPositions[p + 3] = bx; skirtPositions[p + 4] = by; skirtPositions[p + 5] = bz;
      skirtPositions[p + 6] = ax; skirtPositions[p + 7] = SKIRT_BOTTOM_Y; skirtPositions[p + 8] = az;
      skirtPositions[p + 9] = bx; skirtPositions[p + 10] = SKIRT_BOTTOM_Y; skirtPositions[p + 11] = bz;
      skirtColors[p + 0] = ar; skirtColors[p + 1] = ag; skirtColors[p + 2] = ab;
      skirtColors[p + 3] = br; skirtColors[p + 4] = bg; skirtColors[p + 5] = bb;
      skirtColors[p + 6] = ar * SKIRT_SHADE; skirtColors[p + 7] = ag * SKIRT_SHADE; skirtColors[p + 8] = ab * SKIRT_SHADE;
      skirtColors[p + 9] = br * SKIRT_SHADE; skirtColors[p + 10] = bg * SKIRT_SHADE; skirtColors[p + 11] = bb * SKIRT_SHADE;
      // Flat quad normal, same approximation as the main grid's own skirt:
      // perpendicular to the top edge in the XZ plane, ignoring the
      // (usually tiny) top-edge Y slope — a thin wall seen edge-on doesn't
      // need more.
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const nx = dz / len;
      const nz = -dx / len;
      skirtNormals[p + 0] = nx; skirtNormals[p + 1] = 0; skirtNormals[p + 2] = nz;
      skirtNormals[p + 3] = nx; skirtNormals[p + 4] = 0; skirtNormals[p + 5] = nz;
      skirtNormals[p + 6] = nx; skirtNormals[p + 7] = 0; skirtNormals[p + 8] = nz;
      skirtNormals[p + 9] = nx; skirtNormals[p + 10] = 0; skirtNormals[p + 11] = nz;
      skirtIndices[skirtIdxCount++] = base + 0;
      skirtIndices[skirtIdxCount++] = base + 2;
      skirtIndices[skirtIdxCount++] = base + 1;
      skirtIndices[skirtIdxCount++] = base + 1;
      skirtIndices[skirtIdxCount++] = base + 2;
      skirtIndices[skirtIdxCount++] = base + 3;
      skirtVertCount += 4;
    };

    for (let dj = 0; dj < spanY; dj += 1) {
      for (let di = 0; di < spanX; di += 1) {
        const wx = wrap(camX + offsetX + di, worldWidth);
        const wy = wrap(camY + offsetY + dj, worldHeight);
        if (!exploredAt(wx, wy)) continue;
        const kind = tileKindAt(wx, wy);
        if (kind === "SEA" || kind === "COASTAL_SEA" || kind === "MOUNTAIN" || !isHillsAt(wx, wy)) continue;
        if (vertCount + vertsPerTile > maxTiles * vertsPerTile || idxCount + indicesPerTile > indices.length) continue;

        const peak = hillPeakBonus();
        const tileX = offsetX + di;
        const tileZ = offsetY + dj;
        // Chosen once per tile (not per vertex below) — see hillBumpsAt's
        // own comment on why that matters for the dense SUBDIV grid.
        const bumps = hillBumpsWithCorridorAt(wx, wy, {
          north: isHillNeighbor(wx, wy - 1),
          south: isHillNeighbor(wx, wy + 1),
          east: isHillNeighbor(wx + 1, wy),
          west: isHillNeighbor(wx - 1, wy)
        });
        const roadDirs = roadDirsAt?.(wx, wy);
        // This dome's own ground elevation/colour, used as flatCorner's
        // last-resort fallback (see its comment) instead of hardcoded black.
        const [ownR, ownG, ownB] = heightfieldTileColor(kind, terrainShadeVariantAt(wx, wy));
        const ownFallback = {
          e: heightfieldFlatTileElevation(wx, wy, kind),
          r: ownR / 255,
          g: ownG / 255,
          b: ownB / 255,
          t: kind === "TUNDRA" || kind === "SNOW" ? 1 : 0
        };
        // This tile's 4 real corner values (height + colour), matching
        // the main grid exactly.
        const cTL = flatCorner(wx, wy, ownFallback);
        const cTR = flatCorner(wx + 1, wy, ownFallback);
        const cBL = flatCorner(wx, wy + 1, ownFallback);
        const cBR = flatCorner(wx + 1, wy + 1, ownFallback);
        // Forest-floor halo at the same corners as the main grid: without it a
        // hill beside a wood stayed bright inside darkened grass, a square
        // outline of straight lines round every such hill tile.
        const fTL = forestAt(wx, wy);
        const fTR = forestAt(wx + 1, wy);
        const fBL = forestAt(wx, wy + 1);
        const fBR = forestAt(wx + 1, wy + 1);

        // Same 4-cardinal-neighbour pattern as the main grid's own skirt
        // pass (client-map-3d-heightfield.ts): a wall wherever this tile's
        // edge borders a hole, using the tile's own real corner data so the
        // wall's top edge lines up with the dome exactly, no seam.
        if (isHole(wx, wy - 1)) emitHillSkirtEdge(tileX, tileZ, cTL.e, cTL.r, cTL.g, cTL.b, tileX + 1, tileZ, cTR.e, cTR.r, cTR.g, cTR.b);
        if (isHole(wx, wy + 1)) emitHillSkirtEdge(tileX, tileZ + 1, cBL.e, cBL.r, cBL.g, cBL.b, tileX + 1, tileZ + 1, cBR.e, cBR.r, cBR.g, cBR.b);
        if (isHole(wx - 1, wy)) emitHillSkirtEdge(tileX, tileZ + 1, cBL.e, cBL.r, cBL.g, cBL.b, tileX, tileZ, cTL.e, cTL.r, cTL.g, cTL.b);
        if (isHole(wx + 1, wy)) emitHillSkirtEdge(tileX + 1, tileZ, cTR.e, cTR.r, cTR.g, cTR.b, tileX + 1, tileZ + 1, cBR.e, cBR.r, cBR.g, cBR.b);

        let bestY = -Infinity;
        let localX = 0;
        let localZ = 0;
        const base = vertCount;
        for (let b = 0; b <= SUBDIV; b += 1) {
          for (let a = 0; a <= SUBDIV; a += 1) {
            const u = a / SUBDIV - 0.5;
            const v = b / SUBDIV - 0.5;
            const fx = u + 0.5;
            const fz = v + 0.5;
            // Bilinear blend of the 4 real corners, for both height and
            // colour, then the dome bump added on top of the ground level.
            const eTop = cTL.e + (cTR.e - cTL.e) * fx;
            const eBottom = cBL.e + (cBR.e - cBL.e) * fx;
            const groundY = eTop + (eBottom - eTop) * fz;
            const rTop = cTL.r + (cTR.r - cTL.r) * fx;
            const rBottom = cBL.r + (cBR.r - cBL.r) * fx;
            const cr = rTop + (rBottom - rTop) * fz;
            const gTop = cTL.g + (cTR.g - cTL.g) * fx;
            const gBottom = cBL.g + (cBR.g - cBL.g) * fx;
            const cg = gTop + (gBottom - gTop) * fz;
            const bTop = cTL.b + (cTR.b - cTL.b) * fx;
            const bBottom = cBL.b + (cBR.b - cBL.b) * fx;
            const cb = bTop + (bBottom - bTop) * fz;
            const tTop = cTL.t + (cTR.t - cTL.t) * fx;
            const tBottom = cBL.t + (cBR.t - cBL.t) * fx;
            const ct = tTop + (tBottom - tTop) * fz;

            const vi = vertCount;
            const p = vi * 3;
            const bumpHeight = hillShapeHeight(u, v, bumps, wx, wy, roadDirs);
            positions[p + 0] = tileX + 0.5 + u;
            positions[p + 1] = groundY + peak * bumpHeight;
            positions[p + 2] = tileZ + 0.5 + v;
            // Keep the entire footing inside this tile, excluding seam vertices.
            if (a > 0 && b > 0 && a < SUBDIV && b < SUBDIV && positions[p + 1]! > bestY) {
              bestY = positions[p + 1]!;
              localX = u;
              localZ = v;
            }
            colors[p + 0] = cr;
            colors[p + 1] = cg;
            colors[p + 2] = cb;
            tundraZones[vi] = ct;
            const fTop = fTL + (fTR - fTL) * fx;
            forestZones[vi] = fTop + (fBL + (fBR - fBL) * fx - fTop) * fz;
            rockZones[vi] = bumpHeight; // biome colour above is untouched
            // World-tile-coordinate UV (matches the main heightfield's
            // convention) so the shared material's painted texture blend
            // samples the same painterly grass/sand look, not a flat tint.
            const uvi = vi * 2;
            uvs[uvi + 0] = camX + tileX + 0.5 + u;
            uvs[uvi + 1] = camY + tileZ + 0.5 + v;
            vertCount += 1;
          }
        }
        summits.set(`${wx},${wy}`, { localX, localZ, surfaceY: bestY });
        for (let b = 0; b < SUBDIV; b += 1) {
          for (let a = 0; a < SUBDIV; a += 1) {
            const rowStride = SUBDIV + 1;
            const i0 = base + b * rowStride + a;
            const i1 = i0 + 1;
            const i2 = i0 + rowStride;
            const i3 = i2 + 1;
            indices[idxCount++] = i0;
            indices[idxCount++] = i2;
            indices[idxCount++] = i1;
            indices[idxCount++] = i1;
            indices[idxCount++] = i2;
            indices[idxCount++] = i3;
          }
        }
      }
    }

    accumulateHeightfieldNormals(positions, indices, idxCount, normals, vertCount);

    // Ranged upload: this dome buffer is sized for maxHillTiles (the worst
    // case of every visible tile being a hill), but only vertCount/idxCount
    // of it was actually written this rebuild. An unranged needsUpdate here
    // reuploads the whole preallocated buffer via bufferSubData every
    // rebuild — which fires on every frame of a zoom gesture as the visible
    // tile set changes — regardless of how few hill tiles are actually in
    // view. Same cost pattern the skirt buffer below and
    // client-map-3d-ownership-overlay.ts's commit() had to be scoped to
    // avoid; profiling a zoom gesture showed bufferSubData dominating main
    // thread time here too.
    // Ranged upload helper: only the freshly-written prefix of a
    // preallocated attribute is marked dirty, not the whole buffer — see the
    // comment above this block for why that matters on a zoom gesture.
    const commitRange = (attr: BufferAttribute | undefined, itemCount: number): void => {
      if (!attr) return;
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, itemCount);
      attr.needsUpdate = true;
    };
    commitRange(geometry.getAttribute("position") as BufferAttribute | undefined, vertCount * 3);
    commitRange(geometry.getAttribute("color") as BufferAttribute | undefined, vertCount * 3);
    commitRange(geometry.getAttribute("uv") as BufferAttribute | undefined, vertCount * 2);
    commitRange(geometry.getAttribute("normal") as BufferAttribute | undefined, vertCount * 3);
    commitRange(geometry.getAttribute("tundraZone") as BufferAttribute | undefined, vertCount);
    commitRange(geometry.getAttribute("forestZone") as BufferAttribute | undefined, vertCount);
    commitRange(geometry.getAttribute("rockZone") as BufferAttribute | undefined, vertCount);
    const indexAttr = geometry.index;
    if (indexAttr) {
      indexAttr.clearUpdateRanges();
      indexAttr.addUpdateRange(0, idxCount);
      indexAttr.needsUpdate = true;
    }
    geometry.setDrawRange(0, idxCount);
    const skirtItemCount = skirtVertCount * 3;
    commitRange(skirtGeometry.getAttribute("position") as BufferAttribute | undefined, skirtItemCount);
    commitRange(skirtGeometry.getAttribute("color") as BufferAttribute | undefined, skirtItemCount);
    commitRange(skirtGeometry.getAttribute("normal") as BufferAttribute | undefined, skirtItemCount);
    const skirtIndexAttr = skirtGeometry.index;
    if (skirtIndexAttr) {
      skirtIndexAttr.clearUpdateRanges();
      skirtIndexAttr.addUpdateRange(0, skirtIdxCount);
      skirtIndexAttr.needsUpdate = true;
    }
    skirtGeometry.setDrawRange(0, skirtIdxCount);
  };

  // sharedMaterial is owned (and disposed) by the main heightfield, not
  // this module. skirtMaterial is owned here — it's a plain vertex-colored
  // material created fresh for this skirt, unlike sharedMaterial.
  const dispose = (): void => {
    scene.remove(mesh);
    geometry.dispose();
    scene.remove(skirtMesh);
    skirtGeometry.dispose();
    skirtMaterial.dispose();
  };

  return { mesh, rebuild, dispose, summitAt };
};

/**
 * HillTerrainRebuildInputs.forestZoneAt read from the main heightfield's
 * rendered corners (rebuilt first), so a dome's halo matches the grid's exactly.
 */
export const forestZoneFromHeightfield = (
  cornerAttributesAt: (cornerX: number, cornerZ: number, out: HeightfieldCornerAttributes) => boolean
): ((cornerWorldX: number, cornerWorldZ: number) => number) => {
  const scratch: HeightfieldCornerAttributes = { y: 0, r: 0, g: 0, b: 0, forestZone: 0, tundraZone: 0 };
  return (cornerWorldX, cornerWorldZ) => (cornerAttributesAt(cornerWorldX, cornerWorldZ, scratch) ? scratch.forestZone : 0);
};
