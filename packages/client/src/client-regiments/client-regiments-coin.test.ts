import { afterEach, describe, expect, it } from "vitest";
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { trackerNeeds } from "../client-hud-v2/client-hud-v2-tracker.js";
import { musterStatusText } from "../client-side-panel-html/client-side-panel-html.js";
import { regimentBuildActions } from "./client-regiments-build-action.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";

const push = (unpaid: boolean): void => void applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [], ...(unpaid ? { unpaid: true } : {}) }, 0);
const flag = { x: 5, y: 6, amount: 200, mode: "ADVANCE", insufficientManpower: true, nextActionAt: 5_000, regimentWait: { x: 6, y: 6, regiments: 1 } } as Parameters<typeof musterStatusText>[0] & Parameters<typeof trackerNeeds>[0]["flags"][number];
const land = { x: 1, y: 1, ownerId: "me", ownershipState: "SETTLED" };

describe("regiments cost Coin (owner 2026-12-27)", () => {
  afterEach(resetClientRegiments);

  it("says the flag stopped for want of Coin, not regiments", () => {
    push(true);
    expect(musterStatusText(flag, 0)).toContain("Out of Coin");
    expect(trackerNeeds({ afcReady: 0, flags: [flag], manpowerCap: 1_000 })[0]?.sub).toBe("Out of Coin for regiments");
    push(false);
    expect(musterStatusText(flag, 0)).toContain("Needs 1 regiment");
  });

  it("shows the daily Coin when training, and that a fort's cost none", () => {
    push(false);
    const cost = (tile: object): string | undefined => regimentBuildActions(tile as never, { me: "me", manpower: 500 })[0]?.cost;
    expect(cost({ ...land, town: { populationTier: "CITY" } })).toBe("100 manpower · 1 min · 1 Coin/day");
    expect(cost({ ...land, fort: { ownerId: "me", status: "active", variant: "FORT" } })).toBe("100 manpower · 1 min · no Coin in a fort");
  });
});
