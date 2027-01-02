import { describe, expect, it } from "vitest";
import { rivalReachOverMyTile } from "./client-reach-incursion.js";

describe("rivalReachOverMyTile", () => {
  it("flags my own tile sitting inside a rival's reach", () => {
    expect(rivalReachOverMyTile({ ownerId: "me", reachOwnerId: "rival" }, "me")).toBe("rival");
  });

  it("ignores my tiles in my own or no reach, rival tiles, barbarian reach, and an unknown viewer", () => {
    expect(rivalReachOverMyTile({ ownerId: "me", reachOwnerId: "me" }, "me")).toBeUndefined();
    expect(rivalReachOverMyTile({ ownerId: "me" }, "me")).toBeUndefined();
    expect(rivalReachOverMyTile({ ownerId: "rival", reachOwnerId: "rival" }, "me")).toBeUndefined();
    expect(rivalReachOverMyTile({ ownerId: "me", reachOwnerId: "barbarian-2" }, "me")).toBeUndefined();
    expect(rivalReachOverMyTile({ ownerId: "me", reachOwnerId: "rival" }, undefined)).toBeUndefined();
  });
});
