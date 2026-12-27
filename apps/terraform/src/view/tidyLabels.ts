// Keeps the words on the map readable: none over another, none cut off by the edge of the screen.
export type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
export type Laid = { readonly shown: boolean; /** How far to the right it moves to stay on screen, in the same units as the boxes. */ readonly shift: number };

/** Boxes are given by their middles, most important first, on a screen that runs from -1 to 1. Whatever would cover an earlier one is left out. */
export const tidy = (boxes: readonly Box[]): readonly Laid[] => {
  const kept: Box[] = [];
  return boxes.map((box) => {
    const { x, y, width, height } = box;
    // One whose hex is off screen has nothing to point at.
    if (Math.abs(x) > 1 || Math.abs(y) > 1) return { shown: false, shift: 0 };
    const room = Math.max(0, 1 - width / 2);
    const shift = Math.max(-room, Math.min(room, x)) - x;
    const placed = { ...box, x: x + shift };
    if (kept.some((other) => Math.abs(other.x - placed.x) < (other.width + width) / 2 && Math.abs(other.y - y) < (other.height + height) / 2)) return { shown: false, shift: 0 };
    kept.push(placed);
    return { shown: true, shift };
  });
};
