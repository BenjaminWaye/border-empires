import { describe, expect, it } from "vitest";
import { campRewardNote } from "./client-camp-reward-note.js";

const camp = { ownerId: "barbarian-1", ownershipState: "SETTLED" } as const;

describe("what a camp pays (fast playtest run 14, pt-techtree)", () => {
  it("says the coin before the attack, with the AFC upgrade's bounty in it", () => {
    expect(campRewardNote({ domainIds: [] }, [camp])).toBe("Camp taken: +10 coin");
    expect(campRewardNote({ domainIds: ["afc-vanguard-1"] }, [camp])).toBe("Camp taken: +35 coin");
    expect(campRewardNote({ domainIds: [] }, [camp, camp, undefined])).toBe("2 camps taken: +20 coin");
  });

  it("promises nothing for a camp's land or a House's", () => {
    expect(campRewardNote({ domainIds: [] }, [{ ...camp, ownershipState: "FRONTIER" }, { ownerId: "p2", ownershipState: "SETTLED" }])).toBe("");
  });
});
