import { describe, expect, it } from "vitest";
import { DEFAULT_AUTO_SETTLE_PREFS, SCOUT_SURVEY_FULL_PAY_HOUSES, SCOUT_SURVEY_HOUSE_COIN, SCOUT_SURVEY_LATER_HOUSE_COIN, SCOUT_SURVEY_MAX_HOUSES, SCOUT_SURVEY_TOWN_COIN, type ScoutReportFindings } from "@border-empires/shared";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { applyRecoveredPlayerMessage } from "../event-recovery/event-recovery-player-messages.js";
import type { RecoveredPlayerState } from "../event-recovery/event-recovery-player-state.js";
import { SimulationRuntime } from "../runtime/runtime.js";
import { shouldPersistEvent } from "../simulation-persistence-queue/simulation-persistence-queue.js";
import { paySurveyBounty } from "./scout-drone-survey-bounty.js";
import { harness, homeRow, land, lastPayload, player, type Harness } from "./scout-drone-runtime.test-helpers.js";

const town = { type: "MARKET", populationTier: "TOWN" } as DomainTileState["town"];
const me = (): DomainPlayer => ({ ...player("me", ["friend"]), points: 5 });

const fly = (h: Harness, commandId: string, x = 9, y = 10): void => {
  h.explore(x, y, "me", commandId);
  const flight = h.runtime.flightFor("me")!;
  for (const step of flight.steps) h.advanceTo(step.at);
  h.advanceTo(flight.landsAt);
};
const start = (tiles: DomainTileState[], trackExplored = true): Harness => harness([...homeRow(), ...tiles], [me(), player("rival"), player("friend")], undefined, { trackExplored });
const findings = (over: Partial<ScoutReportFindings>): ScoutReportFindings => ({ towns: 0, docks: 0, waystations: 0, resourceTiles: 0, planetaryDefenseTiles: 0, empiresSighted: [], ...over });
type PlayerMessage = Extract<SimulationEvent, { eventType: "PLAYER_MESSAGE" }>;

describe("the Court's survey bounty", () => {
  it("pays for a new town and a new House when the drone lands, and says so in the report", () => {
    const h = start([land(8, 10, { town }), land(10, 12, { ownerId: "rival" })]);
    h.explore(9, 10, "me", "c1");
    expect(h.playerMap.get("me")!.points).toBe(5);
    const flight = h.runtime.flightFor("me")!;
    for (const step of flight.steps) h.advanceTo(step.at);
    h.advanceTo(flight.landsAt);
    const coin = SCOUT_SURVEY_TOWN_COIN + SCOUT_SURVEY_HOUSE_COIN;
    expect(h.playerMap.get("me")!.points).toBe(5 + coin);
    expect(lastPayload(h).report).toMatchObject({ surveyBounty: { coin, towns: 1, houses: 1 } });
  });

  it("pays nothing for the same ground again, or for more land of a House already charted", () => {
    const h = start([land(8, 10, { town }), land(10, 12, { ownerId: "rival" })]);
    fly(h, "c1");
    const after = h.playerMap.get("me")!.points;
    fly(h, "c2");
    expect(h.playerMap.get("me")!.points).toBe(after);
    h.tiles.set("16,10", land(16, 10, { ownerId: "rival" }));
    fly(h, "c3", 14, 10);
    expect(lastPayload(h).report?.empiresSighted).toEqual(["rival"]);
    expect(lastPayload(h).report?.surveyBounty).toBeUndefined();
    expect(h.playerMap.get("me")!.points).toBe(after);
  });

  it("never pays for an ally, Insurgents, or without explored memory", () => {
    const allied = start([land(8, 10, { ownerId: "friend", town }), land(9, 8, { ownerId: "barbarian-1" })]);
    fly(allied, "c1");
    expect(allied.playerMap.get("me")!.points).toBe(5);
    const blind = start([land(8, 10, { town })], false);
    fly(blind, "c1");
    expect(blind.playerMap.get("me")!.points).toBe(5);
  });

  it("does not resend the payment with the held report", () => {
    const h = start([land(8, 10, { town })]);
    fly(h, "c1");
    expect(lastPayload(h).surveyPaid).toEqual({ houseIds: [], balance: 5 + SCOUT_SURVEY_TOWN_COIN });
    h.runtime.sendTo("me");
    expect(lastPayload(h).report?.surveyBounty?.coin).toBe(SCOUT_SURVEY_TOWN_COIN);
    expect(lastPayload(h).surveyPaid).toBeUndefined();
  });

  it("pays far less per House after the first few, also within one flight, so charting a whole contest stays small", () => {
    const explorer = { points: 0, chartedHouseIds: Array.from({ length: SCOUT_SURVEY_FULL_PAY_HOUSES - 1 }, (_, i) => `h${i}`) };
    expect(paySurveyBounty(explorer, findings({ empiresSighted: ["a", "b", "c"] }))?.bounty.coin).toBe(SCOUT_SURVEY_HOUSE_COIN + 2 * SCOUT_SURVEY_LATER_HOUSE_COIN);
    const contest = { points: 0 };
    paySurveyBounty(contest, findings({ empiresSighted: Array.from({ length: 100 }, (_, i) => `h${i}`) }));
    expect(contest.points).toBeLessThanOrEqual(300);
  });

  it("stops adding Houses at the cap", () => {
    const full = { points: 0, chartedHouseIds: Array.from({ length: SCOUT_SURVEY_MAX_HOUSES }, (_, i) => `h${i}`) };
    expect(paySurveyBounty(full, findings({ empiresSighted: ["one-more"] }))).toBeUndefined();
    expect(full.chartedHouseIds).toHaveLength(SCOUT_SURVEY_MAX_HOUSES);
  });

  it("survives a crash: only the landing that paid is persisted, and its replay restores coin and Houses", () => {
    const h = start([land(10, 12, { ownerId: "rival" })]);
    fly(h, "c1");
    h.runtime.sendTo("me");
    const events = h.messages.filter((m) => m.payload.type === "SCOUT_DRONE").map((m): PlayerMessage => ({ eventType: "PLAYER_MESSAGE", commandId: "c", playerId: "me", messageType: "SCOUT_DRONE", payloadJson: JSON.stringify(m.payload) }));
    const kept = events.filter(shouldPersistEvent);
    expect(kept).toHaveLength(1);
    const recovered = [{ id: "me", points: 5, chartedHouseIds: ["older"] }] as unknown as RecoveredPlayerState[];
    for (const event of kept) expect(applyRecoveredPlayerMessage(recovered, event)).toBe(true);
    expect(recovered[0]).toMatchObject({ points: 5 + SCOUT_SURVEY_HOUSE_COIN, chartedHouseIds: ["older", "rival"] });
  });

  it("saves the charted Houses in the export and the snapshot", () => {
    const runtime = new SimulationRuntime({
      now: () => 1_000,
      seedTiles: new Map(),
      initialState: { tiles: [], activeLocks: [], players: [{ id: "scout", isAi: false, points: 0, manpower: 100, techIds: [], domainIds: [], allies: [], autoSettle: { ...DEFAULT_AUTO_SETTLE_PREFS }, chartedHouseIds: ["rival"] }] }
    });
    expect(runtime.exportState().players.find((p) => p.id === "scout")?.chartedHouseIds).toEqual(["rival"]);
    expect(JSON.stringify(runtime.exportSnapshotSections())).toContain('"chartedHouseIds":["rival"]');
  });
});
