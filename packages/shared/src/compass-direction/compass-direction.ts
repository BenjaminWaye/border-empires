// A rough bearing between two tiles, the short way round a wrapping world. y grows southwards.

export const COMPASS_DIRECTIONS = ["east", "southeast", "south", "southwest", "west", "northwest", "north", "northeast"] as const;
export type CompassDirection = (typeof COMPASS_DIRECTIONS)[number];

type Point = { x: number; y: number };

/** `to - from` on an axis of `size` tiles, the short way round. */
export const wrappedDelta = (from: number, to: number, size: number): number => {
  const delta = (((to - from) % size) + size) % size;
  return delta > size / 2 ? delta - size : delta;
};

/** The nearest of eight directions from one tile to another; undefined for the same tile. */
export const compassDirection = (from: Point, to: Point, worldWidth: number, worldHeight: number): CompassDirection | undefined => {
  const dx = wrappedDelta(from.x, to.x, worldWidth);
  const dy = wrappedDelta(from.y, to.y, worldHeight);
  if (dx === 0 && dy === 0) return undefined;
  return COMPASS_DIRECTIONS[((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];
};
