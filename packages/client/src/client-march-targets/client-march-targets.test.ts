import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import type { Tile } from "../client-types.js";
import { marchTargets, marchTargetsHtml, nearestFartherTarget, targetRewardText, resetMarchTargetsForTest, unreachableTargetText, type MarchTargetsState } from "./client-march-targets.js";

const NOW = 1_000_000;
const world = (enemies: Array<Partial<Tile> & { x: number; y: number }>, more: Partial<MarchTargetsState> = {}): MarchTargetsState => {
  const tiles = new Map<string, Tile>();
  for (let x = 0; x < 45; x += 1) for (let y = 5; y < 16; y += 1) tiles.set(`${x},${y}`, { x, y, terrain: "LAND", ...(x <= 5 ? { ownerId: "me", ownershipState: "SETTLED" } : {}) } as Tile);
  for (const e of enemies) tiles.set(`${e.x},${e.y}`, { terrain: "LAND", ownerId: "ai-1", ownershipState: "SETTLED", ...e } as Tile);
  return { me: "me", tiles, playerNames: new Map([["ai-1", "House Saltmarsh"]]), allies: [], activeTruces: [], ...more } as MarchTargetsState;
};
const town = (name: string): Partial<Tile> => ({ town: { name, populationTier: "TOWN" } as unknown as NonNullable<Tile["town"]> });

// Six-player playtest 2026-12-29, pt-warlord: "What do I attack?" with a neighbour 12 tiles away.
describe("marchTargets", () => {
  beforeEach(resetMarchTargetsForTest);

  // Six-player playtest 2027-01-01 (pt-oldphone): the camp's button ran off the right edge of a 375-wide screen.
  it("lets a long target wrap inside the screen", () => {
    const css = readFileSync(new URL("./client-march-targets.css", import.meta.url), "utf8");
    expect(css).not.toContain("nowrap");
    // The shared button is 44px tall, and two lines spilled out of it (six-player playtest round 18, pt-warlord, pt-predator).
    expect(css).toMatch(/\.v2s-btn\.march-target \{ height: auto;/);
    expect(css).toContain("#placement-overlay .march-target { white-space: normal; }");
    expect(css).toMatch(/\.march-target \{[^}]*flex-wrap: wrap/);
    expect(css).toMatch(/\.march-targets \{[^}]*minmax\(0, 1fr\)/);
  });

  it("names the nearest places first, with the way there", () => {
    const targets = marchTargets(world([{ x: 7, y: 10 }, { x: 20, y: 10, ...town("Far") }, { x: 12, y: 10, ...town("Near") }]), { x: 5, y: 10 }, NOW);
    expect(targets.map((t) => t.label)).toEqual(["Near · House Saltmarsh", "Far · House Saltmarsh"]);
    expect(targets[0]).toMatchObject({ x: 12, y: 10, tiles: 7 });
    expect(targets[0]!.arrival).toMatch(/^~/);
  });

  it("falls back to the nearest enemy land when nothing stands on any", () => {
    expect(marchTargets(world([{ x: 14, y: 10 }, { x: 9, y: 10 }]), { x: 5, y: 10 }, NOW)).toMatchObject([{ x: 9, y: 10, label: "Land · House Saltmarsh" }]);
  });

  // Round 19 (pt-predator): a rival's town just taken, and the list named only a camp 15 tiles behind.
  it("puts a rival's land before another enemy's far place, unless something of that rival is listed", () => {
    const camp = { x: 20, y: 10, ownerId: "ai-2", ...town("Elsewhere") };
    const labels = (enemies: Parameters<typeof world>[0]): string[] => marchTargets(world(enemies), { x: 5, y: 10 }, NOW).map((t) => t.label);
    expect(labels([{ x: 7, y: 10 }, camp])).toEqual(["Land · House Saltmarsh", "Elsewhere"]);
    expect(labels([{ x: 7, y: 10 }, camp, { x: 24, y: 10, ...town("Theirs") }])).toEqual(["Elsewhere", "Theirs · House Saltmarsh"]);
    // Land farther off than the place adds nothing.
    expect(labels([{ x: 22, y: 10 }, camp])).toEqual(["Elsewhere"]);
  });

  // Round 20 (pt-predator): a town and a tower stood before the army, and the only button said "Land · House Emberwick".
  it("lists a rival's tower, and a town nobody holds once flags take regiments", () => {
    const state = world([{ x: 7, y: 10 }, { x: 9, y: 10, economicStructure: { ownerId: "ai-1", type: "RELAY_BEACON", status: "active" } as NonNullable<Tile["economicStructure"]> }, { x: 12, y: 10, ...town("Steamerlock"), ownerId: undefined as never, ownershipState: undefined as never }]);
    const labels = (): string[] => marchTargets(state, { x: 5, y: 10 }, NOW).map((t) => t.label);
    expect(labels()).toEqual(["Relay Beacon · House Saltmarsh"]);
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] });
    expect(labels()).toEqual(["Relay Beacon · House Saltmarsh", "Steamerlock · unclaimed"]);
    resetClientRegiments();
  });

  it("leaves out friends, truces and what a march can't reach", () => {
    const enemy = [{ x: 12, y: 10, ...town("Near") }];
    expect(marchTargets(world(enemy, { allies: ["ai-1"] }), { x: 5, y: 10 }, NOW)).toEqual([]);
    expect(marchTargets(world(enemy, { activeTruces: [{ otherPlayerId: "ai-1", endsAt: NOW + 1 }] as never }), { x: 5, y: 10 }, NOW)).toEqual([]);
    expect(marchTargets(world([{ x: 40, y: 10, ...town("Too far") }]), { x: 5, y: 10 }, NOW)).toEqual([]);
  });

  // Six-player playtest 2027-01-01 (pt-predator): eight regiments and "No enemy you have seen within 30 tiles".
  it("knows the nearest place past march range", () => {
    const state = world([{ x: 44, y: 10, ...town("Farthest") }, { x: 40, y: 10, ...town("Too far") }, { x: 12, y: 10, ...town("Near") }]);
    expect(nearestFartherTarget(state, { x: 5, y: 10 }, NOW)).toEqual({ x: 40, y: 10, label: "Too far · House Saltmarsh", tiles: 35 });
    expect(nearestFartherTarget(world([]), { x: 5, y: 10 }, NOW)).toBeUndefined();
  });

  // Six-player playtest 2027-01-04 (pt-warlord): "No enemy in sight" over a rival's border across a lake.
  it("names an enemy in range that no march reaches, and how to cross", () => {
    const state = world([{ x: 21, y: 10 }]);
    for (let y = 5; y < 16; y += 1) state.tiles.delete(`12,${y}`);
    for (let y = 0; y < 320; y += 1) for (const x of [12, 44]) state.tiles.set(`${x},${y}`, { x, y, terrain: "SEA" } as Tile);
    expect(marchTargets(state, { x: 5, y: 10 }, NOW)).toEqual([]);
    expect(unreachableTargetText(state, { x: 5, y: 10 }, NOW)).toBe("Land · House Saltmarsh, 16 tiles away: no land route. Armies cross water at docks or by Aether Bridge (Tideway Lattice Module, an Aether Tower, and the far shore in a drone's sight).");
    resetMarchTargetsForTest();
    expect(unreachableTargetText(world([{ x: 23, y: 10 }]), { x: 5, y: 10 }, NOW)).toBe("");
    resetMarchTargetsForTest();
    expect(unreachableTargetText(world([]), { x: 5, y: 10 }, NOW)).toBe("");
  });

  it("says what a camp pays, and nothing for a town", () => {
    const state = world([{ x: 12, y: 10, ownerId: "barbarian-1" }, { x: 14, y: 10, ...town("Near") }]);
    expect(targetRewardText(state, { x: 12, y: 10 })).toBe("+10 coin");
    expect(targetRewardText({ ...state, domainIds: ["afc-vanguard-1"] }, { x: 12, y: 10 })).toBe("+35 coin");
    expect(targetRewardText(state, { x: 14, y: 10 })).toBe("");
  });

  it("escapes names", () => {
    expect(marchTargetsHtml([{ x: 1, y: 2, label: "<b>", tiles: 3, arrival: "~5s" }])).toContain("&lt;b&gt;");
  });
});
