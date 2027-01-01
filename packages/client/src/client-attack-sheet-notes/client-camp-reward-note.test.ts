import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { describe, expect, it } from "vitest";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { campRewardNote, campStrikeNote } from "./client-camp-reward-note.js";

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

  // Six-player playtest 2027-01-04 (pt-explorer): "Win chance 67%", and the camp struck first and destroyed the army.
  it("warns a march of regiments that the camp can strike first", () => {
    expect(campStrikeNote(camp)).toBe("");
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
    expect(campStrikeNote(camp)).toBe("The camp may strike first. If it wins, your army falls back at half strength");
    expect(campStrikeNote({ ownerId: "p2", ownershipState: "SETTLED" })).toBe("");
    resetClientRegiments();
  });
});
