import type { Game } from "./rules/types.js";

const KEY = "terraform-prototype-v2";
type Hot = { readonly data?: unknown; readonly snapshot?: (take: () => unknown) => void };
const hot = (globalThis as { claude?: { hot?: Hot } }).claude?.hot;

// Kept in this browser only. Storage can be missing in a private window, so it is never required.
export const save = (game: Game | undefined): void => {
  try { if (game) localStorage.setItem(KEY, JSON.stringify(game)); else localStorage.removeItem(KEY); } catch { /* The game still plays. */ }
};
const isGame = (value: unknown): value is Game => typeof value === "object" && value !== null && "hexes" in value && "houses" in value && "phase" in value && value.phase === "day" && "lastDay" in value;
export const load = (): Game | undefined => {
  if (isGame(hot?.data)) return hot.data;
  try { const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null"); return isGame(stored) ? stored : undefined; } catch { return undefined; }
};
export const keepAcrossReloads = (current: () => Game | undefined): void => hot?.snapshot?.(() => current() ?? null);
