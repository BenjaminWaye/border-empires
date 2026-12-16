import { BufferAttribute, BufferGeometry } from "three";

// A dynamic batch of flat ribbons lying on the ground, written point by point:
// `point()` appends a centreline vertex (with width and RGBA), `end()` closes
// the current strip, `commit()` uploads. Each strip's sideways direction comes
// from its neighbours in the XZ plane, so a zigzag keeps a constant width.
// Buffers are allocated once for `maxPoints` points; a strip that would overflow
// is dropped whole and counted in `droppedStrips()`. `commit()` uploads only the
// written range, and nothing at all while the batch stays empty (no Siphons on
// the map), so an idle overlay costs no GPU uploads per frame.

export type RibbonWriter = {
  readonly geometry: BufferGeometry;
  readonly begin: () => void;
  readonly point: (x: number, y: number, z: number, width: number, r: number, g: number, b: number, a: number) => void;
  readonly end: () => void;
  readonly commit: () => void;
  readonly uploads: () => number;
  readonly droppedStrips: () => number;
};

export const createRibbonWriter = (maxPoints: number): RibbonWriter => {
  const positions = new Float32Array(maxPoints * 2 * 3);
  const colors = new Float32Array(maxPoints * 2 * 4);
  const indices = new Uint32Array(maxPoints * 6);
  const geometry = new BufferGeometry();
  const positionAttr = new BufferAttribute(positions, 3);
  const colorAttr = new BufferAttribute(colors, 4);
  const indexAttr = new BufferAttribute(indices, 1);
  geometry.setAttribute("position", positionAttr);
  geometry.setAttribute("color", colorAttr);
  geometry.setIndex(indexAttr);
  geometry.setDrawRange(0, 0);

  // Pending strip: centreline points waiting for their neighbours.
  const strip: number[] = [];
  let vertexCount = 0;
  let indexCount = 0;
  let committedIndexCount = 0;
  let uploadCount = 0;
  let droppedStripCount = 0;

  const begin = (): void => {
    strip.length = 0;
    vertexCount = 0;
    indexCount = 0;
  };

  const point = (x: number, y: number, z: number, width: number, r: number, g: number, b: number, a: number): void => {
    strip.push(x, y, z, width, r, g, b, a);
  };

  const end = (): void => {
    const n = strip.length / 8;
    if (n < 2 || vertexCount + n * 2 > maxPoints * 2) {
      if (n >= 2) droppedStripCount += 1;
      strip.length = 0;
      return;
    }
    const first = vertexCount;
    for (let i = 0; i < n; i += 1) {
      const prev = Math.max(0, i - 1) * 8;
      const next = Math.min(n - 1, i + 1) * 8;
      const tx = strip[next]! - strip[prev]!;
      const tz = strip[next + 2]! - strip[prev + 2]!;
      const length = Math.hypot(tx, tz) || 1;
      const o = i * 8;
      const half = strip[o + 3]! / 2;
      const sx = (-tz / length) * half;
      const sz = (tx / length) * half;
      for (let side = 0; side < 2; side += 1) {
        const sign = side === 0 ? 1 : -1;
        const p = (vertexCount + side) * 3;
        positions[p] = strip[o]! + sx * sign;
        positions[p + 1] = strip[o + 1]!;
        positions[p + 2] = strip[o + 2]! + sz * sign;
        const c = (vertexCount + side) * 4;
        colors[c] = strip[o + 4]!;
        colors[c + 1] = strip[o + 5]!;
        colors[c + 2] = strip[o + 6]!;
        colors[c + 3] = strip[o + 7]!;
      }
      vertexCount += 2;
    }
    for (let i = 0; i < n - 1; i += 1) {
      const a = first + i * 2;
      indices[indexCount] = a;
      indices[indexCount + 1] = a + 1;
      indices[indexCount + 2] = a + 2;
      indices[indexCount + 3] = a + 1;
      indices[indexCount + 4] = a + 3;
      indices[indexCount + 5] = a + 2;
      indexCount += 6;
    }
    strip.length = 0;
  };

  const upload = (attr: BufferAttribute, count: number): void => {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, count);
    attr.needsUpdate = true;
  };

  const commit = (): void => {
    geometry.setDrawRange(0, indexCount);
    if (indexCount === 0 && committedIndexCount === 0) return;
    committedIndexCount = indexCount;
    if (indexCount === 0) return;
    upload(positionAttr, vertexCount * 3);
    upload(colorAttr, vertexCount * 4);
    upload(indexAttr, indexCount);
    uploadCount += 1;
  };

  return { geometry, begin, point, end, commit, uploads: () => uploadCount, droppedStrips: () => droppedStripCount };
};
