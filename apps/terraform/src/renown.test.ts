import { describe, expect, it } from "vitest";
import { renownFor, titleFor } from "./renown.js";

const kind = { daily: false, ruthless: false, gentle: false, short: true };
describe("renown", () => {
  it("pays every finish, more for a better place and harder rivals", () => {
    expect(renownFor(8, kind)).toBeGreaterThan(0);
    expect(renownFor(1, kind)).toBeGreaterThan(renownFor(2, kind));
    expect(renownFor(1, { ...kind, ruthless: true })).toBeGreaterThan(renownFor(1, kind));
    expect(renownFor(1, { ...kind, gentle: true })).toBeLessThan(renownFor(1, kind));
  });
  it("names the next title and how far away it is", () => {
    expect(titleFor(0)).toMatchObject({ title: "Settler", next: { title: "Surveyor", left: 60 }, part: 0 });
    expect(titleFor(105)).toMatchObject({ title: "Surveyor", next: { left: 45 }, part: 0.5 });
    expect(titleFor(99_999)).toMatchObject({ part: 1 });
  });
});
