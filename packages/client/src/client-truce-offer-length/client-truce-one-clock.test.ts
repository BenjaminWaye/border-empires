// Run 7 playtest (PR 8): one truce offer showed three durations. The Chronicle
// said the hours offered, the offer dock counted from when this client first
// saw the offer (a reload restarted it), and the Diplomacy list read the raw
// device clock. All three now read the same server-clock time left.
//
// The two cases run in order on purpose: the first needs the shared server
// clock unsynced (a fresh load before any serverNow), the second syncs it.
import type { PersonalActivityDiplomacyCard } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";

import { activityCardText } from "../client-activity-dashboard/client-activity-dashboard-format.js";
import { offerDockEntries, offerDockHtml } from "../client-diplomacy-offer-dock/client-diplomacy-offer-dock.js";
import { diplomacyListHtml } from "../client-hud-v2/client-hud-v2-diplomacy.js";
import { serverClock } from "../client-server-clock/client-server-clock.js";
import type { TruceRequest } from "../client-types.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const SENT_AT = 1_797_800_000_000;
// A 12h offer from Rookstead, looked at 8h 10m later on the server's clock: 3h 50m left.
const SERVER_NOW = SENT_AT + 8 * HOUR + 10 * MINUTE;
const offer: TruceRequest = {
  id: "t-rook",
  fromPlayerId: "ai-3",
  toPlayerId: "me",
  createdAt: SENT_AT,
  expiresAt: SENT_AT + 12 * HOUR,
  durationHours: 12,
  fromName: "Rookstead"
};
const chronicleRow: PersonalActivityDiplomacyCard = {
  kind: "DIPLOMACY",
  id: `diplomacy:TRUCE_OFFERED:ai-3:${SENT_AT}`,
  occurredAt: SENT_AT,
  event: "TRUCE_OFFERED",
  counterpartyPlayerId: "ai-3",
  counterpartyName: "Rookstead",
  durationHours: 12,
  byPlayerId: "ai-3"
};

/** What each surface says about the offer at device time `nowMs`; the dock is freshly mounted, as after a reload. */
const surfaces = (nowMs: number): { dock: string; diplomacy: string; chronicle: string } => {
  const state = { me: "me", incomingTruceRequests: [offer], incomingAllianceRequests: [] };
  return {
    dock: offerDockHtml(offerDockEntries(state, new Map(), new Set(), nowMs)),
    diplomacy: diplomacyListHtml({
      me: "me", metPlayerIds: new Set(["ai-3"]), allies: [], activeTruces: [], incomingAlliance: [], incomingTruce: [offer],
      leaderboard: [], nameOf: () => "Rookstead", colorOf: () => undefined, nowMs
    }),
    chronicle: activityCardText(chronicleRow, "me", () => undefined, () => undefined, nowMs, [offer])
  };
};

const expectAllSay = (left: string, nowMs: number): void => {
  const { dock, diplomacy, chronicle } = surfaces(nowMs);
  expect(dock).toContain(`>${left}</span>`);
  expect(dock).toContain(`>Accept ${left} truce</button>`);
  expect(diplomacy).toContain(`Truce · ${left} left`);
  expect(diplomacy).toContain(`>Accept ${left} truce</button>`);
  expect(chronicle).toBe(`Rookstead offered you a truce · 12h · ${left} left`);
};

describe("one truce offer, one time left", () => {
  it("before the first server timestamp, a reload doesn't restart the dock's countdown", () => {
    expect(serverClock.synced()).toBe(false);
    expectAllSay("3h 50m", SERVER_NOW);
  });

  it("on a device clock 40 minutes fast, every surface reads the server's clock", () => {
    const deviceNow = SERVER_NOW + 40 * MINUTE;
    serverClock.observe(SERVER_NOW, deviceNow);
    expectAllSay("3h 50m", deviceNow);
  });
});
