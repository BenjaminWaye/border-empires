import { expect, it } from "vitest";
import { tidy } from "./tidyLabels.js";

it("keeps labels apart and on the screen, the first ones first", () => {
  // Playtest, all five players: labels cover each other, and "Cindral's targ..." is cut off at the edge.
  const box = (x: number, y: number, width = 0.4) => ({ x, y, width, height: 0.1 });
  const [first, under, clear, edge, away] = tidy([box(0, 0), box(0.1, 0.05), box(0, 0.3), box(0.95, -0.5), box(1.4, 0)]);
  expect(first).toEqual({ shown: true, shift: 0 });
  expect(under?.shown).toBe(false);
  expect(clear?.shown).toBe(true);
  expect(edge?.shown).toBe(true);
  expect(0.95 + (edge?.shift ?? 0) + 0.2).toBeCloseTo(1);
  expect(away?.shown).toBe(false);
});
