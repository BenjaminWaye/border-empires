// @vitest-environment happy-dom
import { REGIMENTS_MESSAGE_TYPE, type RegimentState } from "@border-empires/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setMarchRival } from "../client-regiments/client-regiments-rival.js";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import type { Tile } from "../client-types.js";
import type { HudV2Deps } from "./client-hud-v2-context.js";
import { installMarchInteraction, type MarchInteractionDeps } from "../client-march-interaction/client-march-interaction.js";
import { resetTargetOddsForTest } from "../client-march-targets/client-target-odds.js";
import { rememberRegimentBattleOdds, resetRegimentBattleOdds } from "../client-regiments/client-regiments-battle-odds.js";
import { resetMarchTargetsForTest } from "../client-march-targets/client-march-targets.js";
import { PRESSED_MS, regimentsClick, renderRegimentsScreen, regimentsEntryHtml, regimentsLine, regimentsScreenParts } from "./client-hud-v2-regiments.js";

const NOW = 5_000_000;
const town = { x: 10, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { name: "Hobble", type: "MARKET", populationTier: "CITY" } } as unknown as Tile;
const afc = { x: 30, y: 30, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", afc: { ownerId: "me", status: "active" } } as unknown as Tile;
const flag = { x: 14, y: 10, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: 60, mode: "HOLD", regiments: [{ id: "f", homeX: 10, homeY: 10, size: 60 }] } } as unknown as Tile;
const state = (tiles: Tile[], manpower = 500) => ({ me: "me", manpower, tiles: new Map(tiles.map((t) => [`${t.x},${t.y}`, t])) });
const push = (regiments: RegimentState[], enabled = true) => applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled, serverNow: NOW, regiments }, NOW);
const elementOf = (html: string, selector: string): Element => {
  const host = document.createElement("div");
  host.innerHTML = html;
  const found = host.querySelector(selector);
  if (!found) throw new Error(`no ${selector} in ${html}`);
  return found;
};

afterEach(() => {
  resetClientRegiments();
  resetMarchTargetsForTest();
  resetTargetOddsForTest();
  resetRegimentBattleOdds();
});

// Six-player playtest 2026-12-29 (pt-oldphone, pt-grandparent): "One place that always shows my regiments: how many,
// where, resting or marching, with a button to send them."
describe("the Regiments screen", () => {
  // Six-player playtest 2026-12-30 (pt-predator): training one pushed the homes down, and the next tap trained at the wrong home.
  it("leads with the counts and the next step, and keeps countdowns out of the rows with buttons", () => {
    push([{ id: "d", homeX: 30, homeY: 30, size: 100, status: "TRAINING", readyAt: NOW + 45_000 }]);
    document.body.innerHTML = '<div id="v2s-body"></div><div id="v2s-head-right"></div>';
    const deps = { state: state([town, afc]) } as unknown as HudV2Deps;
    renderRegimentsScreen(deps, NOW);
    expect(Array.from(document.querySelectorAll("#v2s-body .v2r > div")).map((el) => el.id)).toEqual(["v2r-counts", "v2r-alert", "v2r-next", "v2r-flags", "v2r-homes", "v2r-also"]);
    const train = document.querySelector("[data-v2-regiments-train]");
    expect(document.getElementById("v2r-homes")?.textContent).toContain("1 training · 45s");
    renderRegimentsScreen(deps, NOW + 5_000);
    expect(document.getElementById("v2r-homes")?.textContent).toContain("1 training · 40s");
    expect(document.getElementById("v2r-counts")?.textContent).toContain("40s");
    expect(document.querySelector("[data-v2-regiments-train]")).toBe(train);
    // Round 21 (pt-warlord): "6 training · 47s" was read as all six ready in 47 seconds.
    push([45_000, 105_000].map((ms, i) => ({ id: `d${i}`, homeX: 30, homeY: 30, size: 100, status: "TRAINING" as const, readyAt: NOW + ms })));
    renderRegimentsScreen(deps, NOW);
    expect(document.getElementById("v2r-homes")?.textContent).toContain("2 training · next 45s");
    expect(document.getElementById("v2r-counts")?.textContent).toContain("next 45s");
  });

  const words = (html: string): string => {
    const host = document.createElement("div");
    host.innerHTML = html.replace(/<\/(strong|span|small|button|h3|li)>/g, " ");
    return (host.textContent ?? "").replace(/\s+/g, " ").trim();
  };

  it("counts every regiment and says where each is", () => {
    push([
      { id: "a", homeX: 30, homeY: 30, size: 100, status: "STATIONED" },
      { id: "b", homeX: 30, homeY: 30, size: 40, status: "STATIONED" },
      { id: "c", homeX: 30, homeY: 30, size: 100, status: "MARCHING", targetX: 14, targetY: 10, arrivesAt: NOW + 20_000 },
      { id: "d", homeX: 30, homeY: 30, size: 100, status: "TRAINING", readyAt: NOW + 45_000 }
    ]);
    const parts = regimentsScreenParts(state([town, afc, flag]), NOW);
    expect(parts.head).toContain("<strong>5</strong> of 8");
    expect(words(parts.counts)).toBe("1 Ready 2 Out 1 Training 1 Healing");
    expect(words(parts.flags)).toContain("1 coming ·");
    expect(words(parts.homes)).toContain("AFC1 ready · 1 healing · 1 out · 1 training · 4/6 ›");
    expect(words(parts.homes)).toContain("Hobble1 out 1/2 ›");
    // Two homes of one name are told apart; others carry no coordinates.
    expect(parts.homes).not.toContain("(30, 30)");
    expect(regimentsScreenParts(state([town, afc, { ...afc, x: 40 } as Tile]), NOW).homes).toContain("(30, 30)");
  });

  const enemy = { x: 30, y: 34, terrain: "LAND", ownerId: "foe", ownershipState: "SETTLED", town: { name: "Ironelford", type: "MARKET", populationTier: "TOWN" } } as Tile;
  const way = [31, 32, 33].map((y) => ({ x: 30, y, terrain: "LAND" }) as Tile);
  const names = { playerNames: new Map([["foe", "Lanternholt"], ["near", "Mateo"]]) };
  const told = (nearestRival: Record<string, unknown> | undefined, regiments = [{ id: "a", homeX: 30, homeY: 30, size: 100, status: "STATIONED" }]): void =>
    void applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: NOW, regiments: regiments.map((r) => ({ ...r, unitId: "LEVY" })), ...(nearestRival ? { nearestRival } : {}) }, NOW);
  const nextWith = (tiles: Tile[], extra: Record<string, unknown> = {}, at = NOW) => {
    resetMarchTargetsForTest();
    return regimentsScreenParts({ ...state(tiles), ...names, ...extra }, at);
  };

  // Round 21 (pt-techtree, pt-explorer): on this page when their army won, they learned of it minutes later.
  it("shows the newest battle under the counts, leading to its tile", () => {
    told(undefined);
    expect(nextWith([town, afc]).counts).not.toContain("v2r-last-battle");
    const report = { id: "b", at: NOW, x: 12, y: 9, side: "ATTACKER", won: true, rounds: 3, attackerStart: 200, attackerLoss: 34, defenderStart: 150, defenderLoss: 150, militia: 50, regiments: 1, regimentsLost: 0 };
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: NOW, regiments: [], battles: [report] }, NOW);
    const { counts } = nextWith([town, afc]);
    expect(words(counts)).toContain("Victory · lost 34 of 200 (12, 9) ›");
    expect(counts).toContain('data-v2-regiments-show="12,9"');
  });

  describe("the next step", () => {
    it("marches the ready ones from their home at the nearest target", () => {
      told(undefined);
      const { next } = nextWith([town, afc, ...way, enemy]);
      expect(words(next)).toContain("Ironelford · Lanternholt 4 tiles");
      expect((elementOf(next, "[data-v2-regiments-march]") as HTMLElement).dataset).toMatchObject({ v2RegimentsMarch: "30,30", targetKey: "30,34" });
      // With every flag in use a march can't start there.
      const full = nextWith([town, afc, ...way, enemy], { musterFlagLimit: 0 }).next;
      expect(full).not.toContain("data-v2-regiments-march");
      expect(full).toContain('data-v2-regiments-show="30,34"');
    });

    // Owner 2027-01-01: a fort at 256 tiles over a rival at 16, each called the nearest.
    it("names one enemy: the rival next door, not a known fort far beyond it", () => {
      const fort = { x: 200, y: 30, terrain: "LAND", ownerId: "foe", ownershipState: "SETTLED", fort: { ownerId: "foe", status: "active" } } as unknown as Tile;
      told({ playerId: "near", direction: "northwest", tiles: 16, from: { x: 28, y: 28 } });
      const parts = nextWith([town, afc, fort]);
      expect(words(parts.next)).toBe("Next Mateo 16 tiles Northwest of your border · not in sight yet Go to border ›");
      expect(parts.next).toContain('data-v2-regiments-show="28,28"');
      expect(parts.also).toBe("");
      told(undefined);
      expect(words(nextWith([afc, fort]).next)).toMatch(/^Next Fort · Lanternholt \d+ tiles Too far to march Show ›$/);
    });

    // Round 20: with no enemy seen, a town nobody holds gives the army something to take; the rival stays on the page.
    it("takes a town nobody holds, with no odds to quote", () => {
      told({ playerId: "near", direction: "northwest", tiles: 43, from: { x: 28, y: 28 }, toward: { x: 18, y: 18 } });
      const parts = nextWith([town, afc, ...way, { ...enemy, ownerId: undefined, ownershipState: undefined } as unknown as Tile]);
      expect(words(parts.next)).toMatch(/^Next Ironelford · unclaimed 4 tiles ~\S+( min)? March$/);
      expect(words(parts.also)).toContain("Mateo");
      // Round 22 (pt-predator): the row of the rival they had come for led only to the map.
      expect(parts.also).toContain('data-target-key="18,18"');
    });

    // The same player: four tiles from the rival, and the page sent the army at an unclaimed town sixteen tiles away.
    it("goes on to the rival an army out on a flag has come near, before a farther town nobody holds", () => {
      told({ playerId: "near", direction: "northwest", tiles: 3, from: { x: 30, y: 30 }, toward: { x: 28, y: 28 } });
      const army = { ...afc, afc: undefined, muster: { ownerId: "me", amount: 200, mode: "HOLD", regiments: ["f", "g"].map((id) => ({ id, homeX: 10, homeY: 10, size: 100 })) } } as unknown as Tile;
      const parts = nextWith([town, army, ...way, { ...enemy, ownerId: undefined, ownershipState: undefined } as unknown as Tile]);
      expect(words(parts.next)).toMatch(/^Next Mateo 3 tiles /);
      expect(parts.next).toContain('data-target-key="28,28"');
      expect(words(parts.also)).toContain("Ironelford · unclaimed");
    });

    // Six-player playtest round 18 (pt-predator): "Go to border" led to a tile, and there was nothing to do there.
    it("sends the army a stage of the way to a rival nobody has seen", () => {
      told({ playerId: "near", direction: "northwest", tiles: 43, from: { x: 28, y: 28 }, toward: { x: 18, y: 18 } });
      const { next } = nextWith([town, afc]);
      expect(words(next)).toBe("Next Mateo 43 tiles Northwest of your border · stops at their border · ~75s March the first 12 tiles");
      expect((elementOf(next, "[data-v2-regiments-march]") as HTMLElement).dataset).toMatchObject({ v2RegimentsMarch: "30,30", targetKey: "18,18" });
      // Round 19 (pt-techtree): what the way takes stands on the offer, not only on the card behind it.
      const land: Tile[] = [];
      for (let x = 18; x <= 30; x++) for (let y = 18; y <= 30; y++) if (x !== 30 || y !== 30) land.push({ x, y, terrain: "LAND" } as Tile);
      const prices = { expandPriceAnchors: [], expandDistanceCostMult: 1, manpowerRegenPerMinute: 1, nextManpowerBatchAmount: 240, nextManpowerBatchAmountAt: NOW + 4 * 3_600_000 };
      expect(words(nextWith([...land, town, afc], { ...prices, manpower: 0 }, NOW + 10_000).next)).toMatch(/stops at their border · ~\S+ (min|h)[^,]*, waiting for manpower March the first 12 tiles$/);
      expect(words(nextWith([...land, town, afc], { ...prices, manpower: 500 }, NOW + 20_000).next)).not.toContain("waiting for manpower");
      // Too far from the regiments' home: from the border tile it was measured from.
      told({ playerId: "near", direction: "east", tiles: 43, from: { x: 55, y: 30 }, toward: { x: 65, y: 30 } });
      expect((elementOf(nextWith([town, afc]).next, "[data-v2-regiments-march]") as HTMLElement).dataset).toMatchObject({ v2RegimentsMarch: "55,30", targetKey: "65,30" });
      // No flag free: the border, as before.
      expect(words(nextWith([town, afc], { musterFlagLimit: 0 }).next)).toContain("Go to border");
    });

    // Round 21 (pt-predator): the army stood on the rival's border, and the ones at home were offered the same march.
    it("offers no march to land the army has already reached", () => {
      told({ playerId: "near", direction: "northwest", tiles: 43, from: { x: 28, y: 28 }, toward: { x: 18, y: 18 } });
      const army = { x: 18, y: 18, terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER", muster: { ownerId: "me", mode: "MARCH", targetX: 17, targetY: 17, amount: 100, inFlight: true, updatedAt: NOW, regiments: [{ id: "out", homeX: 30, homeY: 30, size: 100 }] } } as unknown as Tile;
      expect(words(nextWith([town, afc, army]).next)).not.toContain("that way");
      expect(nextWith([town, afc, army]).next).not.toContain('data-target-key="18,18"');
    });

    // Six-player playtest round 18 (pt-grandparent): trained one regiment, and nothing said what for.
    it("names the rival in the tracker's row while the whole army is home", () => {
      const near = { playerId: "near", direction: "northwest", tiles: 16, from: { x: 28, y: 28 } };
      const row = (): string => words(regimentsEntryHtml({ ...state([town, afc]), ...names }, "x"));
      told(near);
      expect(row()).toContain("1 ready · Mateo, 16 tiles northwest");
      told(near, [{ id: "a", homeX: 30, homeY: 30, size: 100, status: "TRAINING" }]);
      expect(row()).not.toContain("Mateo");
    });

    it("says when the rival is too far, across water, or nobody is known", () => {
      told({ playerId: "foe", direction: "northwest", tiles: 53, from: { x: 28, y: 28 } });
      expect(words(nextWith([town, afc]).next)).toContain("53 tiles Northwest of your border · too far to march");
      told({ playerId: "foe", direction: "west", tiles: 60, overWater: true });
      expect(words(nextWith([afc]).next)).toBe("Next Lanternholt West · across water, take a dock to cross");
      told(undefined);
      const none = nextWith([afc]).next;
      expect(words(none)).toBe("Next No enemy seen Scout drones find them Go to AFC ›");
      expect(none).toContain('data-v2-regiments-show="30,30"');
    });

    // Six-player playtest round 18 (pt-grandparent, army 4): at peace, "Land · 16 tiles · No land route", and no job for two regiments.
    it("at peace is to guard the towns, and says when they all are", () => {
      const isle = { x: 30, y: 40, terrain: "LAND", ownerId: "foe", ownershipState: "SETTLED" } as Tile;
      const sea = Array.from({ length: 5 }, (_, i) => Array.from({ length: 5 }, (_, j) => ({ x: 28 + i, y: 38 + j, terrain: "SEA" }) as Tile)).flat().filter((tile) => tile.x !== 30 || tile.y !== 40);
      told({ playerId: "foe", direction: "west", tiles: 60, overWater: true });
      const open = nextWith([town, afc, isle, ...sea]);
      expect(words(open.next)).toBe("Next Hobble No guard yet · a regiment here defends the land around it Train · 100 MP");
      expect((elementOf(open.next, "[data-v2-regiments-train]") as HTMLElement).dataset.v2RegimentsTrain).toBe("10,10");
      expect(words(open.also)).toBe("Also near Lanternholt west · across water, take a dock to cross");
      told(undefined, [{ id: "a", homeX: 10, homeY: 10, size: 100, status: "STATIONED" }]);
      expect(words(nextWith([town, afc, isle, ...sea]).next)).toBe("Next Hobble is guarded No enemy in reach");
    });

    // Round 21 (pt-techtree): "March on them · 4 tiles northeast" on a House's page led to a march at another place.
    it("is the rival whose page led here, ahead of a nearer target", () => {
      const rival = { playerId: "foe", direction: "southwest" as const, tiles: 36, from: { x: 28, y: 28 }, toward: { x: 24, y: 34 } };
      const other = { ...enemy, ownerId: "other" };
      told(rival);
      expect(words(nextWith([town, afc, ...way, other]).next)).not.toContain("Lanternholt");
      setMarchRival("foe");
      const led = nextWith([town, afc, ...way, other]);
      setMarchRival(undefined);
      expect(words(led.next)).toContain("Next Lanternholt 36 tiles");
      expect(led.also).toContain(`data-target-key="${enemy.x},${enemy.y}"`);
    });

    // The same player's world on the fixed page: "March 20 tiles that way" at a House 79 tiles off, with every town open.
    it("guards an open town before the long way to a far rival, and goes that way once all are guarded", () => {
      const far = (tiles: number) => ({ playerId: "foe", direction: "southwest" as const, tiles, from: { x: 28, y: 28 }, toward: { x: 24, y: 34 } });
      told(far(79));
      const open = nextWith([town, afc]);
      // Round 22 (pt-oldphone): "129 tiles, too far to march" as the next step.
      told({ playerId: "foe", direction: "southwest", tiles: 129, from: { x: 28, y: 28 } }, [{ id: "a", homeX: 10, homeY: 10, size: 100, status: "STATIONED" }]);
      expect(words(nextWith([town, afc]).next)).toBe("Next Hobble is guarded No enemy in reach");
      expect(words(open.next)).toContain("Next Hobble No guard yet");
      expect(words(open.also)).toContain("Lanternholt southwest 79 tiles");
      told(far(36));
      expect(words(nextWith([town, afc]).next)).toContain("Next Lanternholt 36 tiles");
      told(far(79), [{ id: "a", homeX: 10, homeY: 10, size: 100, status: "STATIONED" }]);
      expect(words(nextWith([town, afc]).next)).toMatch(/^Next Lanternholt 79 tiles .* explores the way, stops at their border .* March the first 24 tiles$/);
    });

    // Six-player playtest round 19 (pt-warlord): docks on three islands, and the rival across the water was a dead row.
    it("sends the army by dock, or shows the far shore when that is out of a march's range", () => {
      const byDock = (toward: { x: number; y: number }) => ({ playerId: "foe", direction: "north" as const, tiles: 16, from: { x: 28, y: 28 }, toward, crossing: { x: toward.x, y: toward.y + 4 } });
      told(byDock({ x: 30, y: 14 }));
      expect(words(nextWith([afc]).next)).toBe("Next Lanternholt 16 tiles North · by dock · stops at their border · ~2 min March 16 tiles that way");
      told(byDock({ x: 30, y: 90 }));
      const far = nextWith([afc]).next;
      expect(words(far)).toBe("Next Lanternholt 16 tiles North · by dock · take the far shore first Show the far shore ›");
      expect(far).toContain('data-v2-regiments-show="30,94"');
    });

    // Six-player playtest 2027-01-07 (pt-oldphone): one House in range, another the nearest.
    it("lists another near House at the foot, and the same one once", () => {
      told({ playerId: "near", direction: "northwest", tiles: 12, from: { x: 28, y: 28 } });
      expect(words(nextWith([town, afc, ...way, enemy]).also)).toBe("Also near Mateo northwest 12 tiles");
      told({ playerId: "foe", direction: "northwest", tiles: 12, from: { x: 28, y: 28 } });
      expect(nextWith([town, afc, ...way, enemy]).also).toBe("");
    });

    it("is to train the first regiment, where there is room and manpower, with the rival it is for", () => {
      told({ playerId: "foe", direction: "northwest", tiles: 16 }, []);
      const { next, counts } = nextWith([afc]);
      expect(counts).toBe("");
      expect(words(next)).toBe("Next Train your first regiment 1 min · 1 coin a day · Lanternholt, 16 tiles northwest Train · 100 MP");
      const short = elementOf(regimentsScreenParts(state([afc], 40), NOW).next, "[data-v2-regiments-train]") as HTMLButtonElement;
      expect([short.disabled, short.textContent]).toEqual([true, "Needs 100 MP"]);
      expect(words(regimentsScreenParts(state([]), NOW).next)).toContain("Needs a Town");
    });

    // Round 22 (pt-oldphone): "No enemy in reach" with that House one tile from the flag and its truce about to end.
    it("names a House under truce at the border", () => {
      told(undefined, [{ id: "a", homeX: 10, homeY: 10, size: 100, status: "STATIONED" }]);
      const theirs = { x: 11, y: 11, terrain: "LAND", ownerId: "calm", ownershipState: "SETTLED" } as Tile;
      const at = { ...state([town, afc, theirs]), activeTruces: [{ otherPlayerId: "calm", otherPlayerName: "House Cinderfell", startedAt: 0, endsAt: NOW + 41 * 60_000, createdByPlayerId: "me" }] } as Parameters<typeof regimentsScreenParts>[0];
      expect(words(regimentsScreenParts(at, NOW).next)).toMatch(/^Next House Cinderfell At your border · truce, .*41.* Show ›$/);
    });

    it("gives way to the armies while they are out on their orders", () => {
      told(undefined);
      const marching = { ...flag, muster: { ...flag.muster, mode: "MARCH", targetX: 20, targetY: 10 } } as unknown as Tile;
      told(undefined, []);
      expect(nextWith([town, afc, marching, ...way, enemy]).next).toBe("");
      // Round 19 (pt-warlord): more stood ready at home, and the next target was the last row of the page.
      told(undefined);
      const parts = nextWith([town, afc, marching, ...way, enemy]);
      expect(words(parts.next)).toContain("Ironelford");
      expect(words(parts.flags)).toContain("Call 1");
      // Not the one the first army marches on.
      const there = { ...marching, muster: { ...marching.muster, targetX: enemy.x, targetY: enemy.y } } as unknown as Tile;
      const second = nextWith([town, afc, there, ...way, enemy]);
      expect(words(second.next) + words(second.also)).not.toContain("Ironelford");
    });
  });

  it("says what is wrong: no coin, a worn army, one out of supply, one that fights", () => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: NOW, regiments: [], unpaid: true }, NOW);
    expect(regimentsScreenParts(state([town]), NOW).alert).toContain("Out of coin · can't attack");
    push([]);
    expect(regimentsScreenParts(state([town]), NOW).alert).toBe("");
    const army = (size: number, more: Record<string, unknown> = {}) => ({ ...flag, muster: { ...flag.muster, regiments: [{ id: "f", homeX: 10, homeY: 10, size }], ...more } }) as unknown as Tile;
    const says = (tile: Tile, reach?: Set<string>, others: Tile[] = []) => words(regimentsScreenParts({ ...state([town, tile, ...others]), ...(reach ? { serverReach: reach } : {}) } as Parameters<typeof regimentsScreenParts>[0], NOW).flags);
    const home = new Set(["14,10"]);
    expect(says(army(30), home)).toContain("Worn 30% ›");
    expect(says(army(80), new Set())).toContain("Out of supply ›");
    expect(says(army(100), new Set())).toContain("Idle ›");
    const foe = { x: 15, y: 10, terrain: "LAND", ownerId: "foe" } as Tile;
    expect(says(army(30, { inFlight: true, fightX: 15, fightY: 10 }), home, [foe])).toContain("Fighting ›");
    // Walking over empty land is no fight.
    expect(says(army(100, { inFlight: true, fightX: 15, fightY: 10 }), home, [{ ...foe, ownerId: undefined } as unknown as Tile])).not.toContain("Fighting");
  });

  // Six-player playtest 2027-01-01: pt-predator wanted the targets with their odds, pt-warlord a button for the next one.
  it("gives each target its odds, and sends an idle flag at one with March", () => {
    push([]);
    const ownFlag = { x: 30, y: 30, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: 400, mode: "HOLD", regiments: ["f", "g", "h", "i"].map((id) => ({ id, homeX: 10, homeY: 10, size: 100 })) } } as unknown as Tile;
    const world = { ...state([town, ownFlag, ...way, enemy]), playerNames: new Map([["foe", "Lanternholt"]]) };
    const sendGameMessage = vi.fn(() => true);
    document.body.innerHTML = '<div id="v2s-body"></div><div id="v2s-head-right"></div>';
    renderRegimentsScreen({ state: world, sendGameMessage } as unknown as HudV2Deps, NOW);
    renderRegimentsScreen({ state: world, sendGameMessage } as unknown as HudV2Deps, NOW + 1_000);
    expect(sendGameMessage).toHaveBeenCalledTimes(1);
    expect(sendGameMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "ATTACK_PREVIEW", toX: 30, toY: 34, march: true }));
    expect(regimentsScreenParts(world, NOW).next).not.toContain("Win");
    rememberRegimentBattleOdds("30,34", { units: 2, odds: [{ ratio: 2, regiments: 4, winChance: 0.74 }] });
    const html = regimentsScreenParts(world, NOW).next;
    expect(html).toContain("Win 74% with 4");
    // Same playtest, pt-predator: "76%" beside a flag of two, for an army of four; the march card then opened at 13%.
    rememberRegimentBattleOdds("30,34", { units: 2, odds: [{ ratio: 1, regiments: 2, winChance: 0.13 }, { ratio: 2, regiments: 4, winChance: 0.74 }], between: [{ regiments: 3, winChance: 0.47 }] });
    const three = { ...ownFlag, muster: { ...ownFlag.muster, amount: 300, regiments: ownFlag.muster?.regiments?.slice(0, 3) } } as Tile;
    expect(regimentsScreenParts({ ...world, ...state([town, three, ...way, enemy], 0) }, NOW).next).toContain("Win 47% with 3");
    const marchState = { ...world, musterMarchTargeting: { active: false, originX: 0, originY: 0 } };
    const pickTarget = vi.fn();
    installMarchInteraction({ state: marchState, sendGameMessage, renderHud: vi.fn(), pickTarget } as unknown as MarchInteractionDeps);
    const close = vi.fn();
    expect(regimentsClick({ state: world } as unknown as HudV2Deps, elementOf(html, "[data-v2-regiments-march]"), close)).toBe(true);
    expect(close).toHaveBeenCalled();
    expect(marchState.musterMarchTargeting).toEqual({ active: true, originX: 30, originY: 30 });
    expect(pickTarget).toHaveBeenCalledWith(30, 34);
  });

  it("calls every ready one to a flag, a fort's guard excepted, and trains where there is room", () => {
    push([
      { id: "a", homeX: 30, homeY: 30, size: 90, status: "STATIONED" },
      { id: "b", homeX: 30, homeY: 30, size: 100, status: "STATIONED" },
      { id: "guard", homeX: 50, homeY: 50, size: 100, status: "STATIONED" }
    ]);
    const fortTile = { x: 50, y: 50, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", fort: { ownerId: "me", status: "active", variant: "FORT" } } as unknown as Tile;
    const html = Object.values(regimentsScreenParts(state([town, afc, fortTile, flag]), NOW)).join("");
    const sendGameMessage = vi.fn(() => true);
    const deps = { sendGameMessage } as unknown as HudV2Deps;
    const close = vi.fn();
    expect(regimentsClick(deps, elementOf(html, "[data-v2-regiments-send]"), close)).toBe(true);
    expect(sendGameMessage.mock.calls.map((call) => (call as unknown[])[0])).toEqual(["b", "a"].map((regimentId) => ({ type: "SEND_REGIMENT", regimentId, x: 14, y: 10 })));
    regimentsClick(deps, elementOf(html, '[data-v2-regiments-train="10,10"]'), close);
    expect((sendGameMessage.mock.lastCall as unknown[])[0]).toEqual({ type: "TRAIN_REGIMENT", x: 10, y: 10 });
    expect(close).not.toHaveBeenCalled();
  });

  // Six-player playtest 2027-01-06 (pt-warlord): back to "Train · 100 MP" after 4 s on a slow answer, so it was tapped again.
  it("keeps a tapped Train pressed through a slow answer, and gives it back in the end", () => {
    vi.useFakeTimers();
    try {
      push([]);
      const sendGameMessage = vi.fn(() => true);
      const deps = { sendGameMessage } as unknown as HudV2Deps;
      const train = elementOf(regimentsScreenParts(state([town]), NOW).homes, "[data-v2-regiments-train]") as HTMLButtonElement;
      regimentsClick(deps, train, vi.fn());
      vi.advanceTimersByTime(8_000);
      expect(train.textContent).toBe("Training…");
      regimentsClick(deps, train, vi.fn());
      expect(sendGameMessage).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(PRESSED_MS);
      expect(train.disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  // Six-player playtest 2026-12-29: training swapped two rows under the next tap, and two regiments idled unnoticed.
  it("keeps the homes in place as they fill, and names a flag with nothing to do", () => {
    const places = (): string[] => [...regimentsScreenParts(state([town, afc, flag]), NOW).homes.matchAll(/data-v2-regiments-show="([^"]+)"/g)].map((m) => m[1]!);
    push([]);
    const before = places();
    push([{ id: "a", homeX: 10, homeY: 10, size: 100, status: "STATIONED" }]);
    expect(places()).toEqual(before);
    expect(regimentsLine(state([town, afc, flag]))).toBe("1 ready · 1 on a flag · idle at (14, 10)");
  });

  it("opens from a row that is absent while regiments are off", () => {
    expect(regimentsEntryHtml(state([afc]), "x")).toBe("");
    push([]);
    expect(regimentsEntryHtml(state([afc]), "x")).toContain("guard towns and take camps");
    push([{ id: "a", homeX: 30, homeY: 30, size: 100, status: "STATIONED" }]);
    const row = regimentsEntryHtml(state([afc]), "x");
    expect(row).toContain('data-hud-v2-open="regiments"');
    expect(row).toContain("1 of 6");
  });
});
