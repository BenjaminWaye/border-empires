// Regression (fast playtest run 12, pt-grandparent, pt-techtree): long names in the Manifest tree were cut mid-letter at
// the unlock icons, as a flex box takes no ellipsis. They wrap onto a second line.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("gives a Manifest name two lines, with an ellipsis past them", () => {
  const css = readFileSync(new URL("./client-hud-v2-screens.css", import.meta.url), "utf8");
  const rule = css.match(/\n\.v2m-name \{[^}]*\}/)?.[0] ?? "";
  expect(rule).toContain("-webkit-line-clamp: 2");
  expect(rule).not.toContain("nowrap");
});
