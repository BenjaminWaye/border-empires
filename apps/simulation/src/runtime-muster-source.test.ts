import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import { resolveMusterSource } from "./runtime-muster-source.js";

// Fast playtest run 5 (pt-predator): a region attack beside a march was paid from the march's own flag, so its
// 595-manpower strike never filled although another flag stood in range.
type Flag = { x: number; amount: number; mode: "HOLD" | "MARCH"; commitManpower?: number };

const source = (flags: Flag[], options: { originX?: number; preferredKey?: string } = {}) => {
  const originX = options.originX ?? 20;
  const tiles = new Map<string, DomainTileState>();
  tiles.set(`${originX},10`, { x: originX, y: 10, terrain: "LAND", ownerId: "me" });
  for (const { x, ...muster } of flags) {
    tiles.set(`${x},10`, { x, y: 10, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", updatedAt: 0, ...muster } });
  }
  return resolveMusterSource("me", `${originX},10`, 10, options.preferredKey, {
    tiles,
    musterTilesByOwner: new Map([["me", new Set(flags.map(({ x }) => `${x},10`))]]),
    musterReservedByKey: new Map()
  })?.sourceKey;
};

const march: Flag = { x: 21, amount: 100, mode: "MARCH", commitManpower: 595 };

describe("resolveMusterSource and a march's strike manpower", () => {
  it("takes from another flag in range before the march, whichever order they are held in", () => {
    const hold: Flag = { x: 26, amount: 50, mode: "HOLD" };
    expect(source([march, hold])).toBe("26,10");
    expect(source([hold, march])).toBe("26,10");
  });

  it("does so even when the attack launches from the march flag's own tile", () => {
    expect(source([march, { x: 26, amount: 50, mode: "HOLD" }], { originX: 21 })).toBe("26,10");
  });

  it("still takes from the march when no other flag in range can pay", () => {
    expect(source([march, { x: 26, amount: 5, mode: "HOLD" }])).toBe("21,10");
    expect(source([march, { x: 40, amount: 500, mode: "HOLD" }])).toBe("21,10");
    expect(source([march], { originX: 21 })).toBe("21,10");
  });

  it("lets the march itself spend its manpower", () => {
    const hold: Flag = { x: 26, amount: 50, mode: "HOLD" };
    expect(source([march, hold], { preferredKey: "21,10" })).toBe("21,10");
    expect(source([march, hold], { originX: 21, preferredKey: "21,10" })).toBe("21,10");
  });

  it("keeps picking the nearest among ordinary flags", () => {
    expect(source([{ x: 26, amount: 50, mode: "HOLD" }, { x: 23, amount: 50, mode: "HOLD" }])).toBe("23,10");
  });
});
