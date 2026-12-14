import { describe, expect, it } from "vitest";
import { type BufferGeometry, type MeshBasicMaterial, PlaneGeometry } from "three";
import { createFrontierClaimPlatePool } from "./client-map-3d-frontier-claim-plate/client-map-3d-frontier-claim-plate.js";
import { OWNERSHIP_RISE_ABOVE_HEIGHTFIELD } from "./client-map-3d-ownership-shore.js";

import { activeFrontierAttackClaimTargetKeys, syncFrontierClaimPlates, type PlacedFrontierClaim } from "./client-map-3d-frontier-claim-plates.js";
import type { ClientState } from "./client-state/client-state.js";

const keyFor = (x: number, y: number) => `${x},${y}`;
const wrapX = (x: number) => x;
const wrapY = (y: number) => y;
const heightfield = { elevationAt: () => 0, cornerYAt: () => 0 } as never;

type FakePlate = {
  visible: boolean;
  scale: { set: (x: number, y: number, z: number) => void };
  position: { set: (x: number, y: number, z: number) => void };
  geometry: BufferGeometry;
  material: { color: { set: (c: string) => void }; opacity: number; depthTest: boolean };
  userData: { claimStripes: { uClaimProgress: { value: number }; uClaimReverse: { value: number } } };
};

const createPlate = (): FakePlate => ({
  visible: false,
  scale: { set: () => {} },
  position: { set: () => {} },
  geometry: new PlaneGeometry(0.94, 0.94).rotateX(-Math.PI * 0.5),
  material: { color: { set: () => {} }, opacity: 0, depthTest: true },
  userData: { claimStripes: { uClaimProgress: { value: 0 }, uClaimReverse: { value: 0 } } }
});

const createPool = (size: number): FakePlate[] => Array.from({ length: size }, createPlate);

const createState = (overrides: Partial<ClientState>): ClientState =>
  ({
    me: "me",
    playerColors: new Map([["me", "#00ff00"]]),
    outgoingMusterAttacksByTile: new Map(),
    incomingAttacksByTile: new Map(),
    capture: undefined,
    tiles: new Map(),
    ...overrides
  }) as unknown as ClientState;

const neverHills = (): boolean => false;

const sync = (state: ClientState, plates: FakePlate[], animate = true): PlacedFrontierClaim[] =>
  syncFrontierClaimPlates(state, keyFor, heightfield, plates as never, 0, 0, 0, wrapX, wrapY, neverHills, animate);

describe("frontier claim plate sourcing", () => {
  // Regression: an enemy taking this player's own FRONTIER tile got no claim
  // sweep (only the red cross), and the tile never visibly went neutral.
  it("renders an attacker-coloured plate and hides my tint for an enemy attack on my FRONTIER tile", () => {
    const state = createState({
      playerColors: new Map([["me", "#00ff00"], ["enemy", "#ff0000"]]),
      tiles: new Map([["5,5", { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER" }]]),
      incomingAttacksByTile: new Map([["5,5", { attackerName: "Enemy", attackerId: "enemy", resolvesAt: Date.now() + 5_000, fromX: 6, fromY: 5 }]])
    });
    const plates = createPool(2);
    const colors: string[] = [];
    plates[0]!.material.color.set = (c: string) => { colors.push(c); };

    sync(state, plates);

    expect(plates[0]?.visible).toBe(true);
    expect(colors).toEqual(["#ff0000"]);
    expect(activeFrontierAttackClaimTargetKeys(state, keyFor, Date.now()).has("5,5")).toBe(true);
  });

  it("renders a plate for this client's own manually-dispatched EXPAND claim", () => {
    const state = createState({
      capture: { startAt: 0, resolvesAt: Date.now() + 5_000, target: { x: 5, y: 5 }, actionType: "EXPAND" }
    });
    const plates = createPool(4);

    sync(state, plates);

    expect(plates[0]?.visible).toBe(true);
    expect(plates[1]?.visible).toBe(false);
  });

  it("does not render a plate for a manual ATTACK claim against an unknown (fog-of-war) target", () => {
    const state = createState({
      capture: { startAt: 0, resolvesAt: Date.now() + 5_000, target: { x: 5, y: 5 }, actionType: "ATTACK" }
    });
    const plates = createPool(4);

    sync(state, plates);

    expect(plates.every((p) => !p.visible)).toBe(true);
  });

  // Undefended FRONTIER ground gets no combat/skirmish FX (see
  // runtime-lock-resolution.ts's hasDefendingForce and
  // client-map-3d-capture-overlays.ts's FRONTIER exclusions) -- it gets this
  // same claim-plate "becoming mine" sweep instead, exactly like an EXPAND.
  it("renders a plate for a manual ATTACK claim against a known-FRONTIER target", () => {
    const state = createState({
      capture: { startAt: 0, resolvesAt: Date.now() + 5_000, target: { x: 5, y: 5 }, actionType: "ATTACK" },
      tiles: new Map([["5,5", { x: 5, y: 5, terrain: "LAND", ownershipState: "FRONTIER" }]])
    });
    const plates = createPool(4);

    sync(state, plates);

    expect(plates[0]?.visible).toBe(true);
    expect(plates[1]?.visible).toBe(false);
  });

  it("does not render a plate for a manual ATTACK claim against a known-SETTLED (defended) target", () => {
    const state = createState({
      capture: { startAt: 0, resolvesAt: Date.now() + 5_000, target: { x: 5, y: 5 }, actionType: "ATTACK" },
      tiles: new Map([["5,5", { x: 5, y: 5, terrain: "LAND", ownershipState: "SETTLED" }]])
    });
    const plates = createPool(4);

    sync(state, plates);

    expect(plates.every((p) => !p.visible)).toBe(true);
  });

  // REGRESSION: a muster flag's ADVANCE/MARCH auto-fired EXPAND never
  // occupies the single-slot `capture` field (the server dispatches it
  // without this client submitting anything -- see
  // handleMusterAdvanceExpandAccepted in client-siege-tracking.ts), so the
  // claim plate -- which used to read exclusively from `capture` -- never
  // rendered for it at all, even though the marching-company travel
  // animation played correctly on the way there.
  it("renders a plate for a muster flag's auto-fired EXPAND claim", () => {
    const state = createState({
      outgoingMusterAttacksByTile: new Map([
        ["5,5", { originX: 4, originY: 5, targetX: 5, targetY: 5, resolvesAt: Date.now() + 5_000, isExpand: true }]
      ])
    });
    const plates = createPool(4);

    sync(state, plates);

    expect(plates[0]?.visible).toBe(true);
    expect(plates[1]?.visible).toBe(false);
  });

  it("does not render a claim plate while the muster flag's company is still marching there", () => {
    const state = createState({
      outgoingMusterAttacksByTile: new Map([
        [
          "5,5",
          {
            originX: 4,
            originY: 5,
            targetX: 5,
            targetY: 5,
            resolvesAt: Date.now() + 10_000,
            isExpand: true,
            transitEndsAt: Date.now() + 5_000,
            musterOriginX: 0,
            musterOriginY: 5
          }
        ]
      ])
    });
    const plates = createPool(4);

    sync(state, plates);

    expect(plates.every((p) => !p.visible)).toBe(true);
  });

  it("renders a plate once the muster flag's travel leg has ended and the claim itself has started", () => {
    const state = createState({
      outgoingMusterAttacksByTile: new Map([
        [
          "5,5",
          {
            originX: 4,
            originY: 5,
            targetX: 5,
            targetY: 5,
            resolvesAt: Date.now() + 5_000,
            isExpand: true,
            transitEndsAt: Date.now() - 1_000,
            musterOriginX: 0,
            musterOriginY: 5
          }
        ]
      ])
    });
    const plates = createPool(4);

    sync(state, plates);

    expect(plates[0]?.visible).toBe(true);
  });

  it("does not render a claim plate for a muster flag's auto-fired ATTACK against an unknown target", () => {
    const state = createState({
      outgoingMusterAttacksByTile: new Map([
        ["5,5", { originX: 4, originY: 5, targetX: 5, targetY: 5, resolvesAt: Date.now() + 5_000 }]
      ])
    });
    const plates = createPool(4);

    sync(state, plates);

    expect(plates.every((p) => !p.visible)).toBe(true);
  });

  it("renders a claim plate for a muster flag's auto-fired ATTACK against a known-FRONTIER target", () => {
    const state = createState({
      outgoingMusterAttacksByTile: new Map([
        ["5,5", { originX: 4, originY: 5, targetX: 5, targetY: 5, resolvesAt: Date.now() + 5_000 }]
      ]),
      tiles: new Map([["5,5", { x: 5, y: 5, terrain: "LAND", ownershipState: "FRONTIER" }]])
    });
    const plates = createPool(4);

    sync(state, plates);

    expect(plates[0]?.visible).toBe(true);
  });

  it("renders one plate per concurrent claim, without one target overwriting another", () => {
    const state = createState({
      capture: { startAt: 0, resolvesAt: Date.now() + 5_000, target: { x: 1, y: 1 }, actionType: "EXPAND" },
      outgoingMusterAttacksByTile: new Map([
        ["5,5", { originX: 4, originY: 5, targetX: 5, targetY: 5, resolvesAt: Date.now() + 5_000, isExpand: true }],
        ["9,9", { originX: 8, originY: 9, targetX: 9, targetY: 9, resolvesAt: Date.now() + 5_000, isExpand: true }]
      ])
    });
    const plates = createPool(4);

    sync(state, plates);

    expect(plates.filter((p) => p.visible)).toHaveLength(3);
    expect(plates[3]?.visible).toBe(false);
  });

  it("does not double-render a muster claim that's also this client's own tracked capture", () => {
    // Same target tile in both sources (an edge case, not the normal path):
    // the manual capture should win rather than drawing two plates on one
    // tile.
    const state = createState({
      capture: { startAt: 0, resolvesAt: Date.now() + 5_000, target: { x: 5, y: 5 }, actionType: "EXPAND" },
      outgoingMusterAttacksByTile: new Map([
        ["5,5", { originX: 4, originY: 5, targetX: 5, targetY: 5, resolvesAt: Date.now() + 5_000, isExpand: true }]
      ])
    });
    const plates = createPool(4);

    sync(state, plates);

    expect(plates.filter((p) => p.visible)).toHaveLength(1);
  });

  // REGRESSION: surfaceY used to be the flat 4-corner average unconditionally,
  // even on a hill tile -- the plate sat buried inside (or well below) the
  // hill dome's actual raised surface instead of clearing its peak.
  it("raises the plate above the flat corner average on a hill tile", () => {
    const alwaysHills = (): boolean => true;
    const hillHeightfield = { elevationAt: () => 0, cornerYAt: () => 0 } as never;
    const state = createState({
      capture: { startAt: 0, resolvesAt: Date.now() + 5_000, target: { x: 5, y: 5 }, actionType: "EXPAND" }
    });
    const plates = createPool(4);
    const positions: Array<[number, number, number]> = [];
    plates[0]!.position.set = (x: number, y: number, z: number): void => { positions.push([x, y, z]); };

    syncFrontierClaimPlates(state, keyFor, hillHeightfield, plates as never, 0, 0, 0, wrapX, wrapY, alwaysHills);

    expect(positions[0]?.[1]).toBeGreaterThan(0);
  });

  it("hides all pool plates once every claim has resolved", () => {
    const state = createState({
      outgoingMusterAttacksByTile: new Map([
        ["5,5", { originX: 4, originY: 5, targetX: 5, targetY: 5, resolvesAt: Date.now() - 1_000, isExpand: true }]
      ])
    });
    const plates = createPool(4);
    plates[0]!.visible = true;

    sync(state, plates);

    expect(plates.every((p) => !p.visible)).toBe(true);
  });
});

// REGRESSION: an ATTACK on an enemy's FRONTIER tile reused the claim-plate
// "becoming mine" sweep (above) but left the base ownership overlay tinting
// the target tile in the *enemy's* color the whole time, since ownerId only
// actually changes once the server resolves the capture -- unlike a real
// EXPAND target, which has no owner tint to begin with. The result: the
// sweep visibly ran on top of still-enemy-colored ground instead of neutral
// ground. client-map-3d.ts now excludes any tile in this set from that
// tint, and forces a rebuild when the set changes, so the target reads as
// neutral for the sweep's duration exactly like a real EXPAND target does.
describe("activeFrontierAttackClaimTargetKeys", () => {
  it("includes the target of this client's own manual ATTACK on a known-FRONTIER tile", () => {
    const state = createState({
      capture: { startAt: 0, resolvesAt: Date.now() + 5_000, target: { x: 5, y: 5 }, actionType: "ATTACK" },
      tiles: new Map([["5,5", { x: 5, y: 5, terrain: "LAND", ownershipState: "FRONTIER" }]])
    });

    expect(activeFrontierAttackClaimTargetKeys(state, keyFor, Date.now())).toEqual(new Set(["5,5"]));
  });

  // The accepted EXPAND paints its target as this player's frontier at once (optimistic state):
  // its tint is hidden while the claim's stripes draw in, or they'd draw over the finished hatch.
  it("includes a live manual EXPAND claim's target, and drops it once the claim has resolved", () => {
    const now = Date.now();
    const state = createState({
      capture: { startAt: 0, resolvesAt: now + 5_000, target: { x: 5, y: 5 }, actionType: "EXPAND" }
    });

    expect(activeFrontierAttackClaimTargetKeys(state, keyFor, now)).toEqual(new Set(["5,5"]));
    expect(activeFrontierAttackClaimTargetKeys(state, keyFor, now + 6_000).size).toBe(0);
  });

  it("excludes an ATTACK on a known-SETTLED (defended) target -- that gets a real battle, not this sweep", () => {
    const state = createState({
      capture: { startAt: 0, resolvesAt: Date.now() + 5_000, target: { x: 5, y: 5 }, actionType: "ATTACK" },
      tiles: new Map([["5,5", { x: 5, y: 5, terrain: "LAND", ownershipState: "SETTLED" }]])
    });

    expect(activeFrontierAttackClaimTargetKeys(state, keyFor, Date.now()).size).toBe(0);
  });

  it("includes a muster flag's auto-fired ATTACK on a known-FRONTIER target once its travel leg has ended", () => {
    const state = createState({
      outgoingMusterAttacksByTile: new Map([
        ["5,5", { originX: 4, originY: 5, targetX: 5, targetY: 5, resolvesAt: Date.now() + 5_000, transitEndsAt: Date.now() - 1_000 }]
      ]),
      tiles: new Map([["5,5", { x: 5, y: 5, terrain: "LAND", ownershipState: "FRONTIER" }]])
    });

    expect(activeFrontierAttackClaimTargetKeys(state, keyFor, Date.now())).toEqual(new Set(["5,5"]));
  });

  it("excludes a muster flag's auto-fired ATTACK while its company is still marching there", () => {
    const state = createState({
      outgoingMusterAttacksByTile: new Map([
        ["5,5", { originX: 4, originY: 5, targetX: 5, targetY: 5, resolvesAt: Date.now() + 10_000, transitEndsAt: Date.now() + 5_000 }]
      ]),
      tiles: new Map([["5,5", { x: 5, y: 5, terrain: "LAND", ownershipState: "FRONTIER" }]])
    });

    expect(activeFrontierAttackClaimTargetKeys(state, keyFor, Date.now()).size).toBe(0);
  });
});

describe("frontier claim plates with an expand crew", () => {
  it("waits for a manual EXPAND's crew to walk in before the stripes start", () => {
    const now = Date.now();
    const state = createState({
      capture: { startAt: now - 200, resolvesAt: now + 7_300, target: { x: 5, y: 5 }, origin: { x: 4, y: 5 }, actionType: "EXPAND" }
    });
    const plates = createPool(1);

    const placed = sync(state, plates);

    // Still walking in from the origin tile: no stripes yet, drawn from the west when they start.
    expect(plates[0]!.userData.claimStripes.uClaimProgress.value).toBeLessThan(0.01);
    expect(plates[0]!.userData.claimStripes.uClaimReverse.value).toBe(0);
    expect(placed).toHaveLength(1);
    expect(placed[0]?.claim.crew).toBe(2);
    expect(placed[0]?.claim.fromStep).toEqual({ dx: -1, dy: 0 });
  });

  // Regression: motion turning off mid-claim (slow-device latch, reduced
  // motion) used to jump the plate from empty to part-filled in one frame.
  // The stripes' progress must likewise not depend on the motion verdict.
  it("fills on the same clock with motion on or off", () => {
    const now = Date.now();
    const state = createState({
      capture: { startAt: now - 3_750, resolvesAt: now + 3_750, target: { x: 5, y: 5 }, origin: { x: 4, y: 5 }, actionType: "EXPAND" }
    });
    const scalesFor = (animate: boolean): number => {
      const plates = createPool(1);
      syncFrontierClaimPlates(state, keyFor, heightfield, plates as never, 0, 0, 0, wrapX, wrapY, neverHills, animate, now);
      return plates[0]!.userData.claimStripes.uClaimProgress.value;
    };

    expect(scalesFor(false)).toBeCloseTo(scalesFor(true), 5);
    expect(scalesFor(true)).toBeGreaterThan(0.3);
  });

  // Regression (player report 2026-11-28): taking Insurgent frontier is an ATTACK on
  // undefended ground that plays like an expansion, but it showed the plate with no soldiers.
  it("sends the crew for this player's own ATTACK on undefended frontier ground", () => {
    const now = Date.now();
    const state = createState({
      capture: { startAt: now - 200, resolvesAt: now + 5_000, target: { x: 5, y: 5 }, origin: { x: 4, y: 5 }, actionType: "ATTACK" },
      tiles: new Map([["5,5", { x: 5, y: 5, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "FRONTIER" }]])
    });
    const plates = createPool(1);

    const placed = sync(state, plates);

    expect(plates[0]?.visible).toBe(true);
    expect(placed).toHaveLength(1);
    expect(placed[0]?.claim.crew).toBe(2);
    expect(placed[0]?.claim.attack).toBe(true);
    expect(placed[0]?.claim.fromStep).toEqual({ dx: -1, dy: 0 });
  });
});

describe("frontier claim plate draping", () => {
  // A beach tile sloping down to the sea: north corners on the land, south ones on the coast bevel.
  const corners: Record<string, number> = { "5,5": 0.12, "6,5": 0.1, "5,6": -0.04, "6,6": -0.03 };
  const slopedHeightfield = { elevationAt: () => 0, cornerYAt: (x: number, y: number) => corners[`${x},${y}`] ?? 0 } as never;
  // The heightfield draws each tile as the triangles (00, 01, 10) and (10, 01, 11)
  // (client-map-3d-heightfield.ts's index buffer); u, v run 0..1 east and south.
  const tile = { y00: 0.12, y10: 0.1, y01: -0.04, y11: -0.03 };
  const groundOnTile = (u: number, v: number): number =>
    u + v <= 1
      ? tile.y00 + u * (tile.y10 - tile.y00) + v * (tile.y01 - tile.y00)
      : tile.y11 + (1 - u) * (tile.y01 - tile.y11) + (1 - v) * (tile.y10 - tile.y11);
  const claimOn = (): ClientState => createState({
    capture: { startAt: 0, resolvesAt: Date.now() + 5_000, target: { x: 5, y: 5 }, actionType: "EXPAND" }
  });

  // Regression: the plate was one flat quad drawn with depthTest off, so it
  // painted over everything on the claimed tile -- a dock's landing slipway
  // came out covered in the claim colour.
  it("lies on the sloping ground and depth-tests, so structures on the tile stay in front", () => {
    const plates = createFrontierClaimPlatePool();
    syncFrontierClaimPlates(claimOn(), keyFor, slopedHeightfield, plates, 0, 0, 0.012, wrapX, wrapY, neverHills);
    const plate = plates[0]!;
    expect((plate.material as MeshBasicMaterial).depthTest).toBe(true);
    const position = plate.geometry.getAttribute("position");
    for (let i = 0; i < position.count; i += 1) {
      const u = position.getX(i) + 0.5;
      const v = position.getZ(i) + 0.5;
      expect(plate.position.y + position.getY(i)).toBeCloseTo(groundOnTile(u, v) + OWNERSHIP_RISE_ABOVE_HEIGHTFIELD, 6);
    }
  });

  it("stands the expand crew on the ground at the tile's centre, under the draped plate", () => {
    const plates = createFrontierClaimPlatePool();
    const state = createState({
      capture: { startAt: 0, resolvesAt: Date.now() + 5_000, target: { x: 5, y: 5 }, origin: { x: 4, y: 5 }, actionType: "EXPAND" }
    });
    const placed = syncFrontierClaimPlates(state, keyFor, slopedHeightfield, plates, 0, 0, 0.012, wrapX, wrapY, neverHills);
    expect(placed[0]?.surfaceY).toBeCloseTo(groundOnTile(0.5, 0.5), 6);
  });

  it("stays flat over a hill's dome, drawn over it as before", () => {
    const plates = createFrontierClaimPlatePool();
    // Same pool plate, re-used on a hill after a sloping tile: the drape must not stick.
    syncFrontierClaimPlates(claimOn(), keyFor, slopedHeightfield, plates, 0, 0, 0.012, wrapX, wrapY, neverHills);
    syncFrontierClaimPlates(claimOn(), keyFor, slopedHeightfield, plates, 0, 0, 0.012, wrapX, wrapY, () => true);
    const plate = plates[0]!;
    expect((plate.material as MeshBasicMaterial).depthTest).toBe(false);
    const position = plate.geometry.getAttribute("position");
    for (let i = 0; i < position.count; i += 1) expect(position.getY(i)).toBeCloseTo(0, 9);
  });
});
