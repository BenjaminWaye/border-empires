import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFENDER_ROLE } from "./client-hud-v2-battle-runtime.js";

const css = readFileSync(new URL("./client-hud-v2-compact-screens.css", import.meta.url), "utf8");
const rule = (selector: string): string => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
};

describe("battle screen on phones", () => {
  it("lets house names use the card's width instead of a fixed 28vw", () => {
    expect(rule("body.hud-v2-compact .v2b-name")).not.toMatch(/max-width/);
    expect(rule("body.hud-v2-compact .v2b-side-head > span:last-child")).toMatch(/min-width:\s*0/);
  });

  it("keeps the role line and the action buttons on one line", () => {
    expect(rule("body.hud-v2-compact .v2b-role")).toMatch(/white-space:\s*nowrap/);
    expect(rule("body.hud-v2-compact .v2b-panel-actions .v2s-btn")).toMatch(/white-space:\s*nowrap/);
  });

  it("does not repeat the defender's name in the role line", () => {
    expect(DEFENDER_ROLE).toBe("DEFENDING");
  });
});
