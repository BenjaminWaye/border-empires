// Time left for a regiment (training, marching) as the Regiments card and the flag menu say it: "45s", "1m 05s",
// "12m". Training takes a minute and marching 2 s a tile, so whole minutes say too little.
export const regimentTimeLeft = (ms: number): string => {
  const total = Math.max(0, Math.ceil(ms / 1_000));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  if (m >= 10) return `${m}m`;
  return m > 0 ? `${m}m ${String(sec).padStart(2, "0")}s` : `${sec}s`;
};
