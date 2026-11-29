import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (file: string): string => readFileSync(new URL(file, import.meta.url), "utf8");
const rule = (css: string, selector: string): string =>
  css.match(new RegExp(`${selector.replace(/[.#()]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";

// UI review 2026-11-28 (phone, 390px): Ranks crests at share 0 crossed the race card's border.
describe("compact frame screens", () => {
  it("insets phone Ranks tracks by at least half a crest", () => {
    const track = rule(read("./client-hud-v2-compact-screens.css"), "body.hud-v2-compact .v2r-track");
    const inset = Number(track.match(/margin:\s*0\s+(\d+)px/)?.[1]);
    expect(inset).toBeGreaterThanOrEqual(15);
  });
});
