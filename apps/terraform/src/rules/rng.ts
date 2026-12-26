/** Mulberry32, with its state kept in the game so a seed replays exactly. */
export const random = (holder: { rng: number }): number => {
  holder.rng = (holder.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(holder.rng ^ (holder.rng >>> 15), 1 | holder.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export const shuffle = <T>(holder: { rng: number }, items: readonly T[]): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random(holder) * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
};
