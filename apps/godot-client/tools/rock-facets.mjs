// Cuts the baked rock into flat faces. The carved height is a smooth, eroded
// surface; drawn large it reads as soft clay. Here the rock is rebuilt as a
// net of flat triangles: corner points are dropped on the rock (pulled onto
// its ridges and gullies where it has them), joined into triangles, and the
// height everywhere is read off those triangles. Faces meet in sharp creases
// and the surface has no steps.
//
// The corner table is written out, and the shader finds each pixel's own
// triangle from it (shaders/rock_massif.gdshader, face_at), so a crease is as
// sharp as the screen however far the baked maps are stretched.

/** Whole-number hash to 0..1; identical to cell_hash in the rock shader. */
export const cellHash = (x, z, salt) => {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1) ^ Math.imul(salt, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

// A corner may sit this far from the middle of its cell (in cells). Under
// half, so the four-cornered patches between corners never fold over.
const REACH = 0.3;

/**
 * Replaces `height` (rise in tiles, `width` x `depth` samples, `cells` per
 * tile, starting at tile minX,minZ) by flat triangles, `perTile` corners
 * across a tile. Returns the corner table as RGBA half floats: offset from the
 * cell's middle (x, z, in cells), height, and which way the patch that starts
 * at this corner is split (1: this corner to the far one; 2: the other way).
 */
export const facetRock = ({ height, width, depth, cells, minX, minZ, sizeX, sizeZ }, perTile, smooth, snap) => {
  const originX = minX * perTile - 2;
  const originZ = minZ * perTile - 2;
  const tableWide = sizeX * perTile + 4;
  const tableDeep = sizeZ * perTile + 4;
  // The carve is full of small steps and teeth; corners dropped on those would
  // make a net of spikes. Read the rock's broad form instead: each point the
  // mean of its surroundings (two passes of a running mean, rows then columns).
  const reach = Math.max(1, Math.round((cells / perTile) * smooth));
  const carved = height.slice();
  const line = new Float32Array(Math.max(width, depth));
  for (let pass = 0; pass < 2; pass += 1) {
    for (let r = 0; r < depth; r += 1) {
      for (let c = 0; c < width; c += 1) line[c] = carved[r * width + c];
      let sum = 0;
      for (let c = -reach; c <= reach; c += 1) sum += line[Math.max(0, Math.min(width - 1, c))];
      for (let c = 0; c < width; c += 1) {
        carved[r * width + c] = sum / (2 * reach + 1);
        sum += line[Math.min(width - 1, c + reach + 1)] - line[Math.max(0, c - reach)];
      }
    }
    for (let c = 0; c < width; c += 1) {
      for (let r = 0; r < depth; r += 1) line[r] = carved[r * width + c];
      let sum = 0;
      for (let r = -reach; r <= reach; r += 1) sum += line[Math.max(0, Math.min(depth - 1, r))];
      for (let r = 0; r < depth; r += 1) {
        carved[r * width + c] = sum / (2 * reach + 1);
        sum += line[Math.min(depth - 1, r + reach + 1)] - line[Math.max(0, r - reach)];
      }
    }
  }
  // Blurring spreads the rock past its own foot; outside the carve stays bare.
  for (let i = 0; i < carved.length; i += 1) if (height[i] <= 0.02) carved[i] = 0;
  const read = (c, r) => (c < 0 || r < 0 || c >= width || r >= depth ? 0 : carved[r * width + c]);
  // Carved height at a point given in cells of the corner grid.
  const carvedAt = (fx, fz) => {
    const gc = (fx / perTile - minX) * cells;
    const gr = (fz / perTile - minZ) * cells;
    const c = Math.floor(gc);
    const r = Math.floor(gr);
    const u = gc - c;
    const v = gr - r;
    return (read(c, r) * (1 - u) + read(c + 1, r) * u) * (1 - v) + (read(c, r + 1) * (1 - u) + read(c + 1, r + 1) * u) * v;
  };
  // How sharply the rock bends at a sample: high on a ridge line or in a gully.
  const far = Math.max(2, Math.round(cells / perTile / 2));
  const bend = (c, r) => Math.abs(read(c - far, r) + read(c + far, r) + read(c, r - far) + read(c, r + far) - 4 * read(c, r));
  const table = new Float16Array(tableWide * tableDeep * 4);
  const cornerX = new Float32Array(tableWide * tableDeep);
  const cornerZ = new Float32Array(tableWide * tableDeep);
  const cornerH = new Float32Array(tableWide * tableDeep);
  const samplesPerCell = cells / perTile;
  for (let tz = 0; tz < tableDeep; tz += 1) {
    for (let tx = 0; tx < tableWide; tx += 1) {
      const cx = tx + originX;
      const cz = tz + originZ;
      let offX = (cellHash(cx, cz, 11) * 2 - 1) * REACH;
      let offZ = (cellHash(cx, cz, 12) * 2 - 1) * REACH;
      // Pull the corner onto the sharpest bend within its reach.
      const midC = ((cx + 0.5) / perTile - minX) * cells;
      const midR = ((cz + 0.5) / perTile - minZ) * cells;
      const span = Math.floor(REACH * samplesPerCell);
      let sharpest = snap;
      for (let dr = -span; dr <= span; dr += 1) {
        for (let dc = -span; dc <= span; dc += 1) {
          const c = Math.round(midC) + dc;
          const r = Math.round(midR) + dr;
          if (read(c, r) <= 0.05) continue;
          const sharp = bend(c, r) * (0.85 + 0.3 * cellHash(c, r, 14));
          if (sharp > sharpest) {
            sharpest = sharp;
            offX = Math.max(-REACH, Math.min(REACH, (c - midC) / samplesPerCell));
            offZ = Math.max(-REACH, Math.min(REACH, (r - midR) / samplesPerCell));
          }
        }
      }
      const k = tz * tableWide + tx;
      const px = cx + 0.5 + offX;
      const pz = cz + 0.5 + offZ;
      const rise = carvedAt(px, pz);
      cornerX[k] = px;
      cornerZ[k] = pz;
      cornerH[k] = rise < 0.05 ? 0 : rise;
      table[k * 4] = offX;
      table[k * 4 + 1] = offZ;
      table[k * 4 + 2] = cornerH[k];
    }
  }
  // Half floats round the corners a little; build from the rounded values so
  // the mesh and the shader agree exactly.
  for (let k = 0; k < cornerH.length; k += 1) {
    cornerX[k] = (k % tableWide) + originX + 0.5 + table[k * 4];
    cornerZ[k] = Math.floor(k / tableWide) + originZ + 0.5 + table[k * 4 + 1];
    cornerH[k] = table[k * 4 + 2];
  }
  const fill = (a, b, c) => {
    const ax = cornerX[a];
    const az = cornerZ[a];
    const bx = cornerX[b];
    const bz = cornerZ[b];
    const cxx = cornerX[c];
    const czz = cornerZ[c];
    const ha = cornerH[a];
    const hb = cornerH[b];
    const hc = cornerH[c];
    const area = (bx - ax) * (czz - az) - (cxx - ax) * (bz - az);
    if (Math.abs(area) < 1e-9) return;
    const toSample = (f, min) => (f / perTile - min) * cells;
    const c0 = Math.max(0, Math.ceil(toSample(Math.min(ax, bx, cxx), minX)));
    const c1 = Math.min(width - 1, Math.floor(toSample(Math.max(ax, bx, cxx), minX)));
    const r0 = Math.max(0, Math.ceil(toSample(Math.min(az, bz, czz), minZ)));
    const r1 = Math.min(depth - 1, Math.floor(toSample(Math.max(az, bz, czz), minZ)));
    for (let r = r0; r <= r1; r += 1) {
      const pz = (minZ + r / cells) * perTile;
      for (let col = c0; col <= c1; col += 1) {
        const px = (minX + col / cells) * perTile;
        const wb = ((px - ax) * (czz - az) - (cxx - ax) * (pz - az)) / area;
        const wc = ((bx - ax) * (pz - az) - (px - ax) * (bz - az)) / area;
        const wa = 1 - wb - wc;
        if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
        height[r * width + col] = wa * ha + wb * hb + wc * hc;
      }
    }
  };
  for (let tz = 0; tz < tableDeep - 1; tz += 1) {
    for (let tx = 0; tx < tableWide - 1; tx += 1) {
      const a = tz * tableWide + tx;
      const b = a + 1;
      const c = a + tableWide;
      const d = c + 1;
      // Split the patch the way that stays closer to the carved rock.
      const nearSplit = Math.abs((cornerH[a] + cornerH[d]) / 2 - carvedAt((cornerX[a] + cornerX[d]) / 2, (cornerZ[a] + cornerZ[d]) / 2));
      const farSplit = Math.abs((cornerH[b] + cornerH[c]) / 2 - carvedAt((cornerX[b] + cornerX[c]) / 2, (cornerZ[b] + cornerZ[c]) / 2));
      if (nearSplit <= farSplit) {
        table[a * 4 + 3] = 1;
        fill(a, b, d);
        fill(a, d, c);
      } else {
        table[a * 4 + 3] = 2;
        fill(a, b, c);
        fill(b, d, c);
      }
    }
  }
  return { table, width: tableWide, depth: tableDeep, originX, originZ, perTile };
};
