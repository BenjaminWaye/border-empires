// The "I'm done" crown's shape, and what the phone sheet clears out of its way.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { doneCrownSvg } from "./client-hud-v2-done-crown.js";

it("clears Explore and the other foot buttons off the phone sheet", () => {
  const css = readFileSync(fileURLToPath(new URL("./client-hud-v2-done.css", import.meta.url)), "utf8");
  const rule = /body\.hud-v2-compact\.hud-v2-done-open :is\(([^)]*)\) \{ display: none !important; \}/.exec(css)?.[1] ?? "";
  for (const id of [".hud-v2-orb-slot", "#scout-drone-pill", "#scout-drone-dock", "#hud-explain-callout"]) expect(rule).toContain(id);
});

it("keeps the phone crown on the screen, whose edge is 8px from the orb", () => {
  const frame = /class="hud-v2-done-band" d="([^"]+)"/.exec(doneCrownSvg(true))?.[1] ?? "";
  // The outline's points, without the arcs' radii.
  const xs = [...frame.replace(/A\S+ \S+ \S+ \S+ \S+/g, "").matchAll(/(-?\d+\.\d) -?\d+\.\d/g)].map((m) => Number(m[1]));
  expect(xs.length).toBeGreaterThan(6);
  expect(Math.max(...xs)).toBeLessThanOrEqual(50);
});
