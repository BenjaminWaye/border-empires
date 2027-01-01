import { readFileSync } from "node:fs";
import { requiredTechIdsForAbility } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";
import { createInitialState, type ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import {
  AETHER_BRIDGE_NEEDS,
  NO_LAND_ROUTE_REASON,
  SEND_ANYWAY_LABEL,
  integrityAfterCaptureLine,
  marchClaimsGate,
  marchGoGate,
  marchPoolLine,
  marchPoolNeed,
  marchRouteSteps,
  openSidesDelta,
  regimentMarchPoolLine
} from "./client-march-sheet-truth.js";

const stateWith = (tiles: Tile[]): ClientState => {
  const state = createInitialState();
  state.me = "me";
  state.tiles = new Map(tiles.map((tile) => [`${tile.x},${tile.y}`, tile]));
  return state;
};

/** Known sea all round (x, y) at Chebyshev distance 2: an island the flood can't leave. */
const seaRing = (cx: number, cy: number): Tile[] => {
  const out: Tile[] = [];
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) out.push({ x: cx + dx, y: cy + dy, terrain: "SEA" });
  }
  return out;
};

describe("marchRouteSteps", () => {
  it("counts the route steps over land", () => {
    expect(marchRouteSteps(stateWith([]), { x: 10, y: 10 }, { x: 15, y: 10 })).toBe(5);
  });

  it("finds no route to an island ringed by water", () => {
    expect(marchRouteSteps(stateWith(seaRing(50, 50)), { x: 44, y: 50 }, { x: 50, y: 50 })).toBeUndefined();
  });
});

describe("marchGoGate", () => {
  // Six-player playtest 2027-01-06 (pt-predator): the line named the bridge, and the player bought another Manifest for it.
  it("names the Manifest that gives an Aether Bridge", () => {
    const { techs } = JSON.parse(readFileSync(new URL("../../../game-domain/data/tech-tree.json", import.meta.url), "utf8")) as { techs: Array<{ id: string; name: string }> };
    for (const id of requiredTechIdsForAbility("aether_bridge")) expect(AETHER_BRIDGE_NEEDS).toContain(techs.find((tech) => tech.id === id)?.name);
    expect(NO_LAND_ROUTE_REASON).toContain(AETHER_BRIDGE_NEEDS);
  });

  it("holds Go behind Send anyway with no land route, and not otherwise", () => {
    expect(marchGoGate(undefined)).toEqual({ reason: NO_LAND_ROUTE_REASON, overrideLabel: SEND_ANYWAY_LABEL });
    expect(marchGoGate(6)).toBeUndefined();
  });

  // Playtest Run 7 (pt-achiever, Day 15): an order that needed more than the pool drained all 3,276 MP and never
  // arrived. The line says so; Go stays live because the flag also fills as the pool refills (review of #3361).
  it("says may stop short above the pool", () => {
    expect(marchPoolLine(3_500, 3_276)).toBe("Needs ~3,500 MP · pool 3,276 · may stop short");
  });

  it("totals the flag top-up and the claims on the way", () => {
    expect(marchPoolNeed(300, 100, [10, 12.4, 15])).toBe(200 + 10 + 13 + 15);
    expect(marchPoolNeed(60, 100, [10])).toBe(10);
    expect(marchPoolLine(1_910, 3_276.6)).toBe("Needs ~1,910 MP · pool 3,276");
  });
});

describe("integrityAfterCaptureLine", () => {
  const own = (x: number, y: number): Tile => ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
  /** A compact 4x4 garrisoned block: 16 tiles, 16 open sides. */
  const block = (): Tile[] => {
    const out: Tile[] = [];
    for (let y = 0; y < 4; y += 1) for (let x = 0; x < 4; x += 1) out.push(own(10 + x, 10 + y));
    return out;
  };
  const withCounts = (state: ClientState): ClientState => Object.assign(state, { ownedT: 16, settledT: 16, settledE: 16, defensibilityPct: 100 });

  it("counts the sides a captured tile opens and closes", () => {
    const state = withCounts(stateWith(block()));
    // Touching the block on one side: 3 sides open, 1 of the block's closes.
    expect(openSidesDelta(state, [{ x: 14, y: 10 }])).toBe(2);
  });

  // Playtest Run 7 (pt-achiever, Day 15): Integrity fell 86% -> 77% after the order with no word before Go.
  it("warns when a long tail of captures drops Integrity by 5 points or more", () => {
    const state = withCounts(stateWith(block()));
    const tail = Array.from({ length: 12 }, (_, i) => ({ x: 14 + i, y: 10 }));
    expect(integrityAfterCaptureLine(state, tail)).toMatch(/^Integrity 100% → \d+%$/);
  });

  // Review of #3361: before the first PLAYER_UPDATE ownedT is unknown; the garrisoned count is no stand-in.
  it("says nothing until the owned tile count is known", () => {
    const state = Object.assign(stateWith(block()), { ownedT: undefined, settledT: 1, settledE: 4, defensibilityPct: 100 });
    const tail = Array.from({ length: 12 }, (_, i) => ({ x: 14 + i, y: 10 }));
    expect(integrityAfterCaptureLine(state, tail)).toBe("");
  });

  it("says nothing for a small change", () => {
    const state = withCounts(stateWith(block()));
    expect(integrityAfterCaptureLine(state, [{ x: 14, y: 10 }])).toBe("");
  });
});

// Six-player playtest 2026-12-29: the march window never said the land on the way was more than the player could pay.
describe("a march of regiments' price", () => {
  it("names the claims and the training, and what you have when that is less", () => {
    expect(regimentMarchPoolLine(345, 0, 900)).toBe("Claims on the way 345 MP");
    expect(regimentMarchPoolLine(1_345, 200, 900)).toBe("Claims on the way 1,345 MP · training 200 MP · you have 900");
    expect(regimentMarchPoolLine(0, 100, 900)).toBe("Training 100 MP");
    expect(regimentMarchPoolLine(0, 0, 0)).toBe("");
  });

  it("holds Go, with a way past it, only when the pool can never hold that much", () => {
    expect(marchClaimsGate(2_415, 1_200)).toEqual({ reason: "Land on the way costs 2,415 manpower. You can hold 1,200.", overrideLabel: "Send anyway" });
    expect(marchClaimsGate(1_200, 1_200)).toBeUndefined();
  });
});
