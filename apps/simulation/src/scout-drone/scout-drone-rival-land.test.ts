import { describe, expect, it } from "vitest";
import { harness, homeRow, land, lastPayload, player } from "./scout-drone-runtime.test-helpers.js";

// Rival land is open ground (owner 2026-12-05, docs/explore-scout-plan.md §14): the drone flies over a
// House's land instead of turning back at its border, and that House is told it was crossed. Before this,
// a playtest explorer under truce was turned back at the one border they most wanted to see past.

const wallAt = (x: number, ownerId: string) => [6, 7, 8, 9, 10, 11, 12, 13, 14].map((y) => land(x, y, { ownerId }));
const stops = [{ x: 12, y: 10 }, { x: 12, y: 16 }, { x: 16, y: 16 }];
const sightings = (h: ReturnType<typeof harness>, playerId: string) =>
  h.messages.filter((m) => m.playerId === playerId && m.payload.type === "SCOUT_SIGHTED").map((m) => m.payload);
const flyToLanding = (h: ReturnType<typeof harness>): void => {
  for (let t = h.now(); h.runtime.flightFor("me"); t += 500) h.advanceTo(t);
};

describe("scout drone over rival land", () => {
  it("flies every stop over a border the player can see, without turning back", () => {
    const h = harness([...homeRow(), ...wallAt(8, "rival")]);
    h.exploreRoute(stops);
    const flight = h.runtime.flightFor("me")!;
    expect(flight.endReason).toBe("TARGET");
    expect(flight.waypoints).toEqual(stops);
    expect(flight.steps.slice(0, flight.turnIndex + 1).some((step) => step.x === 8 && step.y === 10)).toBe(true);
    expect(lastPayload(h).charges?.usedAt).toHaveLength(3);
    flyToLanding(h);
    expect(h.runtime.gauge()).toMatchObject({ borderTurnBacks: 0, chargesRefunded: 0 });
    expect(lastPayload(h).report).not.toHaveProperty("blockedByPlayerId");
  });

  it("alerts the rival once, where the drone first crosses its land, though it crosses again on the way home", () => {
    const h = harness([...homeRow(), ...wallAt(8, "rival")]);
    h.exploreRoute([{ x: 12, y: 10 }]);
    flyToLanding(h);
    expect(sightings(h, "rival")).toEqual([{ type: "SCOUT_SIGHTED", scoutPlayerId: "me", x: 8, y: 10 }]);
    expect(h.impacts.filter((e) => e.kind === "SCOUT_SIGHTED")).toHaveLength(1);
  });

  it("alerts each House it crosses, and never an ally", () => {
    const players = [player("me", ["friend"]), player("rival"), player("other"), player("friend", ["me"])];
    const h = harness([...homeRow(), ...wallAt(6, "friend"), ...wallAt(8, "rival"), ...wallAt(10, "other")], players);
    h.exploreRoute([{ x: 14, y: 10 }]);
    flyToLanding(h);
    expect(sightings(h, "rival")).toHaveLength(1);
    expect(sightings(h, "other")).toEqual([{ type: "SCOUT_SIGHTED", scoutPlayerId: "me", x: 10, y: 10 }]);
    expect(sightings(h, "friend")).toHaveLength(0);
  });

  it("sends nothing about rival land in fog at launch", () => {
    const h = harness([...homeRow(), ...wallAt(8, "rival")], undefined, (_id, x) => x !== 8);
    h.exploreRoute(stops, "me", "go");
    expect(JSON.stringify(lastPayload(h))).not.toContain("rival");
    const blind = harness(homeRow());
    blind.exploreRoute(stops, "me", "go");
    expect(lastPayload(h).flight).toEqual(lastPayload(blind).flight);
  });

  it("never alerts Insurgent land, and counts each alert sent and each one the hourly cooldown keeps quiet", () => {
    const camp = [6, 7, 8, 9, 10, 11, 12, 13, 14].map((y) => land(6, y, { ownerId: "barbarian-1" }));
    const h = harness([...homeRow(), ...camp, ...wallAt(8, "rival")]);
    h.exploreRoute([{ x: 12, y: 10 }]);
    flyToLanding(h);
    expect(h.messages.some((m) => m.playerId === "barbarian-1")).toBe(false);
    expect(h.runtime.gauge()).toMatchObject({ alertsSent: 1, alertsCooldownSuppressed: 0 });
    h.exploreRoute([{ x: 12, y: 10 }]);
    flyToLanding(h);
    expect(sightings(h, "rival")).toHaveLength(1);
    expect(h.runtime.gauge()).toMatchObject({ alertsSent: 1, alertsCooldownSuppressed: 1 });
  });

  it("alerts a new House the drone crosses after stops are added in flight, but not one already told", () => {
    const h = harness([...homeRow(), ...wallAt(8, "rival"), ...wallAt(10, "other")], [player("me"), player("rival"), player("other")]);
    h.exploreRoute([{ x: 9, y: 10 }]);
    const flight = h.runtime.flightFor("me")!;
    h.advanceTo(flight.steps[flight.turnIndex]!.at);
    expect(sightings(h, "rival")).toHaveLength(1);
    h.exploreRoute([{ x: 12, y: 10 }]);
    flyToLanding(h);
    expect(sightings(h, "rival")).toHaveLength(1);
    expect(sightings(h, "other")).toEqual([{ type: "SCOUT_SIGHTED", scoutPlayerId: "me", x: 10, y: 10 }]);
  });
});
