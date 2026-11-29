// @vitest-environment happy-dom
// Owner decisions 2026-11-27 and 2026-11-29: every treaty is fealty, one liege
// and one sworn House, and no surface names an equal alliance. The deal screen
// offers both sides; everything else reads the liege the gateway recorded when
// the offer was sent (client-fealty-recorded.ts). "peer" below is a legacy bond
// stored with no liege, which reads "Bound by oath" until the gateway gives it one.
import { describe, expect, it, vi } from "vitest";

import type { PersonalActivityDiplomacyCard } from "@border-empires/game-domain";
import type { LeaderboardOverallEntry } from "../client-types.js";
import { diplomacyCardText } from "../client-activity-dashboard/client-activity-dashboard-diplomacy-text.js";
import { handleDiplomacySocketMessage } from "../client-diplomacy-notifications/client-diplomacy-messages.js";
import { offerDockEntries } from "../client-diplomacy-offer-dock/client-diplomacy-offer-dock.js";
import { closeDiplomacyTradeScreen, openDiplomacyTradeScreen } from "../client-diplomacy-trade/client-diplomacy-trade.js";
import { dealSummaryHtml } from "../client-diplomacy-trade/client-diplomacy-trade-deal.js";
import { diplomacyTradeDepsFor } from "../client-diplomacy-trade/client-diplomacy-trade-deps.js";
import { tradeVerdict, type TradeSelection } from "../client-diplomacy-trade/client-diplomacy-trade-view.js";
import { dealPactHtml } from "../client-hud-v2/client-hud-v2-diplomacy-pact.js";
import { diplomacyListHtml, empireStance } from "../client-hud-v2/client-hud-v2-diplomacy.js";
import { diplomacyActionForOwner } from "../client-tile-action-diplomacy/client-tile-action-diplomacy.js";
import type { AllianceFealty } from "@border-empires/shared";
import { fealtyLookupFor } from "./client-fealty.js";
import { recordedFealtyLookupFor } from "./client-fealty-recorded.js";

const rank = (id: string, tiles: number, position: number): LeaderboardOverallEntry => ({ id, name: id, tiles, incomePerMinute: 0, techs: 0, manpowerCap: 0, score: tiles, rank: position });
// You hold 41 garrisoned tiles: "big" has 900, "peer" 60 (both: start on Swear), "small" 10 (start on Demand).
const leaderboard = { overall: [rank("big", 900, 1), rank("peer", 60, 2), rank("me", 41, 3), rank("small", 10, 4)], selfOverall: rank("me", 41, 3) };
const fealtyWith = fealtyLookupFor({ me: "me", leaderboard });
// What the gateway records (null below: no record, an offer from before it was recorded) for each pair at send time: the larger House is liege.
const LIEGE: Record<string, string | null> = { big: "big", small: "me", peer: null };
const recorded = (otherId: string): AllianceFealty => ({ liegePlayerId: LIEGE[otherId] ?? null });
const request = (id: string, fromPlayerId: string, toPlayerId: string, fealty: AllianceFealty | null = recorded(fromPlayerId === "me" ? toPlayerId : fromPlayerId)) =>
  ({ id, fromPlayerId, toPlayerId, createdAt: 0, fromName: fromPlayerId, toName: toPlayerId, ...(fealty ? { fealty } : {}) });
const allianceFealty = { big: recorded("big"), small: recorded("small"), peer: recorded("peer") };

describe("deal screen", () => {
  const alliance: TradeSelection = { kind: "alliance", durationHours: 12, terms: { give: { gold: 0 }, ask: { gold: 0 } } };
  const human = { found: true as const, targetPlayerName: "big", targetPlayerId: "big", ai: false };
  const verdict = (fealty: "SWEAR" | "DEMAND") =>
    tradeVerdict({ targetName: "big", reply: human, selection: alliance, own: { gold: 0 }, cooldownRemainingMs: 0, fealty });

  it("labels the send button and the deal line by the side picked", () => {
    expect(verdict("SWEAR").sendLabel).toBe("Swear fealty");
    expect(verdict("DEMAND").sendLabel).toBe("Demand fealty");
    expect(dealSummaryHtml({ selection: alliance, treaty: "alliance", targetName: "big", fealty: "SWEAR" })).toContain("<span>Swear fealty</span>");
    expect(dealSummaryHtml({ selection: { ...alliance, fealty: "DEMAND" }, treaty: "alliance", targetName: "big" })).toContain("<span>Demand fealty</span>");
  });

  it("says the realm's land is won by its largest House, and never says alliance", () => {
    expect(verdict("SWEAR").text).toContain("won by its largest House");
    expect(verdict("DEMAND").text).not.toMatch(/allian|\bally\b|allies/i);
  });

  it("starts the open deal screen on the side sizes suggest", () => {
    openDiplomacyTradeScreen({ targetName: "small", targetPlayerId: "small", kind: "alliance", durationHours: 12 }, { send: vi.fn(), ownHoldings: () => ({ gold: 0 }), fealtyWith });
    expect(document.querySelector('[data-trade-kind="alliance:DEMAND"]')?.getAttribute("aria-pressed")).toBe("true");
    closeDiplomacyTradeScreen();
  });

  it("starts each target on a side from the client's leaderboard, a pending offer's recorded side first", () => {
    const deps = diplomacyTradeDepsFor({ me: "me", gold: 0, leaderboard }, vi.fn());
    expect(deps.fealtyWith?.("big")).toBe("SWEAR");
    expect(deps.fealtyWith?.("small")).toBe("DEMAND");
    expect(deps.fealtyWith?.("peer")).toBe("SWEAR");
    // "small" demanded your fealty: a counter keeps that side, though you are bigger.
    const countering = diplomacyTradeDepsFor({ me: "me", gold: 0, leaderboard, incomingAllianceRequests: [request("a1", "small", "me", { liegePlayerId: "small" })] }, vi.fn());
    expect(countering.fealtyWith?.("small")).toBe("SWEAR");
  });
});

describe("offer the recipient sees", () => {
  it("reads 'swears fealty' / 'demands your fealty' / an oath for a legacy offer with no liege yet", () => {
    const state = { me: "me", incomingTruceRequests: [], incomingAllianceRequests: [request("a1", "small", "me"), request("a2", "big", "me"), request("a3", "peer", "me")] };
    const headlines = Object.fromEntries(offerDockEntries(state, new Map(), new Set(), 0, () => undefined).map((e) => [e.fromName, e.headline]));
    expect(headlines).toEqual({ small: "swears fealty", big: "demands your fealty", peer: "offers an oath of fealty" });
  });
});

describe("Diplomacy list and ally status", () => {
  const lookup = (allies: string[], incoming: ReturnType<typeof request>[] = [], outgoing: ReturnType<typeof request>[] = []) =>
    recordedFealtyLookupFor({ me: "me", allies, allianceFealty, incomingAllianceRequests: incoming, outgoingAllianceRequests: outgoing });
  const base = { me: "me", metPlayerIds: new Set<string>(), activeTruces: [], incomingTruce: [], leaderboard: leaderboard.overall, nameOf: (id: string) => id, colorOf: () => undefined, nowMs: 0 };

  it("shows a liege, a sworn House, and an oath for a legacy bond: never 'Ally'", () => {
    expect(empireStance("big", { ...base, allies: ["big"], fealtyWith: lookup(["big"]) }).label).toBe("Your liege");
    expect(empireStance("small", { ...base, allies: ["small"], fealtyWith: lookup(["small"]) }).label).toBe("Sworn to you");
    expect(empireStance("peer", { ...base, allies: ["peer"], fealtyWith: lookup(["peer"]) }).label).toBe("Bound by oath");
    expect(empireStance("big", { allies: ["big"], activeTruces: [], nowMs: 0 }).label).toBe("Bound by oath");
  });

  it("words incoming and sent offers", () => {
    const incoming = [request("a1", "small", "me")], outgoing = [request("a2", "me", "big")];
    const html = diplomacyListHtml({ ...base, allies: [], incomingAlliance: incoming, outgoingAlliance: outgoing, fealtyWith: lookup([], incoming, outgoing) });
    expect(html).toContain("Swears fealty");
    expect(html).toContain("Fealty offered");
  });

  // Playtest run 5 (pt-diplomat): offers re-read from sizes changed their wording; the record never does.
  it("keeps a sent offer's recorded side when sizes change, and reads an unrecorded legacy offer as an oath", () => {
    const outgoing = [request("a1", "me", "big", { liegePlayerId: "me" }), request("a2", "me", "small", null)];
    const html = diplomacyListHtml({ ...base, allies: [], incomingAlliance: [], outgoingAlliance: outgoing, fealtyWith: lookup([], [], outgoing) });
    expect(html).toContain("Fealty demanded");
    expect(html).toContain("Oath offered");
    expect(html).not.toMatch(/Alliance/);
  });

  it("a bond with no recorded liege reads 'Bound by oath' whatever the sizes", () => {
    const unrecorded = recordedFealtyLookupFor({ me: "me", allies: ["big"], allianceFealty: {}, incomingAllianceRequests: [], outgoingAllianceRequests: [] });
    expect(empireStance("big", { ...base, allies: ["big"], fealtyWith: unrecorded }).label).toBe("Bound by oath");
  });

  it("names the pact and the tile menu entry", () => {
    expect(dealPactHtml({ targetId: "big", allies: ["big"], activeTruces: [], activeAllianceBreaks: [], nowMs: 0, allyLabel: "Your liege" })).toContain(">Your liege<");
    expect(dealPactHtml({ targetId: "big", allies: ["big"], activeTruces: [], activeAllianceBreaks: [], nowMs: 0 })).toContain(">Bound by oath<");
    const tileState = { me: "me", allianceFealty, allies: ["small", "peer"], incomingAllianceRequests: [], outgoingAllianceRequests: [], incomingTruceRequests: [], outgoingTruceRequests: [] };
    const deps = { activeTruceWithPlayer: () => undefined };
    expect(diplomacyActionForOwner(tileState, "small", deps).detail).toBe("Sworn to you");
    expect(diplomacyActionForOwner(tileState, "peer", deps).detail).toBe("Bound by oath");
    expect(diplomacyActionForOwner({ ...tileState, allianceFealty: {} }, "small", deps).detail).toBe("Bound by oath");
  });
});

describe("feed", () => {
  const state = () => ({
    me: "me", allianceFealty: {} as Record<string, AllianceFealty>,
    notifiedIncomingDiplomacyRequestIds: new Set<string>(), notifiedDiplomacyIdsLoadedFor: "",
    allies: [] as string[], activeAllianceBreaks: [], recentAllianceBreaks: [],
    incomingAllianceRequests: [] as ReturnType<typeof request>[], outgoingAllianceRequests: [] as ReturnType<typeof request>[],
    activeTruces: [], truceBreaksThisSeason: [], incomingTruceRequests: [], outgoingTruceRequests: []
  });
  const deps = () => ({ pushFeed: vi.fn(), showCaptureAlert: vi.fn(), playerNameForOwner: () => undefined });

  it("logs a sent offer and an incoming one as fealty", () => {
    const d = deps();
    handleDiplomacySocketMessage(state(), { type: "ALLIANCE_REQUESTED", request: request("a1", "me", "big"), targetName: "Big" }, d);
    handleDiplomacySocketMessage(state(), { type: "ALLIANCE_REQUEST_INCOMING", request: request("a2", "small", "me"), fromName: "Small" }, d);
    expect(d.pushFeed).toHaveBeenNthCalledWith(1, "Fealty offered to Big.", "alliance", "success");
    expect(d.pushFeed).toHaveBeenNthCalledWith(2, "Small swears fealty.", "alliance", "info");
  });

  it("rewords the answer to your offer; an accepted offer does not pop up", () => {
    const d = deps();
    const s = state();
    s.outgoingAllianceRequests = [request("a1", "me", "big")];
    handleDiplomacySocketMessage(s, { type: "ALLIANCE_UPDATE", allies: ["big"], allianceFealty: { big: recorded("big") }, outgoingAllianceRequests: [], announcement: "Big accepted your alliance. Big trusts you." }, d);
    expect(d.pushFeed).toHaveBeenCalledWith("Big accepted your fealty. Big trusts you.", "alliance", "success");
    expect(d.showCaptureAlert).not.toHaveBeenCalled();
    expect(s.allianceFealty).toEqual({ big: { liegePlayerId: "big" } });
  });

  it("passes a gateway's own fealty wording through, titled by the recorded side", () => {
    const d = deps();
    const s = state();
    s.outgoingAllianceRequests = [request("a1", "me", "small", { liegePlayerId: "me" })];
    handleDiplomacySocketMessage(s, { type: "ALLIANCE_UPDATE", allies: ["small"], allianceFealty: { small: { liegePlayerId: "me" } }, outgoingAllianceRequests: [], announcement: "Small swore fealty to you." }, d);
    expect(d.pushFeed).toHaveBeenCalledWith("Small swore fealty to you.", "alliance", "success");
  });
});

describe("Chronicle", () => {
  const card = (event: PersonalActivityDiplomacyCard["event"], counterpartyPlayerId: string, byPlayerId?: string, fealty: AllianceFealty | null = recorded(counterpartyPlayerId)): PersonalActivityDiplomacyCard => ({
    kind: "DIPLOMACY", id: "c", occurredAt: 0, event, counterpartyPlayerId, counterpartyName: counterpartyPlayerId, ...(byPlayerId ? { byPlayerId } : {}), ...(fealty ? { fealty } : {})
  });
  const text = (c: PersonalActivityDiplomacyCard) => diplomacyCardText(c, "me", () => undefined, 0);

  it("words formed, offered and declined bonds as fealty from the recorded liege", () => {
    expect(text(card("ALLIANCE_FORMED", "big"))).toBe("You swore fealty to big");
    expect(text(card("ALLIANCE_FORMED", "small"))).toBe("small swore fealty to you");
    expect(text(card("ALLIANCE_OFFERED", "big", "me"))).toBe("You offered big your fealty");
    expect(text(card("ALLIANCE_OFFERED", "big", "big"))).toBe("big demanded your fealty");
    expect(text(card("ALLIANCE_DECLINED", "small", "small"))).toBe("small refused to swear fealty");
  });

  it("words a legacy row with no liege and a broken bond as an oath of fealty, never an alliance", () => {
    expect(text(card("ALLIANCE_FORMED", "peer"))).toBe("Oath of fealty with peer sworn");
    expect(text(card("ALLIANCE_BROKEN", "big"))).toBe("Oath of fealty with big broken");
    expect(text(card("ALLIANCE_OFFERED", "small", "me", { liegePlayerId: null }))).toBe("You offered small an oath of fealty");
    expect(text(card("ALLIANCE_FORMED", "big", undefined, null))).not.toMatch(/allian/i);
  });
});
