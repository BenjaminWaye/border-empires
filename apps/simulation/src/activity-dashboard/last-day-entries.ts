const DAY_MS = 24 * 60 * 60_000;

/**
 * The entries of the last 24 hours. The activity logs keep more than a day for each player's own Chronicle
 * (PERSONAL_ACTIVITY_WINDOW_MS); every "last 24h" figure and rule reads them through this.
 */
export const lastDayEntries = <T extends { at: number }>(entries: readonly T[], now: number): readonly T[] => {
  const cutoff = now - DAY_MS;
  return entries.length === 0 || entries[0]!.at >= cutoff ? entries : entries.filter((entry) => entry.at >= cutoff);
};
