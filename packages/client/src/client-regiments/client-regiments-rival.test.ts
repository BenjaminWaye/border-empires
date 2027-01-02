import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, describe, expect, it } from "vitest";
import { noteHouseDirections } from "../client-ai-envoy/client-ai-envoy-contact.js";
import { nearestRival, nearestRivalText, unseenHouseWhere } from "./client-regiments-rival.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";

const told = (nearestRival?: unknown): void => {
  applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 1_000, regiments: [], ...(nearestRival ? { nearestRival } : {}) });
};

afterEach(() => resetClientRegiments());

describe("the nearest rival", () => {
  it("is named with its way and distance over land", () => {
    told({ playerId: "ai-2", name: "House Konrad", direction: "northeast", tiles: 11 });
    expect(nearestRivalText({})).toBe("House Konrad, 11 tiles northeast of your border");
    expect(nearestRivalText({ playerNames: new Map([["ai-2", "Konrad"]]) })).toBe("Konrad, 11 tiles northeast of your border");
  });

  // Six-player playtest 2027-01-06: drones sent north from the base found sea (pt-predator), and no town was ever in sight (pt-warlord).
  it("says from where on the border, and the way to its nearest town", () => {
    told({ playerId: "ai-2", name: "House Konrad", direction: "north", tiles: 1, from: { x: 12, y: 50 }, town: { direction: "northeast", tiles: 19 } });
    expect(nearestRivalText({}, "town")).toBe("House Konrad, 1 tile north of your border at (12, 50). Nearest town: 19 tiles northeast");
    expect(nearestRivalText({})).toBe("House Konrad, 1 tile north of your border");
    expect(nearestRival({})).toMatchObject({ name: "House Konrad", direction: "north", tiles: 1, from: { x: 12, y: 50 } });
  });

  it("across water has no distance to march", () => {
    told({ playerId: "ai-2", name: "House Konrad", direction: "west", tiles: 60, overWater: true });
    expect(nearestRivalText({})).toBe("House Konrad, to the west across water");
  });

  it("by one of your docks says so, with the distance to march", () => {
    told({ playerId: "ai-2", name: "House Konrad", direction: "west", tiles: 9, from: { x: 1, y: 1 }, crossing: { x: 90, y: 1 } });
    expect(nearestRivalText({}, "town")).toBe("House Konrad, 9 tiles by dock, to the west");
    expect(nearestRival({})).toMatchObject({ crossing: { x: 90, y: 1 } });
    expect(unseenHouseWhere("ai-2")).toBe("9 tiles by dock, to the west");
  });

  it("has its distance on its profile; another House only its direction", () => {
    told({ playerId: "ai-2", direction: "northeast", tiles: 11 });
    noteHouseDirections({ "ai-2": "north", "ai-3": "south" });
    expect(unseenHouseWhere("ai-2")).toBe("11 tiles northeast of your border");
    expect(unseenHouseWhere("ai-3")).toBe("Somewhere to the south");
    expect(unseenHouseWhere("ai-4")).toBe("");
    noteHouseDirections({});
  });

  it("is not told for an ally, a bad direction, or when the server knows none", () => {
    told({ playerId: "ai-2", direction: "west", tiles: 9 });
    expect(nearestRivalText({ allies: ["ai-2"] })).toBe("");
    expect(nearestRival({ allies: ["ai-2"] })).toBeUndefined();
    told({ playerId: "ai-2", direction: "up", tiles: 9 });
    expect(nearestRivalText({})).toBe("");
    told();
    expect(nearestRivalText({})).toBe("");
  });
});
