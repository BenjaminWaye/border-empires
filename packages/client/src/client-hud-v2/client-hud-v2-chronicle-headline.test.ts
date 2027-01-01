// 10-persona playtest: Henrik pieced "lost 129 tiles, all 4 towns, respawned" together from ~15
// Chronicle rows, and the summary read "−1" town. The Yours view now opens on a short headline.
import type { PersonalActivityCard, PersonalActivityTimeline } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";
import { chronicleHeadlineHtml, chronicleHeadlineLines, chronicleHeadlineTally, type ChronicleHeadlineInput } from "./client-hud-v2-chronicle-headline.js";
import type { Tile } from "../client-types.js";
import { openMarches } from "./client-hud-v2-chronicle-open-marches.js";
import { chronicleHtml } from "./client-hud-v2-chronicle.js";

const timeline = (cards: PersonalActivityCard[], extra: Partial<PersonalActivityTimeline> = {}, summary: Partial<PersonalActivityTimeline["summary"]> = {}): PersonalActivityTimeline => ({
  playerId: "me", from: 0, to: 1_000,
  summary: { tilesClaimed: 0, tilesLost: 0, waystationsActivated: 0, townsCaptured: 0, townsLost: 0, buildingsCompleted: 0, ...summary },
  goldPlundered: 0, goldRaidedFromYou: 0, manpowerSpentAttacking: 0, cards, truncated: false, ...extra
});

const townLost = (id: string, at: number): PersonalActivityCard => ({
  kind: "TOWN_LOST", id, occurredAt: at, x: 1, y: 1, townTier: "TOWN", townSurvived: true,
  populationBefore: 100, populationAfter: 100, capturedStructureTypes: [], counterpartyPlayerId: "konrad"
});

const names = (id: string): string | undefined => ({ konrad: "Konrad", maren: "Maren" })[id];
const input = (t: PersonalActivityTimeline, extra: Partial<ChronicleHeadlineInput> = {}): ChronicleHeadlineInput =>
  ({ me: "me", timeline: t, awaySince: 500, nameOf: names, ...extra });

const henrik = (): PersonalActivityTimeline => timeline([
  { kind: "TERRITORY_FLIP_GROUP", id: "t1", occurredAt: 600, direction: "LOST", counterpartyPlayerId: "konrad", tileCount: 120, x: 3, y: 3, features: [{ kind: "AFC", count: 1 }] },
  { kind: "SIEGE", id: "s1", occurredAt: 610, startedAt: 550, x: 4, y: 4, outcome: "FELL", assaultsRepelled: 2, originsSeized: 0, attackerIds: ["konrad"], manpowerSpentAgainst: 50, capturedBy: "konrad" },
  { kind: "COMBAT_GROUP", id: "g1", occurredAt: 620, role: "DEFENDER", counterpartyPlayerId: "konrad", attempts: 9, captures: 8, originsSeized: 0, manpowerLoss: 90, pillagedGold: 300, defenderGoldLoss: 300.4, x: 5, y: 5 },
  { kind: "COMBAT", id: "c1", occurredAt: 630, attackerId: "konrad", defenderId: "me", attackerWon: false, manpowerLoss: 5, x: 6, y: 6, pillagedGold: 0, defenderGoldLoss: 40, targetWasSettled: true },
  townLost("town-1", 640), townLost("town-2", 650), townLost("town-3", 660), townLost("town-4", 670),
  townLost("before-away", 400),
  { kind: "DIPLOMACY", id: "d1", occurredAt: 700, event: "TRUCE_ENDED", counterpartyPlayerId: "maren", counterpartyName: "Maren of Old" },
  { kind: "DIPLOMACY", id: "d2", occurredAt: 710, event: "TRUCE_BROKEN", counterpartyPlayerId: "konrad", counterpartyName: "Konrad", byPlayerId: "me" }
]);

describe("Chronicle headline", () => {
  it("sums a multi-town loss, names the AFC and the new start", () => {
    const tally = chronicleHeadlineTally(input(henrik(), { respawn: { at: 800, reasonCode: "eliminated", spawnTileKey: "12,40" } }));
    expect(tally).toMatchObject({ tilesLost: 129, townsLost: 4, afcsLost: 1, newStart: { x: 12, y: 40 }, coinRaided: 340 });
    expect(chronicleHeadlineLines(tally)).toEqual([
      "Lost 129 tiles, 4 towns and your AFC.",
      "Wiped out · new start at (12, 40).",
      "340 coin raided."
    ]);
  });

  it("names an AFC lost in a siege as the AFC, not a town", () => {
    const t = timeline([{ kind: "SIEGE", id: "s", occurredAt: 600, startedAt: 550, x: 1, y: 1, outcome: "FELL", assaultsRepelled: 0, originsSeized: 0, attackerIds: ["konrad"], manpowerSpentAgainst: 5, capturedFeatures: [{ kind: "AFC", count: 1 }] }]);
    expect(chronicleHeadlineLines(chronicleHeadlineTally(input(t)))).toEqual(["Lost 1 tile and your AFC."]);
  });

  it("uses the window's summary when away for all of it, so capped-off town cards still count", () => {
    const t = timeline([townLost("only-card", 600)], { from: 100, goldRaidedFromYou: 1_234.6 }, { tilesLost: 129, tilesClaimed: 3, townsLost: 4, featuresLost: [{ kind: "AFC", count: 1 }] });
    const lines = chronicleHeadlineLines(chronicleHeadlineTally(input(t, { awaySince: 50 })));
    expect(lines).toEqual(["Gained 3 tiles.", "Lost 129 tiles, 4 towns and your AFC.", "1,235 coin raided."]);
  });

  // Visit loop report: what the player's own orders produced comes before what was taken from them.
  it("opens with the player's own results: builds finished, waystations activated, ground taken", () => {
    const t = timeline([
      { kind: "BUILDING_COMPLETED", id: "b1", occurredAt: 600, x: 1, y: 1, structureType: "FORT" },
      { kind: "BUILDING_COMPLETED", id: "b2", occurredAt: 610, x: 2, y: 2, structureType: "FARMSTEAD" },
      { kind: "BUILDING_COMPLETED", id: "old", occurredAt: 400, x: 3, y: 3, structureType: "FORT" },
      { kind: "TERRITORY_FLIP_GROUP", id: "g", occurredAt: 620, direction: "GAINED", counterpartyPlayerId: undefined, tileCount: 6, x: 4, y: 4 },
      { kind: "TERRITORY_FLIP_GROUP", id: "l", occurredAt: 630, direction: "LOST", counterpartyPlayerId: "konrad", tileCount: 2, x: 5, y: 5 }
    ]);
    const tally = chronicleHeadlineTally(input(t));
    expect(tally).toMatchObject({ buildingsCompleted: 2, waystationsActivated: 0, tilesGained: 6, tilesLost: 2 });
    expect(chronicleHeadlineLines(tally)).toEqual(["Built 2 structures · gained 6 tiles.", "Lost 2 tiles."]);
    expect(chronicleHeadlineLines({ ...tally, buildingsCompleted: 0, waystationsActivated: 1, tilesGained: 0 })).toEqual(["Activated 1 waystation.", "Lost 2 tiles."]);
  });

  it("keeps the alarm colour when there is nothing gained to open with", () => {
    const loss = timeline([{ kind: "TERRITORY_FLIP_GROUP", id: "l", occurredAt: 630, direction: "LOST", counterpartyPlayerId: "konrad", tileCount: 2, x: 5, y: 5 }]);
    expect(chronicleHeadlineHtml(input(loss))).toContain(`class="v2c-headline v2c-headline-loss"`);
    const both = timeline([...loss.cards, { kind: "BUILDING_COMPLETED", id: "b", occurredAt: 600, x: 1, y: 1, structureType: "FORT" }]);
    expect(chronicleHeadlineHtml(input(both))).toContain(`class="v2c-headline" role="status"`);
  });

  it("ignores a recovery respawn and a truce the player broke", () => {
    const t = timeline([{ kind: "DIPLOMACY", id: "d", occurredAt: 600, event: "TRUCE_BROKEN", counterpartyPlayerId: "konrad", counterpartyName: "Konrad", byPlayerId: "me" }]);
    expect(chronicleHeadlineHtml(input(t, { respawn: { at: 700, reasonCode: "auth_recovery", spawnTileKey: "1,1" } }))).toBe("");
  });

  it("is labelled since the player last looked, not since they left: it also fires mid-session (Playtest Run 4)", () => {
    const t = timeline([{ kind: "TERRITORY_FLIP_GROUP", id: "t", occurredAt: 610, direction: "GAINED", counterpartyPlayerId: undefined, tileCount: 3, x: 1, y: 1 }]);
    const html = chronicleHeadlineHtml(input(t));
    expect(html).toContain("Since you last looked");
    expect(html).not.toContain("Since you left");
  });

  // docs/activity-dashboard-plan.md §4.2: a truncated report must not read as the whole absence.
  it("says it covers the last 36 hours, and how long the player was away, after a longer absence", () => {
    const hour = 3_600_000;
    const now = 100 * hour;
    const card: PersonalActivityCard = { kind: "TERRITORY_FLIP_GROUP", id: "t", occurredAt: now - hour, direction: "GAINED", counterpartyPlayerId: undefined, tileCount: 3, x: 1, y: 1 };
    const t = timeline([card], { from: now - 36 * hour, to: now }, { tilesClaimed: 3 });
    const back = { elapsedMs: 75 * hour, goldEarned: 0, manpowerRefilled: 0, flagsDrawn: 0, incomeCapped: false, at: now };
    const heading = (extra: Partial<ChronicleHeadlineInput>): string => /v2c-headline-h">([^<]*)</.exec(chronicleHeadlineHtml(input(t, extra)))![1]!;
    expect(heading({ awaySince: now - 76 * hour, welcomeBack: back })).toBe("You were away 3d 3h");
    const land = { tilesBefore: 140, tilesNow: 96, townsBefore: 5, townsNow: 5, takenBy: [] };
    const long = chronicleHeadlineHtml(input(t, { awaySince: now - 76 * hour, welcomeBack: { ...back, land } }));
    expect([...long.matchAll(/v2c-headline-line">(.*?)<\/p>/g)].map((m) => m[1]!.replace(/<[^>]*>/g, ""))).toEqual(["Since you left: land 140 → 96 tiles.", "Last 36 hours:", "Gained 3 tiles."]);
    const quiet = timeline([], { from: now - 36 * hour, to: now });
    expect(chronicleHeadlineHtml(input(quiet, { awaySince: now - 76 * hour, welcomeBack: { ...back, land } }))).toContain("v2c-headline-loss");
    // Kept playing without opening the Chronicle: not away, but the report is still cut short.
    expect(heading({ awaySince: now - 76 * hour, welcomeBack: { ...back, elapsedMs: 2 * hour } })).toBe("Last 36 hours only · last looked 3d 4h ago");
    expect(heading({ awaySince: 0 })).toBe("Last 36 hours only");
    expect(heading({ awaySince: now - 9 * hour, welcomeBack: { ...back, elapsedMs: 5 * hour } })).toBe("Since you last looked");
  });

  // Fast playtest run 9, pt-explorer: "+439 tiles" was the evening's own work, over a night that had lost 115.
  it("counts from when the player left after a night away, not from their last look", () => {
    const hour = 3_600_000;
    const now = 100 * hour;
    const flip = (id: string, at: number, direction: "GAINED" | "LOST", tileCount: number): PersonalActivityCard => ({ kind: "TERRITORY_FLIP_GROUP", id, occurredAt: at, direction, counterpartyPlayerId: undefined, tileCount, x: 1, y: 1 });
    const t = timeline([flip("evening", now - 23 * hour, "GAINED", 439), flip("night", now - 5 * hour, "LOST", 115)], { from: now - 36 * hour, to: now });
    const said = (elapsedMs: number): string => chronicleHeadlineHtml(input(t, { awaySince: now - 24 * hour, welcomeBack: { elapsedMs, goldEarned: 0, manpowerRefilled: 0, flagsDrawn: 0, incomeCapped: false, at: now } })).replace(/<[^>]*>/g, "");
    expect(said(22 * hour)).toBe("While you were awayLost 115 tiles.");
    // A short break is not a night: everything since the last look still counts.
    expect(said(hour)).toBe("Since you last lookedGained 439 tiles.Lost 115 tiles.");
  });

  // PR 3424 review: "Last 36 hours only … Nobody attacked you." over 115 tiles lost 30 hours ago.
  it("says it covers the night away, however long ago the player last looked", () => {
    const hour = 3_600_000;
    const now = 100 * hour;
    const lost: PersonalActivityCard = { kind: "TERRITORY_FLIP_GROUP", id: "l", occurredAt: now - 30 * hour, direction: "LOST", counterpartyPlayerId: undefined, tileCount: 115, x: 1, y: 1 };
    const t = timeline([lost], { from: now - 36 * hour, to: now });
    const back = { elapsedMs: 22 * hour, goldEarned: 10, manpowerRefilled: 0, flagsDrawn: 0, incomeCapped: false, at: now };
    for (const awaySince of [now - 40 * hour, 0]) {
      const html = chronicleHeadlineHtml(input(t, { awaySince, welcomeBack: back }));
      expect(html).toContain(">While you were away<");
      expect(html).not.toContain("hours only");
    }
  });

  it("leaves out what the player did after coming back, in the headline and the lifted rows", () => {
    const hour = 3_600_000;
    const now = 100 * hour;
    const at = now - hour / 2;
    const flip = (id: string, occurredAt: number, tileCount: number): PersonalActivityCard => ({ kind: "TERRITORY_FLIP_GROUP", id, occurredAt, direction: "GAINED", counterpartyPlayerId: undefined, tileCount, x: 1, y: 1 });
    const t = timeline([flip("evening", now - 24 * hour, 439), flip("night", now - 5 * hour, 7), flip("back", now - hour / 4, 50)], { from: now - 36 * hour, to: now });
    const back = { elapsedMs: 22 * hour, goldEarned: 0, manpowerRefilled: 0, flagsDrawn: 0, incomeCapped: false, at };
    expect(chronicleHeadlineHtml(input(t, { awaySince: now - 25 * hour, welcomeBack: back })).replace(/<[^>]*>/g, "")).toBe("While you were awayGained 7 tiles.");
    const html = chronicleHtml({
      me: "me", timeline: t, loading: false, error: undefined, rivalFilter: "", selectedId: undefined,
      nameOf: names, colorOf: () => undefined, techName: () => undefined, nowMs: now, awaySince: now - 25 * hour, awayUntil: at, welcomeBack: back
    });
    const lifted = html.slice(html.indexOf("YOUR RESULTS WHILE YOU WERE AWAY")).split('class="v2c-day')[0]!;
    expect(html).toContain("YOUR RESULTS WHILE YOU WERE AWAY");
    expect(lifted).toContain("7 tiles");
    expect(lifted).not.toContain("50 tiles");
    expect(lifted).not.toContain("439 tiles");
  });

  // Fast playtest run 9, pt-techtree: could now afford the Manifest they came back for, and nothing said so.
  it("says when the coin earned while away reached the next Manifest", () => {
    const hour = 3_600_000;
    const now = 100 * hour;
    const back = { elapsedMs: 22 * hour, goldEarned: 95, manpowerRefilled: 0, flagsDrawn: 0, incomeCapped: false, at: now };
    const said = (gold: number, cost: number | undefined): string =>
      chronicleHeadlineHtml(input(timeline([], { from: now - 36 * hour, to: now }), { awaySince: now - 23 * hour, welcomeBack: back, manifest: { gold, cost } }));
    expect(said(185, 170)).toContain("Coin now covers the next Manifest.");
    expect(said(185, 80)).not.toContain("Coin now covers");
    expect(said(150, 170)).not.toContain("Coin now covers");
    expect(said(185, undefined)).not.toContain("Coin now covers");
  });

  // Fast playtest run 6, pt-grandparent: nothing said that a quiet night had been quiet.
  it("says nobody attacked after a quiet night away, never after a fight or a loss", () => {
    const hour = 3_600_000;
    const now = 100 * hour;
    const back = { elapsedMs: 22 * hour, goldEarned: 92, manpowerRefilled: 0, flagsDrawn: 0, incomeCapped: false, at: now };
    const said = (cards: PersonalActivityCard[], elapsedMs = back.elapsedMs): string =>
      chronicleHeadlineHtml(input(timeline(cards, { from: now - 36 * hour, to: now }), { awaySince: now - 23 * hour, welcomeBack: { ...back, elapsedMs } }));
    expect(said([])).toContain("Away 22h: +92 coin.");
    expect(said([])).toContain("Nobody attacked you.");
    expect(said([townLost("t", now - hour)])).not.toContain("Nobody attacked");
    expect(said([{ kind: "COMBAT", id: "c", occurredAt: now - hour, attackerId: "konrad", defenderId: "me", attackerWon: false, manpowerLoss: 5, x: 6, y: 6, pillagedGold: 0, defenderGoldLoss: 0, targetWasSettled: true }])).not.toContain("Nobody attacked");
    expect(said([], 2 * hour)).not.toContain("Nobody attacked");
    expect(said([], 40 * hour)).not.toContain("Nobody attacked");
  });

  // Truce endings moved to the "While you were away" block (client-hud-v2-chronicle-away-diplomacy.ts).
  it("leaves truce news to the away block, and says gains alone", () => {
    const t = timeline([
      { kind: "DIPLOMACY", id: "d", occurredAt: 600, event: "TRUCE_BROKEN", counterpartyPlayerId: "konrad", counterpartyName: "Konrad", byPlayerId: "konrad" },
      { kind: "TERRITORY_FLIP_GROUP", id: "t", occurredAt: 610, direction: "GAINED", counterpartyPlayerId: undefined, tileCount: 5, x: 1, y: 1 }
    ]);
    expect(chronicleHeadlineLines(chronicleHeadlineTally(input(t)))).toEqual(["Gained 5 tiles."]);
  });

  it("sits at the top of the Yours view only when the Chronicle opened on a return", () => {
    const base = {
      me: "me", timeline: henrik(), loading: false, error: undefined, rivalFilter: "", selectedId: undefined,
      nameOf: names, colorOf: () => undefined, techName: () => undefined, nowMs: 1_000
    };
    const opened = chronicleHtml({ ...base, awaySince: 500 });
    expect(opened.indexOf("v2c-headline")).toBeGreaterThan(-1);
    expect(opened.indexOf("v2c-headline")).toBeLessThan(opened.indexOf("v2c-summary"));
    expect(chronicleHtml(base)).not.toContain("v2c-headline");
  });

  it("scrolls the headline and tallies with the list (pinned above it they left a phone two rows of events)", () => {
    const html = chronicleHtml({
      me: "me", timeline: henrik(), loading: false, error: undefined, rivalFilter: "", selectedId: undefined,
      nameOf: names, colorOf: () => undefined, techName: () => undefined, nowMs: 1_000, awaySince: 500
    });
    expect(html.indexOf("v2c-list")).toBeGreaterThan(-1);
    expect(html.indexOf("v2c-list")).toBeLessThan(html.indexOf("v2c-headline"));
    expect(html.indexOf("v2c-list")).toBeLessThan(html.indexOf("v2c-summary"));
  });

  // Fast playtest run 9: a taken camp was "1 tile" (pt-oldphone), and a march that stalled overnight was not mentioned (pt-predator).
  it("leads with a camp taken, names the one town gained, and says which march fell short and what the attacks cost", () => {
    const fight = { attackerId: "me", attackerWon: true, x: 6, y: 6, pillagedGold: 10, defenderGoldLoss: 0 };
    const t = timeline([
      { kind: "COMBAT", id: "camp", occurredAt: 600, defenderId: "barbarian-1", manpowerLoss: 240, targetWasSettled: true, ...fight },
      { kind: "COMBAT", id: "camp-land", occurredAt: 590, defenderId: "barbarian-1", manpowerLoss: 20, targetWasSettled: false, ...fight },
      { kind: "COMBAT_GROUP", id: "push", occurredAt: 620, role: "ATTACKER", counterpartyPlayerId: "konrad", attempts: 9, captures: 8, originsSeized: 0, manpowerLoss: 1_265, pillagedGold: 0, defenderGoldLoss: 0, x: 5, y: 5 },
      { ...townLost("town", 640), kind: "TOWN_CAPTURED", townName: "Aelmere Rise" } as PersonalActivityCard,
      { kind: "TERRITORY_FLIP_GROUP", id: "l", occurredAt: 630, direction: "LOST", counterpartyPlayerId: "konrad", tileCount: 2, x: 5, y: 5 }
    ]);
    const html = chronicleHeadlineHtml(input(t, { openMarches: [{ x: 354, y: 230, name: "Thalanrielglen", tilesShort: 3 }] }));
    expect([...html.matchAll(/v2c-headline-line">(.*?)<\/p>/g)].map((m) => m[1]!.replace(/<[^>]*>/g, ""))).toEqual([
      "Took an Insurgent camp · gained 10 tiles and Aelmere Rise.",
      "March on Thalanrielglen: 3 tiles short · 1,525 manpower spent on all attacks.",
      "Lost 2 tiles."
    ]);
    expect(html).toContain("data-v2-headline-cards=\"[&quot;camp&quot;]\"");
    // With regiments, how the fights went takes over the cost, which is then said once.
    const withRegiments = chronicleHeadlineHtml(input(t, { regiments: "3 ready", openMarches: [{ x: 354, y: 230, name: "Thalanrielglen", tilesShort: 3 }] })).replace(/<[^>]*>/g, "");
    expect(withRegiments).toContain("Your regiments won 10 of 11 attacks, at a cost of 1,525 strength.");
    expect(withRegiments).not.toContain("manpower spent");
    expect(html).toContain('data-v2-headline-at data-x="354" data-y="230"');
    // An army that is all gone is still told of.
    const gone = chronicleHeadlineHtml(input(t, { welcomeBack: { at: 10_000, regimentsLost: 2 } as never })).replace(/<[^>]*>/g, "");
    expect(gone).toContain("Your regiments: none left.");
    expect(gone).toContain("Your regiments won 10 of 11 attacks");
  });

  // Six-player playtest 2027-01-01 (pt-warlord): three regiments destroyed in a two-minute break, and the block spoke of a camp and a town.
  it("opens on an army that was destroyed, once", () => {
    const fallen = { kind: "MUSTER_LOST", id: "army", occurredAt: 700, x: 107, y: 144, amount: 300, regiments: 3, counterpartyPlayerId: "konrad" } as PersonalActivityCard;
    const html = chronicleHeadlineHtml(input(timeline([fallen, { kind: "TERRITORY_FLIP_GROUP", id: "g", occurredAt: 620, direction: "GAINED", tileCount: 4, x: 5, y: 5 } as PersonalActivityCard]), { welcomeBack: { at: 900, regimentsLost: 3 } as never }));
    const lines = [...html.matchAll(/v2c-headline-line">(.*?)<\/p>/g)].map((m) => m[1]!.replace(/<[^>]*>/g, ""));
    expect(lines[0]).toBe("Army destroyed at (107, 144): 3 regiments lost to Konrad. An army that loses its tile falls with it.");
    const beaten = chronicleHeadlineHtml(input(timeline([{ ...fallen, regiments: 1, fellBack: 2 } as PersonalActivityCard]), { welcomeBack: { at: 900, regimentsLost: 1 } as never })).replace(/<[^>]*>/g, "");
    expect(beaten).toContain("Army beaten at (107, 144): 1 regiment lost to Konrad, 2 regiments fell back home. An army that loses its tile falls back.");
    expect(lines.at(-1)).toBe("Your regiments: none left.");
    expect(html.match(/3 regiments/g)).toHaveLength(1);
    expect(html).toContain("v2c-headline-loss");
  });

  it("lists only marches ordered before this visit whose target is not taken", () => {
    const tile = (x: number, extra: Partial<Tile> = {}): Tile => ({ x, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", ...extra });
    const march = (targetX: number, setAt: number, ownerId = "me"): NonNullable<Tile["muster"]> => ({ ownerId, amount: 0, mode: "MARCH", targetX, targetY: 5, setAt, updatedAt: setAt });
    const map = (...tiles: Tile[]): Map<string, Tile> => new Map(tiles.map((at) => [`${at.x},${at.y}`, at]));
    const town = tile(20, { ownerId: "konrad", town: { name: "Aelmere Rise" } as NonNullable<Tile["town"]> });
    const camp = tile(14, { ownerId: "barbarian-1" });
    const found = openMarches(map(tile(10, { muster: march(20, 100) }), tile(11, { muster: march(14, 100) }), tile(12, { muster: march(40, 900) }), tile(9, { muster: march(12, 100) }), tile(30, { ownerId: "maren", muster: march(50, 100, "maren") }), town, camp), "me", 500, 200);
    expect(found).toEqual([{ x: 14, y: 5, name: "the Insurgent camp", tilesShort: 2 }, { x: 20, y: 5, name: "Aelmere Rise", tilesShort: 8 }]);
    // The simulation puts a march with no route left back on Hold: it is the one that did fall short.
    const stopped = (at: number): Tile => tile(10, { muster: { ownerId: "me", amount: 0, mode: "HOLD", marchStopped: { x: 20, y: 5, at }, setAt: 100, updatedAt: at } });
    expect(openMarches(map(stopped(300), town), "me", 500, 200)).toEqual([{ x: 20, y: 5, name: "Aelmere Rise", tilesShort: 10 }]);
    expect(openMarches(map(stopped(150), town), "me", 500, 200)).toEqual([]);
  });

  it("keeps the alarm colour when a march is under way and the rest is loss", () => {
    const t = timeline([townLost("a", 700)], {}, { tilesLost: 3, townsLost: 1 });
    const html = chronicleHeadlineHtml(input(t, { openMarches: [{ x: 1, y: 1, name: "Thalanrielglen", tilesShort: 3 }] }));
    expect(html).toContain("March on");
    expect(html).toContain("v2c-headline-loss");
  });
});
