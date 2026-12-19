import { describe, expect, it } from "vitest";
import { WORLD_WIDTH } from "../config.js";
import { isGreatProjectStructureType, planAfcLanding, type AfcLandingPlanTile } from "./afc-landing-plan.js";

const world = (extra: Array<Partial<AfcLandingPlanTile> & { x: number; y: number }>) => {
  const tiles = new Map(extra.map((tile) => [`${tile.x},${tile.y}`, { terrain: "LAND", ...tile } as AfcLandingPlanTile]));
  return (x: number, y: number): AfcLandingPlanTile => tiles.get(`${x},${y}`) ?? { x, y, terrain: "LAND", ownerId: "me" };
};
const hostile = () => false;

// Owner decision 2026-12-19: Build AFC blows up buildings in its footprint and takes hostile land there.
describe("planAfcLanding", () => {
  it("blows up hostile and own buildings, captures hostile forts, keeps own forts, and takes hostile land", () => {
    const plan = planAfcLanding(world([
      { x: 11, y: 10, ownerId: "r", economicStructure: { ownerId: "r", type: "RELAY_BEACON" } },
      { x: 9, y: 10, ownerId: "me", observatory: { ownerId: "me" } },
      { x: 10, y: 10, ownerId: "me", fort: { ownerId: "me" } },
      { x: 11, y: 11, ownerId: "r", fort: { ownerId: "r" } },
      { x: 9, y: 9, terrain: "MOUNTAIN" }
    ]), 10, 10, "me", hostile);
    expect(plan.blocker).toBeUndefined();
    expect(plan.demolish.map(({ x, y, kind }) => `${x},${y}:${kind}`).sort()).toEqual(["11,10:economicStructure", "9,10:observatory"]);
    expect(plan.captureForts).toEqual([{ x: 11, y: 11, ownerId: "r", variant: undefined }]);
    expect(plan.seize.map(({ x, y }) => `${x},${y}`).sort()).toEqual(["11,10", "11,11"]);
  });

  it("is blocked by towns, docks, resources, Great Projects, water, relics, AFCs and friendly Houses", () => {
    const cases: Array<[Partial<AfcLandingPlanTile>, string]> = [
      [{ town: {} }, "town"], [{ dockId: "d" }, "dock"], [{ resource: "FARM" }, "resource"],
      [{ economicStructure: { ownerId: "me", type: "AEGIS_DOME" } }, "monument"],
      [{ economicStructure: { ownerId: "me", type: "ASTRAL_DOCK_PART_2" } }, "monument"],
      [{ terrain: "SEA" }, "water"], [{ ownerId: "ally" }, "treaty"]
    ];
    for (const [patch, blocker] of cases) {
      expect(planAfcLanding(world([{ x: 11, y: 10, ...patch }]), 10, 10, "me", (id) => id === "ally").blocker).toBe(blocker);
    }
    expect(planAfcLanding(world([{ x: 12, y: 12, naturalWonder: {} }]), 10, 10, "me", hostile).blocker).toBe("relic");
    expect(planAfcLanding(world([{ x: WORLD_WIDTH - 1, y: 10, afc: {} }]), 1, 10, "me", hostile).blocker).toBe("afc");
  });

  // Owner decision 2026-12-19: a landing never destroys a fort anywhere in the 3×3.
  it("never destroys a fort: yours stay anywhere in the footprint", () => {
    const plan = planAfcLanding(world([{ x: 10, y: 10, fort: { ownerId: "me" } }, { x: 11, y: 11, fort: { ownerId: "me" } }]), 10, 10, "me", hostile);
    expect(plan).toMatchObject({ demolish: [], captureForts: [], seize: [] });
  });

  // Review of #3350: a first build still under way has nothing standing to capture.
  it("lists an unfinished rival fort as destroyed and an upgrading one as captured at its standing tier", () => {
    const building = planAfcLanding(world([{ x: 11, y: 10, ownerId: "r", fort: { ownerId: "r", status: "under_construction", variant: "PALISADE" } }]), 10, 10, "me", hostile);
    expect(building).toMatchObject({ captureForts: [], demolish: [{ x: 11, y: 10, kind: "fort" }] });
    const upgrading = planAfcLanding(world([{ x: 11, y: 10, ownerId: "r", fort: { ownerId: "r", status: "under_construction", variant: "FORT", upgradingFrom: "PALISADE" } }]), 10, 10, "me", hostile);
    expect(upgrading).toMatchObject({ demolish: [], captureForts: [{ x: 11, y: 10, variant: "PALISADE" }] });
  });

  it("won't capture an ally's fort, even standing on your own land", () => {
    expect(planAfcLanding(world([{ x: 11, y: 10, ownerId: "me", fort: { ownerId: "ally" } }]), 10, 10, "me", (id) => id === "ally").blocker).toBe("treaty");
  });

  it("won't capture an ally's fort or a shielded rival fort", () => {
    expect(planAfcLanding(world([{ x: 11, y: 10, ownerId: "ally", fort: { ownerId: "ally" } }]), 10, 10, "me", (id) => id === "ally").blocker).toBe("treaty");
    expect(planAfcLanding(world([{ x: 11, y: 10, ownerId: "me", fort: { ownerId: "r" } }]), 10, 10, "me", hostile, () => true).blocker).toBe("shielded");
  });

  it("is blocked where a rival's shield covers ground it would take or strip, not your own", () => {
    const shieldedAll = () => true;
    expect(planAfcLanding(world([{ x: 11, y: 10, ownerId: "r" }]), 10, 10, "me", hostile, shieldedAll).blocker).toBe("shielded");
    expect(planAfcLanding(world([{ x: 11, y: 10, ownerId: "me", siegeBattery: { ownerId: "me" } }]), 10, 10, "me", hostile, shieldedAll).blocker).toBeUndefined();
  });

  it("never touches an ally's building, even on the builder's own land", () => {
    expect(planAfcLanding(world([{ x: 11, y: 10, ownerId: "me", siegeBattery: { ownerId: "ally" } }]), 10, 10, "me", (id) => id === "ally").blocker).toBe("treaty");
  });

  it("names Great Project parts and monuments", () => {
    expect(isGreatProjectStructureType("IMPERIAL_EXCHANGE_PART_3")).toBe(true);
    expect(isGreatProjectStructureType("RELAY_BEACON")).toBe(false);
  });
});
