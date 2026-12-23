import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";

import { createScoutFindings } from "./scout-drone-findings.js";
import { harness, homeRow, land, lastPayload, player, type Harness } from "./scout-drone-runtime.test-helpers.js";

// Playtest Run 7: every report "found" the same neighbour next door, 11 sessions running. A report counted
// everything the drone passed, explored before or not. It now counts only what stands on ground the player
// had not explored.
const town = { type: "MARKET", populationTier: "TOWN" } as DomainTileState["town"];
const nothing = { towns: 0, docks: 0, waystations: 0, watchtowers: 0, resourceTiles: 0, resourcesSighted: [], planetaryDefenseTiles: 0, empiresSighted: [] };

const fly = (h: Harness, commandId: string): void => {
  h.explore(9, 10, "me", commandId);
  const flight = h.runtime.flightFor("me")!;
  for (const step of flight.steps) h.advanceTo(step.at);
  h.advanceTo(flight.landsAt);
};
const finds = (h: Harness): number => h.messages.filter((m) => m.payload.type === "SCOUT_FINDS").length;

describe("scout reports count only new finds", () => {
  it("finds nothing the second time it flies the same way", () => {
    const h = harness(
      [...homeRow(), land(8, 10, { town }), land(9, 8, { resource: "FARM" }), land(10, 12, { ownerId: "rival" }), land(11, 9, { ownerId: "barbarian-1" })],
      undefined,
      undefined,
      { trackExplored: true }
    );
    fly(h, "c1");
    expect(lastPayload(h).report).toMatchObject({ towns: 1, resourceTiles: 1, planetaryDefenseTiles: 1, empiresSighted: ["rival"] });
    const popsAfterFirst = finds(h);
    const logged = h.impacts.length;

    fly(h, "c2");
    const second = lastPayload(h).report!;
    expect(second).toMatchObject({ ...nothing, tilesExplored: 0 });
    expect(second.focusX).toBeUndefined();
    expect(finds(h)).toBe(popsAfterFirst);
    expect(h.impacts.length).toBe(logged);
  });

  it("skips every kind of find on explored ground, and points at the new one", () => {
    const tiles = [
      land(8, 8, { town }),
      land(8, 9, { dockId: "d1" }),
      land(8, 10, { waystation: {} as DomainTileState["waystation"] }),
      land(8, 11, { watchtower: { activated: false } as unknown as DomainTileState["watchtower"] }),
      land(8, 12, { resource: "FARM" }),
      land(9, 8, { ownerId: "rival" }),
      land(9, 9, { ownerId: "barbarian-1" }),
      land(12, 10, { resource: "FARM" }),
      land(12, 11, { ownerId: "rival" })
    ];
    const findings = createScoutFindings(() => new Map(tiles.map((t) => [`${t.x},${t.y}`, t])), 100, 60, (_id, x) => x < 12);
    const popped = findings.observe(10, 10, player("me"));
    expect(popped).toEqual([{ kind: "resource", x: 12, y: 10, resource: "FARM" }, { kind: "empire", x: 12, y: 11 }]);
    expect(findings.counts()).toMatchObject({
      ...nothing,
      resourceTiles: 1,
      resourcesSighted: [{ resource: "FARM", count: 1 }],
      empiresSighted: ["rival"],
      focusX: 12,
      focusY: 10,
      sites: { towns: [], docks: [], waystations: [], watchtowers: [], planetaryDefense: [], resources: { FARM: [{ x: 12, y: 10 }] }, empires: { rival: [{ x: 12, y: 11 }] } }
    });
  });

  it("still counts a new town that was revealed a step early, with the tile beside it", () => {
    const explored = new Set<string>();
    const tiles = new Map([["14,10", land(14, 10, { town })]]);
    const findings = createScoutFindings(() => tiles, 100, 60, (_id, x, y) => explored.has(`${x},${y}`));
    expect(findings.observe(10, 10, player("me"))).toEqual([]);
    for (let y = 7; y <= 13; y += 1) for (let x = 7; x <= 14; x += 1) explored.add(`${x},${y}`); // x 14: the landmark peek
    expect(findings.observe(11, 10, player("me"))).toEqual([{ kind: "town", x: 14, y: 10 }]);
    expect(findings.counts()).toMatchObject({ towns: 1, tilesExplored: 56 });
  });
});
