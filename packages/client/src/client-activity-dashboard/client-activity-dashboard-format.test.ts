import type { PersonalActivityCard } from "@border-empires/game-domain";
import { PLANETARY_DEFENSE_DISPLAY_NAME } from "@border-empires/shared";
import { describe, expect, it } from "vitest";
import { activityCardCoordinates, activityCardCoordinatesLabel, activityCardText, activityPlayerNameLookup } from "./client-activity-dashboard-format.js";
import { activityCardTone } from "./client-activity-dashboard-tone.js";

describe("activityCardText / activityCardCoordinates", () => {
  const noNames = () => undefined;
  const namesFrom = (map: Record<string, string>) => (id: string) => map[id];

  it("labels a won capture as an attacker plunder, with directional gold text", () => {
    const card = { kind: "COMBAT" as const, attackerId: "me", defenderId: "them", attackerWon: true, pillagedGold: 50, defenderGoldLoss: 0, x: 1, y: 2 };
    expect(activityCardText(card as any, "me", noNames)).toContain("50 coin plundered");
  });

  it("labels a raid against the viewer with directional 'raided from you' text", () => {
    const card = { kind: "COMBAT" as const, attackerId: "them", defenderId: "me", attackerWon: true, pillagedGold: 0, defenderGoldLoss: 80, x: 1, y: 2 };
    expect(activityCardText(card as any, "me", noNames)).toContain("−80 coin raided from you");
  });

  it("rounds a floating-point gold total instead of showing raw binary-float precision", () => {
    const card = { kind: "COMBAT" as const, attackerId: "me", defenderId: "them", attackerWon: true, pillagedGold: 20.339999999999996, defenderGoldLoss: 0, x: 1, y: 2 };
    expect(activityCardText(card as any, "me", noNames)).toContain("20 coin plundered");
  });

  it("resolves the other player's display name from the roster when available", () => {
    const card = { kind: "COMBAT" as const, attackerId: "me", defenderId: "rival-1", attackerWon: true, pillagedGold: 0, defenderGoldLoss: 0, x: 1, y: 2 };
    expect(activityCardText(card as any, "me", namesFrom({ "rival-1": "Osmond" }))).toContain("Osmond");
  });

  it("falls back to the raw id when a player can't be resolved (deleted/renamed, per plan §7)", () => {
    const card = { kind: "COMBAT" as const, attackerId: "me", defenderId: "gone-1", attackerWon: true, pillagedGold: 0, defenderGoldLoss: 0, x: 1, y: 2 };
    expect(activityCardText(card as any, "me", noNames)).toContain("gone-1");
  });

  it("gives a territory card its direction-appropriate sign", () => {
    const gained = { kind: "TERRITORY_FLIP_GROUP" as const, direction: "GAINED", tileCount: 4, x: 1, y: 1 };
    const lost = { kind: "TERRITORY_FLIP_GROUP" as const, direction: "LOST", tileCount: 2, x: 1, y: 1 };
    expect(activityCardText(gained as any, "me", noNames)).toBe("+4 tiles claimed");
    expect(activityCardText(lost as any, "me", noNames)).toBe("Lost 2 tiles");
  });

  // Playtest 2026-11-16: "Lost 3 tiles to Konrad · incl. your Automated Fabrication Complex" read as "lost my only town".
  it("leads a territory-loss row with the lost AFC, named as not a town", () => {
    const lost = {
      kind: "TERRITORY_FLIP_GROUP" as const, direction: "LOST", tileCount: 3, counterpartyPlayerId: "k", x: 1, y: 1,
      features: [{ kind: "AFC", count: 1 }, { kind: "DOCK", count: 1 }]
    };
    expect(activityCardText(lost as any, "me", namesFrom({ k: "Konrad" }))).toBe("Lost your AFC (Automated Fabrication Complex, not a town) to Konrad · 3 tiles · incl. your Dock");
    const captured = { ...lost, direction: "GAINED" };
    expect(activityCardText(captured as any, "me", namesFrom({ k: "Konrad" }))).toBe("Took 3 tiles from Konrad · incl. their Automated Fabrication Complex and Dock");
  });

  it("has no Center coordinates for a truncation-note card", () => {
    const note = { kind: "TRUNCATION_NOTE" as const, hiddenCount: 6 };
    expect(activityCardCoordinates(note as any)).toBeUndefined();
    expect(activityCardText(note as any, "me", noNames)).toContain("6 smaller events not shown");
  });

  it("has Center coordinates for a combat or territory card", () => {
    const combat = { kind: "COMBAT" as const, attackerId: "a", defenderId: "b", attackerWon: true, pillagedGold: 0, defenderGoldLoss: 0, x: 5, y: 9 };
    expect(activityCardCoordinates(combat as any)).toEqual({ x: 5, y: 9 });
  });

  it("renders a waystation's specific grant and keeps its Center location", () => {
    const card = { kind: "WAYSTATION_ACTIVATED" as const, grantedEffect: "TECH" as const, grantedTechId: "CARTOGRAPHY", x: 5, y: 9 };
    expect(activityCardText(card as any, "me", noNames)).toContain("CARTOGRAPHY granted");
    expect(activityCardText(card as any, "me", noNames, (id) => (id === "CARTOGRAPHY" ? "Star Charts" : undefined))).toContain("Star Charts granted");
    expect(activityCardCoordinates(card as any)).toEqual({ x: 5, y: 9 });
  });

  it("does not claim a population or technology reward that did not resolve", () => {
    const tech = { kind: "WAYSTATION_ACTIVATED" as const, grantedEffect: "TECH" as const, x: 5, y: 9 };
    const population = { kind: "WAYSTATION_ACTIVATED" as const, grantedEffect: "POPULATION" as const, x: 5, y: 9 };
    expect(activityCardText(tech as any, "me", noNames)).toContain("no unowned Manifest remained");
    expect(activityCardText(population as any, "me", noNames)).toContain("no eligible town received population");
  });

  it("renders town aftermath and building one-off effects", () => {
    const town = { kind: "TOWN_LOST" as const, townTier: "TOWN", townSurvived: false, populationBefore: 1_000, populationAfter: 500, capturedStructureTypes: [], x: 5, y: 9 };
    const building = { kind: "BUILDING_COMPLETED" as const, structureType: "MANUFACTORY", instantGold: 100, x: 4, y: 7 };
    expect(activityCardText(town as any, "me", noNames)).toContain("settlement razed");
    expect(activityCardText(building as any, "me", noNames)).toContain("+100 coin");
  });

  it("names who took or gave up a town and rounds its population", () => {
    const base = { townName: "Aurienspire Ring", townTier: "CITY", townSurvived: true, populationBefore: 50_000, populationAfter: 25354.069705641472, capturedStructureTypes: [], x: 5, y: 9 };
    const names = namesFrom({ kara: "Kara" });
    expect(activityCardText({ ...base, kind: "TOWN_LOST", counterpartyPlayerId: "kara" } as any, "me", names)).toBe("Lost Aurienspire Ring to Kara · 25354 population remaining");
    expect(activityCardText({ ...base, kind: "TOWN_CAPTURED", counterpartyPlayerId: "kara" } as any, "me", names)).toBe("Captured Aurienspire Ring from Kara · 25354 population remaining");
    // No captor: the town left the empire some other way (abandoned, cut off) and stands unclaimed.
    expect(activityCardText({ ...base, kind: "TOWN_LOST" } as any, "me", names)).toBe("Lost Aurienspire Ring · left unclaimed");
    // An unnamed town reads by its tier name, not the raw tier code ("metropolis").
    const unnamed = { ...base, townName: undefined, townTier: "METROPOLIS" };
    expect(activityCardText({ ...unnamed, kind: "TOWN_CAPTURED", counterpartyPlayerId: "kara" } as any, "me", names)).toBe("Captured a Monumental City from Kara · 25354 population remaining");
    expect(activityCardText({ ...unnamed, townTier: "GREAT_CITY", kind: "TOWN_LOST" } as any, "me", names)).toBe("Lost a Great City · left unclaimed");
    expect(activityCardText({ ...base, id: "strike", occurredAt: 1_000, kind: "TOWN_LOST", counterpartyPlayerId: "kara", lostToStrike: true, x: 1, y: 2 } as PersonalActivityCard, "me", names))
      .toBe("Lost Aurienspire Ring in a strike by Kara · left unclaimed");
    expect(activityCardText({ ...base, kind: "TOWN_LOST", townSurvived: false } as any, "me", names)).toBe("Lost Aurienspire Ring · settlement razed");
  });

  it("gives a lost or captured dock its own note naming the other player", () => {
    const names = namesFrom({ kara: "Kara" });
    expect(activityCardText({ kind: "DOCK_LOST", counterpartyPlayerId: "kara", x: 5, y: 9 } as any, "me", names)).toBe("Lost your Dock to Kara");
    expect(activityCardText({ kind: "DOCK_CAPTURED", counterpartyPlayerId: "kara", x: 5, y: 9 } as any, "me", names)).toBe("Captured a Dock from Kara");
    expect(activityCardTone({ kind: "DOCK_LOST", x: 5, y: 9 } as any, "me")).toBe("loss");
    expect(activityCardTone({ kind: "DOCK_CAPTURED", x: 5, y: 9 } as any, "me")).toBe("gain");
  });

  it("says how much manpower a captured or lost muster flag moved, and when the captor hit their cap", () => {
    const names = namesFrom({ kara: "Kara" });
    const base = { id: "m", occurredAt: 0, x: 5, y: 9, counterpartyPlayerId: "kara" };
    const captured: PersonalActivityCard = { ...base, kind: "MUSTER_CAPTURED", amount: 240, gained: 240 };
    const capped: PersonalActivityCard = { ...base, kind: "MUSTER_CAPTURED", amount: 240, gained: 90 };
    const lost: PersonalActivityCard = { ...base, kind: "MUSTER_LOST", amount: 240 };
    expect(activityCardText(captured, "me", names)).toBe("Captured muster flag from Kara · +240 manpower");
    expect(activityCardText(capped, "me", names)).toBe("Captured muster flag from Kara · +90 manpower (240 on flag, at cap)");
    expect(activityCardText(lost, "me", names)).toBe("Lost muster flag to Kara · −240 manpower");
    expect(activityCardText({ ...lost, regiments: 2 }, "me", names)).toBe("Lost muster flag to Kara · 2 regiments destroyed");
    expect(activityCardText({ ...lost, regiments: 1, fellBack: 2 }, "me", names)).toBe("Lost muster flag to Kara · 1 regiment destroyed, 2 fell back");
    expect(activityCardText({ ...lost, regiments: 1, cutOff: true }, "me", names)).toBe("Lost muster flag · cut off by Kara · 1 regiment destroyed");
    expect(activityCardText({ ...lost, regiments: 4, purged: true }, "me", names)).toBe("Lost muster flag · Aether Purge by Kara · 4 regiments destroyed");
    expect(activityCardTone(captured, "me")).toBe("gain");
    expect(activityCardTone(lost, "me")).toBe("loss");
  });

  it("names completed buildings by their player-facing name, not the backend id", () => {
    const tradeNexus = { kind: "BUILDING_COMPLETED" as const, structureType: "TRADE_NEXUS", x: 4, y: 7 };
    const incubationEngine = { kind: "BUILDING_COMPLETED" as const, structureType: "INCUBATION_ENGINE", x: 4, y: 7 };
    const unknown = { kind: "BUILDING_COMPLETED" as const, structureType: "SOME_FUTURE_HALL", x: 4, y: 7 };
    expect(activityCardText(tradeNexus as any, "me", noNames)).toBe("Trade Nexus completed");
    expect(activityCardText(incubationEngine as any, "me", noNames)).toBe("Incubation Engine completed");
    expect(activityCardText(unknown as any, "me", noNames)).toBe("Some future hall completed");
  });

  it("summarises a scout drone's report with its target tile", () => {
    const report: PersonalActivityCard = {
      kind: "SCOUT_REPORT", id: "scout-1", occurredAt: 0, x: 40, y: 12,
      towns: 1, docks: 1, waystations: 0, resourceTiles: 3, planetaryDefenseTiles: 0, empiresSighted: [], blockedByPlayerId: "kara"
    };
    expect(activityCardText(report, "me", namesFrom({ kara: "Kara" }))).toBe("Scout drone found 1 town, 1 dock, 3 resource tiles · turned back at Kara's border");
    expect(activityCardCoordinatesLabel(report)).toBe("(40, 12)");
    const empty: PersonalActivityCard = { kind: "SCOUT_REPORT", id: "scout-2", occurredAt: 0, x: 1, y: 1, towns: 0, docks: 0, waystations: 0, resourceTiles: 0, planetaryDefenseTiles: 0, empiresSighted: [] };
    expect(activityCardText(empty, "me", noNames)).toBe("Scout drone found nothing new");
  });

  it("names the empire whose scout drone crossed the viewer's land", () => {
    const sighted: PersonalActivityCard = { kind: "SCOUT_SIGHTED", id: "seen-1", occurredAt: 0, x: 8, y: 10, scoutPlayerId: "kara" };
    expect(activityCardText(sighted, "me", namesFrom({ kara: "Kara" }))).toBe("Foreign scouts sighted over your land: Kara");
    expect(activityCardCoordinatesLabel(sighted)).toBe("(8, 10)");
  });
});

describe("activityPlayerNameLookup", () => {
  const leaderboardWith = (entries: Array<{ id: string; name: string }>) => ({
    overall: entries.map((entry, index) => ({ ...entry, tiles: 1, incomePerMinute: 1, techs: 1, manpowerCap: 100, score: 1, rank: index + 1 })),
    selfOverall: undefined,
    selfByTiles: undefined,
    selfByIncome: undefined,
    selfByTechs: undefined,
    byTiles: [],
    byIncome: [],
    byTechs: []
  });

  it("names an AI by its leaderboard name instead of the stable \"AI N\" diplomacy name", () => {
    const lookup = activityPlayerNameLookup({ playerNames: new Map([["ai-5", "AI 5"]]), leaderboard: leaderboardWith([{ id: "ai-5", name: "Astrid" }]) });
    expect(lookup("ai-5")).toBe("Astrid");
  });

  it("keeps a human's fresh playerNames entry over a stale leaderboard name", () => {
    const lookup = activityPlayerNameLookup({ playerNames: new Map([["player-2", "Rex"]]), leaderboard: leaderboardWith([{ id: "player-2", name: "Bob" }]) });
    expect(lookup("player-2")).toBe("Rex");
  });

  it("names barbarians as Planetary Defense, as the rest of the UI does", () => {
    const lookup = activityPlayerNameLookup({ playerNames: new Map(), leaderboard: leaderboardWith([]) });
    expect(lookup("barbarian-1")).toBe(PLANETARY_DEFENSE_DISPLAY_NAME);
  });

  it("falls back to playerNames for an AI missing from the leaderboard", () => {
    const lookup = activityPlayerNameLookup({ playerNames: new Map([["ai-7", "AI 7"]]), leaderboard: leaderboardWith([]) });
    expect(lookup("ai-7")).toBe("AI 7");
  });
});

describe("activityCardCoordinatesLabel", () => {
  it("formats a located card as \"(x, y)\"", () => {
    const card = { kind: "TERRITORY_FLIP_GROUP" as const, id: "a", occurredAt: 1, direction: "GAINED" as const, counterpartyPlayerId: undefined, tileCount: 1, x: 12, y: 0 };
    expect(activityCardCoordinatesLabel(card)).toBe("(12, 0)");
  });

  it("has no label for the truncation note", () => {
    expect(activityCardCoordinatesLabel({ kind: "TRUNCATION_NOTE", id: "t", occurredAt: 1, hiddenCount: 3 } as any)).toBeUndefined();
  });
});
