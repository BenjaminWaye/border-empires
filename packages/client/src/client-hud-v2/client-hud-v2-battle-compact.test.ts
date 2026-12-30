import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { battleSides } from "./client-hud-v2-battle-runtime.js";

const css = readFileSync(new URL("./client-hud-v2-compact-screens.css", import.meta.url), "utf8");
/** Every block for `selector`, joined; fails when there is none, so a renamed selector cannot pass by default. */
const rule = (selector: string): string => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const blocks = [...css.matchAll(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, "g"))].map((m) => m[1] ?? "");
  expect(blocks.length, `no rule for ${selector}`).toBeGreaterThan(0);
  return blocks.join(";");
};

type Deps = Parameters<typeof battleSides>[0];
const deps = (names: Record<string, string>): Deps => ({
  state: {
    me: "me",
    meName: names.me ?? "",
    playerNames: new Map(Object.entries(names)),
    leaderboard: { overall: [], byTiles: [], byIncome: [], byTechs: [] },
    playerCosmetics: new Map(),
    tiles: new Map(),
    capture: undefined
  } as unknown as Deps["state"],
  ownerColor: () => "#336699"
});

describe("battle screen on phones", () => {
  it("lets house names use the card's width instead of a fixed 28vw", () => {
    expect(rule("body.hud-v2-compact .v2b-name")).not.toMatch(/max-width/);
    expect(rule("body.hud-v2-compact .v2b-side-head > span:last-child")).toMatch(/min-width:\s*0/);
  });

  it("keeps the role line on one line", () => {
    expect(rule("body.hud-v2-compact .v2b-role")).toMatch(/white-space:\s*nowrap/);
  });

  it("gives battle buttons room for their label without forcing it onto one line", () => {
    const btn = rule("body.hud-v2-compact .v2b-panel-actions .v2s-btn");
    expect(btn).toMatch(/padding:\s*0 10px/);
    expect(btn).not.toMatch(/white-space:\s*nowrap/);
  });
});

describe("battle side cards", () => {
  it("labels the defender by role only, with the House name on its own line", () => {
    const { you, them } = battleSides(deps({ me: "House Thornreach", elin: "House Saltmarsh" }), { tileKey: "4,5", defenderId: "elin" });
    expect(them.role).toBe("DEFENDING");
    expect(them.name).toBe("House Saltmarsh");
    expect(you.role).toBe("YOU · ATTACKING");
  });

  // Regression (fast playtest run 14, pt-predator): "From" followed an expansion on the other side of the player's land.
  it("says where this attack comes from, not an expansion under way elsewhere", () => {
    const at = deps({ me: "Me" });
    const from = (): string => battleSides(at, { tileKey: "4,5", defenderId: "elin" }).you.sub;
    const state = at.state as unknown as Record<string, unknown> & { tiles: Map<string, unknown> };
    state.capture = { target: { x: 21, y: 11 }, origin: { x: 20, y: 11 } };
    expect(from()).toBe("");
    state.tiles.set("3,5", { x: 3, y: 5 });
    state.attackPreview = { fromKey: "3,5", toKey: "4,5" };
    expect(from()).toBe("From (3, 5)");
    state.capture = { target: { x: 4, y: 5 }, origin: { x: 4, y: 4 } };
    expect(from()).toBe("From (4, 4)");
  });

  it("names an unknown defender Defender", () => {
    expect(battleSides(deps({ me: "Me" }), { tileKey: "4,5", defenderId: "ghost" }).them.name).toBe("Defender");
  });
});
