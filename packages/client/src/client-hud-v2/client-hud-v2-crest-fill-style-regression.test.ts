import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync(new URL("./client-hud-v2.css", import.meta.url), "utf8");
const compact = readFileSync(new URL("./client-hud-v2-compact.css", import.meta.url), "utf8");

it("lets the House insignia cover the whole crest button, not a small box inside a dark tile", () => {
  expect(css).toMatch(/\.hud-v2-crest-emblem \{[^}]*position: absolute;[^}]*inset: 0;/);
  expect(css).not.toMatch(/\.hud-v2-crest-emblem \{[^}]*width: 46px/);
  expect(compact).not.toMatch(/\.hud-v2-crest-emblem \{[^}]*width: 38px/);
  const crestRule = /\.hud-v2-crest \{([^}]*)\}/.exec(css)?.[1] ?? "";
  expect(crestRule).not.toContain("--v2-ink-solid");
});
