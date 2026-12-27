import { renownFor } from "./renown.js";

// Best results, kept in this browser only.
export type Best = { readonly points: number; readonly place: number; readonly wins?: number; readonly hard?: boolean };
export type Records = { readonly best: Readonly<Record<string, Best>>; readonly played: number; readonly won: number; readonly renown: number; /** What was last played, offered again next time. */ readonly lastShort: boolean; readonly lastQuick?: boolean; readonly lastRivals: "fair" | "gentle" | "ruthless"; readonly daily?: { readonly seed: number; readonly place: number; readonly points: number; readonly streak: number } };
export type Kind = { readonly daily: boolean; readonly ruthless: boolean; readonly gentle: boolean; readonly short: boolean; readonly quick?: boolean };
const KEY = "terraform-prototype-records";
const EMPTY: Records = { best: {}, played: 0, won: 0, renown: 0, lastShort: true, lastRivals: "gentle" };

export const readRecords = (): Records => {
  try { const stored = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Records> | null; return stored && typeof stored.played === "number" ? { ...EMPTY, ...stored } : EMPTY; } catch { return EMPTY; }
};

/** The same planet for everyone on the same calendar day. */
export const todaysSeed = (now = new Date()): number => now.getFullYear() * 10_000 + (now.getMonth() + 1) * 100 + now.getDate();
const yesterdaysSeed = (): number => { const day = new Date(); day.setDate(day.getDate() - 1); return todaysSeed(day); };

/** Short contests count for wins but not for best points, which would not compare. */
export const addRecord = (traitId: string, points: number, place: number, kind: Kind): { readonly record: boolean; readonly before: number | undefined; readonly renown: number; readonly earned: number } => {
  const old = readRecords();
  const last = old.best[traitId];
  const before = last && last.points > 0 ? last.points : undefined;
  const record = !kind.short && (before === undefined || points > before);
  const mine: Best = { points: kind.short ? last?.points ?? 0 : Math.max(points, last?.points ?? 0), place: Math.min(place, last?.place ?? 9), wins: (last?.wins ?? 0) + (place === 1 ? 1 : 0), hard: last?.hard === true || (kind.ruthless && place === 1) };
  const earned = renownFor(place, kind);
  const renown = old.renown + earned;
  const today = todaysSeed();
  const daily = !kind.daily ? old.daily : old.daily?.seed === today ? { ...old.daily, place: Math.min(place, old.daily.place), points: Math.max(points, old.daily.points) } : { seed: today, place, points, streak: old.daily?.seed === yesterdaysSeed() ? old.daily.streak + 1 : 1 };
  try { localStorage.setItem(KEY, JSON.stringify({ best: { ...old.best, [traitId]: mine }, played: old.played + 1, renown, won: old.won + (place === 1 ? 1 : 0), lastShort: kind.daily ? old.lastShort : kind.short, lastQuick: kind.daily ? old.lastQuick : kind.quick === true, lastRivals: kind.daily ? old.lastRivals : kind.gentle ? place === 1 ? "fair" : "gentle" : kind.ruthless ? "ruthless" : "fair", daily })); } catch { /* The result still shows. */ }
  return { record, before, renown, earned };
};
