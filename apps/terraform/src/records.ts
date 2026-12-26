// Best results, kept in this browser only.
export type Records = { readonly best: Readonly<Record<string, { readonly points: number; readonly place: number }>>; readonly played: number; readonly won: number };
const KEY = "terraform-prototype-records";
const EMPTY: Records = { best: {}, played: 0, won: 0 };

export const readRecords = (): Records => {
  try { const stored = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Records> | null; return stored && typeof stored.played === "number" ? { ...EMPTY, ...stored } : EMPTY; } catch { return EMPTY; }
};
export const addRecord = (traitId: string, points: number, place: number): { readonly record: boolean; readonly before: number | undefined } => {
  const old = readRecords();
  const before = old.best[traitId];
  const record = before === undefined || points > before.points;
  const best = { ...old.best, [traitId]: { points: Math.max(points, before?.points ?? 0), place: Math.min(place, before?.place ?? 9) } };
  try { localStorage.setItem(KEY, JSON.stringify({ best, played: old.played + 1, won: old.won + (place === 1 ? 1 : 0) })); } catch { /* The result still shows. */ }
  return { record, before: before?.points };
};

/** The same planet for everyone on the same calendar day. */
export const todaysSeed = (now = new Date()): number => now.getFullYear() * 10_000 + (now.getMonth() + 1) * 100 + now.getDate();
