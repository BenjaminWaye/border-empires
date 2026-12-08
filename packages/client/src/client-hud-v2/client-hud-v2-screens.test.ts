import type { PersonalActivityCard } from "@border-empires/game-domain";
import { describe, expect, it, vi } from "vitest";
import type { SeasonVictoryObjectiveView, TechInfo, Tile, TileActionDef, TileMenuView } from "../client-types.js";
import { parseWinPct } from "./client-hud-v2-battle.js";
import { closeUpOn, endCloseUp, TOWN_ZOOM } from "./client-hud-v2-camera.js";
import { AWAY_LOSSES_HEADING, AWAY_RESULTS_HEADING, cardCounterparties, chronicleGroups, dayHeading } from "./client-hud-v2-chronicle.js";
import { diplomacyEmpires, empireStance } from "./client-hud-v2-diplomacy.js";
import { manifestLayout, manifestNodeState, nextManifestCost } from "./client-hud-v2-manifest.js";
import { closestPath, leaderShare, selfShare } from "./client-hud-v2-ranks.js";
import { townBuildCategories, townScreenRegions } from "./client-hud-v2-town.js";

const tech = (id: string, tier: number, branch: string, prereqIds: string[] = [], gold = 40): TechInfo => ({
  id,
  name: id,
  tier,
  branch,
  prereqIds,
  description: "",
  mods: {},
  requirements: { gold, resources: {} }
});

describe("manifest tree", () => {
  const techs = [tech("a", 1, "economy"), tech("b", 2, "economy", ["a"]), tech("c", 2, "war"), tech("d", 3, "war", ["c", "x"])];

  it("marks commissioned, available and locked from prerequisites", () => {
    const owned = new Set(["a"]);
    expect(techs.map((t) => manifestNodeState(t, owned))).toEqual(["owned", "available", "available", "locked"]);
  });

  it("puts each lane in its own band and folds closed lanes to one row", () => {
    const open = manifestLayout(techs, new Set(), new Set());
    expect(open.lanes.map((l) => l.branch)).toEqual(["economy", "war"]);
    expect(open.nodes.get("b")?.y).toBe(open.nodes.get("a")?.y);
    expect(open.nodes.get("c")!.y).toBeGreaterThan(open.nodes.get("a")!.y);
    const closed = manifestLayout(techs, new Set(), new Set(["economy"]));
    expect(closed.nodes.has("a")).toBe(false);
    expect(closed.lanes[0]).toMatchObject({ closed: true, total: 2 });
  });

  it("lights connectors on the taken path", () => {
    const layout = manifestLayout(techs, new Set(["a", "b"]), new Set());
    expect(layout.segments.every((s) => s.tone === "owned" || s.tone === "locked")).toBe(true);
    expect(layout.segments.some((s) => s.tone === "owned")).toBe(true);
  });

  it("prices the next Manifest from any not yet owned", () => {
    expect(nextManifestCost(techs, new Set(["a"]))).toBe(40);
    expect(nextManifestCost([techs[0]!], new Set(["a"]))).toBeUndefined();
  });
});

const objective = (over: Partial<SeasonVictoryObjectiveView>): SeasonVictoryObjectiveView => ({
  id: "TOWN_CONTROL",
  name: "Town Control",
  description: "",
  leaderName: "Ash",
  leaderPlayerId: "ash",
  progressLabel: "",
  thresholdLabel: "",
  holdDurationSeconds: 86_400,
  statusLabel: "",
  conditionMet: false,
  ...over
});

describe("ranks race", () => {
  it("places the leader at their progress, or on the line once they hold", () => {
    expect(leaderShare(objective({ progress: 0.4 }))).toBe(0.4);
    expect(leaderShare(objective({ progress: 0.4, conditionMet: true }))).toBe(1);
    expect(leaderShare(objective({}))).toBeUndefined();
  });

  it("uses your own progress, or the leader's when you lead", () => {
    expect(selfShare(objective({ selfProgress: 0.2 }), "me")).toBe(0.2);
    expect(selfShare(objective({ leaderPlayerId: "me", progress: 0.7 }), "me")).toBe(0.7);
  });

  it("finds your closest path", () => {
    const paths = [objective({ id: "TOWN_CONTROL", selfProgress: 0.2 }), objective({ id: "MARITIME_SUPREMACY", name: "Maritime", selfProgress: 0.46 })];
    expect(closestPath(paths, "me")?.id).toBe("MARITIME_SUPREMACY");
  });
});

describe("chronicle", () => {
  const now = new Date(2026, 9, 26, 12).getTime();
  const cards: PersonalActivityCard[] = [
    { kind: "COMBAT_GROUP", id: "a", occurredAt: now - 3_600_000, role: "ATTACKER", counterpartyPlayerId: "maren", attempts: 3, captures: 2, originsSeized: 0, manpowerLoss: 10, pillagedGold: 0, defenderGoldLoss: 0, x: 1, y: 1 },
    { kind: "SIEGE", id: "b", occurredAt: now - 30 * 3_600_000, startedAt: now - 31 * 3_600_000, x: 2, y: 2, outcome: "HOLDING", assaultsRepelled: 2, originsSeized: 0, attackerIds: ["kara"], manpowerSpentAgainst: 20 },
    { kind: "BUILDING_COMPLETED", id: "c", occurredAt: now - 60_000, x: 3, y: 3, structureType: "FORT" }
  ];

  it("knows which rivals a card involves", () => {
    expect(cards.map((c) => cardCounterparties(c, "me"))).toEqual([["maren"], ["kara"], []]);
  });

  it("groups newest first by day and filters by rival", () => {
    const groups = chronicleGroups(cards, "me", "", now);
    expect(groups.map((g) => g.heading)).toEqual(["TODAY", "YESTERDAY"]);
    expect(groups[0]?.cards.map((c) => c.id)).toEqual(["c", "a"]);
    expect(chronicleGroups(cards, "me", "kara", now).flatMap((g) => g.cards.map((c) => c.id))).toEqual(["b"]);
    expect(dayHeading(now - 3 * 86_400_000, now)).toMatch(/^[A-Z]{3} \d+$/);
  });

  it("puts the player's own results since they last looked first, then losses, without repeating either below", () => {
    const raid: PersonalActivityCard = { kind: "TERRITORY_FLIP_GROUP", id: "r", occurredAt: now - 2 * 3_600_000, direction: "LOST", counterpartyPlayerId: "kara", tileCount: 11, x: 4, y: 4 };
    const groups = chronicleGroups([...cards, raid], "me", "", now, now - 5 * 3_600_000);
    expect(groups.map((g) => g.heading)).toEqual([AWAY_RESULTS_HEADING, AWAY_LOSSES_HEADING, "YESTERDAY"]);
    // A finished build and a won attack are the player's own orders paying off.
    expect(groups[0]?.cards.map((c) => c.id)).toEqual(["c", "a"]);
    expect(groups[1]?.cards.map((c) => c.id)).toEqual(["r"]);
    expect(groups[2]?.cards.map((c) => c.id)).toEqual(["b"]);
    // What the player had already read stays in its day.
    expect(chronicleGroups([...cards, raid], "me", "", now, now - 30_000).map((g) => g.heading)).toEqual(["TODAY", "YESTERDAY"]);
  });

  it("starts a fresh day group after the lifted ones, even when a lifted heading could match", () => {
    const held: PersonalActivityCard = { kind: "SIEGE", id: "h", occurredAt: now - 2 * 3_600_000, startedAt: now - 3 * 3_600_000, x: 2, y: 2, outcome: "HOLDING", assaultsRepelled: 2, originsSeized: 0, attackerIds: ["kara"], manpowerSpentAgainst: 20 };
    const groups = chronicleGroups([...cards, held], "me", "", now, now - 5 * 3_600_000);
    expect(groups.map((g) => g.heading)).toEqual([AWAY_RESULTS_HEADING, "TODAY", "YESTERDAY"]);
    expect(groups[1]?.cards.map((c) => c.id)).toEqual(["h"]);
  });

  // Regression (first-15 round 2, Priya): tiles Insurgents took while she was watching were filed under
  // "Lost while you were away"; only losses from before this play session began are "away".
  it("keeps losses from this play session out of the away group", () => {
    const raid: PersonalActivityCard = { kind: "TERRITORY_FLIP_GROUP", id: "r", occurredAt: now - 60_000, direction: "LOST", counterpartyPlayerId: "barbarian-1", tileCount: 4, x: 4, y: 4 };
    const before: PersonalActivityCard = { ...raid, id: "old", occurredAt: now - 2 * 3_600_000 };
    const groups = chronicleGroups([...cards, raid, before], "me", "", now, now - 5 * 3_600_000, now - 10 * 60_000);
    expect(groups.find((g) => g.heading === AWAY_LOSSES_HEADING)?.cards.map((c) => c.id)).toEqual(["old"]);
    expect(groups.find((g) => g.heading === "TODAY")?.cards.map((c) => c.id)).toEqual(["r"]);
  });

  // Review of #2771: your own failed attacks are "loss"-toned but nothing was taken from you.
  it("leaves your own failed attacks out of the losses since you last looked", () => {
    const failed: PersonalActivityCard = { kind: "COMBAT", id: "f", occurredAt: now - 2 * 3_600_000, attackerId: "me", defenderId: "hugo", attackerWon: false, manpowerLoss: 5, x: 5, y: 5, pillagedGold: 0, defenderGoldLoss: 0, targetWasSettled: false };
    const groups = chronicleGroups([...cards, failed], "me", "", now, now - 5 * 3_600_000);
    expect(groups.map((g) => g.heading)).toEqual([AWAY_RESULTS_HEADING, "TODAY", "YESTERDAY"]);
    expect(groups[1]?.cards.map((c) => c.id)).toEqual(["f"]);
  });
});

describe("diplomacy list", () => {
  it("orders truces, then allies, then everyone else by tiles", () => {
    const input = {
      me: "me",
      metPlayerIds: new Set(["a", "b", "c", "d"]),
      allies: ["b"],
      activeTruces: [{ otherPlayerId: "c", otherPlayerName: "c", startedAt: 0, endsAt: 9 * 3_600_000, createdByPlayerId: "me" }],
      incomingAlliance: [],
      incomingTruce: [],
      leaderboard: [{ id: "a", name: "a", tiles: 10, incomePerMinute: 0, techs: 0, manpowerCap: 0, score: 0, rank: 2 }, { id: "d", name: "d", tiles: 50, incomePerMinute: 0, techs: 0, manpowerCap: 0, score: 0, rank: 1 }],
      nameOf: (id: string) => id.toUpperCase(),
      colorOf: () => undefined,
      nowMs: 0
    };
    expect(diplomacyEmpires(input).map((e) => e.id)).toEqual(["c", "b", "d", "a"]);
    expect(empireStance("c", input)).toEqual({ kind: "truce", label: "Truce 9h" });
    // Regression: the last hour read "Truce <1h" with no minutes. The last two hours now also flag the truce as ending.
    expect(empireStance("c", { ...input, nowMs: 9 * 3_600_000 - 42 * 60_000 })).toEqual({ kind: "truce", label: "Truce ends 42m", ending: true });
  });
});

const view = (over: Partial<TileMenuView>): TileMenuView => ({ title: "Halveth (5, 5)", subtitle: "", tabs: ["actions"], overviewLines: [], actions: [], buildings: [], crystal: [], ...over });
const act = (id: TileActionDef["id"], over: Partial<TileActionDef> = {}): TileActionDef => ({ id, label: id, ...over });

describe("town screen", () => {
  const town: Tile = {
    x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED",
    town: { name: "Halveth", type: "MARKET", baseGoldPerMinute: 1, supportCurrent: 6, supportMax: 8, goldPerMinute: 1, cap: 0, isFed: true, population: 50, maxPopulation: 100, populationTier: "TOWN", connectedTownCount: 0, connectedTownBonus: 0, hasManufactory: false, manufactoryActive: false, hasIncubationEngine: false, incubationEngineActive: false }
  };
  const support: Tile = { x: 6, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" };

  it.each([
    { tier: "TOWN" as const, profile: "GRASS" as const, coastal: false, cap: "300", regen: "100" },
    { tier: "CITY" as const, profile: "DESERT" as const, coastal: false, cap: "270", regen: "90" },
    { tier: "TOWN" as const, profile: "TUNDRA" as const, coastal: true, cap: "198", regen: "66" }
  ])("shows base manpower cap and regeneration for $tier/$profile (coastal=$coastal) without optional manpower fields", ({ tier, profile, coastal, cap, regen }) => {
    const tile: Tile = { ...town, town: { ...town.town!, populationTier: tier, terrainProfile: profile, coastal } };
    const { left } = townScreenRegions({ town: tile, focus: support, townView: view({}), focusView: view({}), townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined });
    expect(tile.town?.manpowerCap).toBeUndefined();
    expect(left).toContain(`MANPOWER CAP</span><span class="v2t-stat-v v2t-gold">+${cap}</span>`);
    expect(left).toContain(`Base town · +${regen} per refill`);
  });

  it("includes the town's active focus in its manpower per refill (regression: showed the Balanced figure)", () => {
    const levy: Tile = { ...town, town: { ...town.town!, terrainProfile: "GRASS", coastal: false, focus: "LEVY" } };
    const { left } = townScreenRegions({ town: levy, focus: levy, townView: view({}), focusView: view({}), townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined });
    expect(left).toContain("Base town · +120 per refill");
    expect(left).toContain('MANPOWER CAP</span><span class="v2t-stat-v v2t-gold">+300</span>');
  });

  it("keeps building bonuses separate from the town's base manpower contribution", () => {
    const tile: Tile = { ...town, town: { ...town.town!, terrainProfile: "GRASS", coastal: false, manpowerCap: 3150,
      townModifierTotals: [{ heading: "1 Ancillary Depot", modifiers: [{ statLabel: "Manpower cap", valueText: "+150", tone: "positive" }] }] } };
    const { left } = townScreenRegions({ town: tile, focus: tile, townView: view({}), focusView: view({}), townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined });
    expect(left).toContain('MANPOWER CAP</span><span class="v2t-stat-v v2t-gold">+300</span>');
    expect(left).toContain("Base town · +100 per refill");
    expect(left).toContain("1 Ancillary Depot");
    expect(left).toContain("Manpower cap +150");
    expect(left).not.toContain("3,150");
  });

  it("opens Resource first on a resource tile in a town support ring", () => {
    const input = {
      town, focus: { ...support, resource: "FARM" as const }, townView: view({}),
      focusView: view({ buildings: [act("build_fortification"), act("build_manufactory"), act("build_hydrogarden")] }),
      townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined
    };
    const selectedTab = (build: string): string | undefined => /aria-selected="true" data-v2-build-category="(\w+)"/.exec(build)?.[1];
    expect(selectedTab(townScreenRegions(input).build)).toBe("resource");
    expect(selectedTab(townScreenRegions({ ...input, category: "military" }).build)).toBe("military");
    expect(selectedTab(townScreenRegions({ ...input, focusView: view({ buildings: [act("build_fortification"), act("build_manufactory")] }) }).build)).toBe("town_support");
  });

  it("runs town actions on the town and builds on the selected support tile", () => {
    const regions = townScreenRegions({
      town,
      focus: support,
      townView: view({ actions: [act("grow_town_to_city", { label: "Upgrade to City" }), act("muster_hold")] }),
      focusView: view({ actions: [act("muster_hold")], buildings: [act("build_hydrogarden", { label: "Hydrogarden" })] }),
      townIndex: 0,
      townCount: 1,
      buildSelection: "build_hydrogarden",
      category: undefined
    });
    expect(regions.left).toContain('data-hud-v2-action="grow_town_to_city" data-target-key="5,5"');
    // Regression: Raise flag with a support tile selected raised it on the town.
    expect(regions.bar).toContain('data-hud-v2-action="muster_hold" data-target-key="6,5"');
    expect(regions.bar).not.toContain('data-hud-v2-action="muster_hold" data-target-key="5,5"');
    expect(regions.bar).toContain("Raise flag on (6, 5)");
    expect(regions.build).toContain('data-hud-v2-action="build_hydrogarden" data-target-key="6,5"');
    expect(regions.build).toContain("Build on (6, 5)");
  });

  // Regression: pressing a support tile with a building on it said nothing about that building.
  it("shows the building standing on the selected support tile", () => {
    const built: Tile = { ...support, economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "active" } };
    const regions = (focus: Tile, focusView = view({})) => townScreenRegions({ town, focus, townView: view({}), focusView, townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined }).build;
    const html = regions(built);
    expect(html).toContain("On this tile");
    expect(html).toContain("Built here");
    expect(html).toContain('<span class="v2t-structure-k">Building</span><span class="v2t-structure-v">Manufactory</span>');
    expect(html).toContain('<span class="v2t-structure-v v2t-structure-good">Active</span>');
    expect(html).not.toContain("Nothing to build");
    // An empty support tile, or the town itself, gets no card; a build still going up is left to the work cards.
    expect(regions(support)).not.toContain("Built here");
    expect(regions({ ...built, economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "under_construction" } })).not.toContain("Built here");
    // A building being removed already has its own work card.
    expect(regions({ ...built, economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "removing" } })).not.toContain("Built here");
    // Queued work leads, so it isn't read as part of the building under the "Built here" heading.
    const withWork = regions(built, view({ work: [{ title: "Hydrogarden queued", detail: "", remainingLabel: "", progress: 0, note: "", queueState: "queued" }] }));
    expect(withWork.indexOf("v2t-work")).toBeGreaterThan(-1);
    expect(withWork.indexOf("v2t-work")).toBeLessThan(withWork.indexOf("Built here"));
    expect(townScreenRegions({ town, focus: town, townView: view({}), focusView: view({}), townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined }).build).not.toContain("Built here");
  });

  // Regression (review): with a support tile selected, the town tile's own
  // flag controls vanished from the town screen.
  // Regression (playtest Run 6, citybuilder days 4-7): a selected plot offered only Abandon and Disable, so a
  // full town could never free a plot; the plot's own Remove was filtered out of the bar.
  it("offers the selected plot's own Remove, aimed at that plot", () => {
    const bar = townScreenRegions({
      town, focus: support, townView: view({}),
      focusView: view({ actions: [act("remove_structure", { label: "Remove Hydrogarden Plot" })] }),
      townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined
    }).bar;
    expect(bar).toContain("Remove Hydrogarden Plot");
    expect(bar).not.toContain("Remove Hydrogarden Plot (town)");
    expect(bar).toContain(`data-hud-v2-action="remove_structure" data-target-key="${support.x},${support.y}"`);
  });

  it("keeps the town's own flag controls, and falls back to raising on the town", () => {
    const regions = townScreenRegions({
      town,
      focus: support,
      townView: view({ actions: [act("muster_hold"), act("muster_march_cancel", { label: "Cancel March" })] }),
      focusView: view({}),
      townIndex: 0,
      townCount: 1,
      buildSelection: undefined,
      category: undefined
    });
    expect(regions.bar).toContain('data-hud-v2-action="muster_march_cancel" data-target-key="5,5"');
    expect(regions.bar).toContain("Cancel March (town)");
    expect(regions.bar).toContain('data-hud-v2-action="muster_hold" data-target-key="5,5"');
    expect(regions.bar).toContain("Raise flag on town");
  });

  // Regression: with a support tile selected, the town tile's "Remove Fort" read as the selected
  // tile's, so a fortless support tile looked like it already had a fort.
  it("marks every town-tile action \"(town)\" while a support tile is selected", () => {
    const input = { townView: view({ actions: [act("remove_structure", { label: "Remove Fort" })] }), focusView: view({}), townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined };
    const bar = townScreenRegions({ ...input, town, focus: support }).bar;
    expect(bar).toContain("Remove Fort (town)");
    expect(bar).toContain('data-hud-v2-action="remove_structure" data-target-key="5,5"');
    expect(townScreenRegions({ ...input, town, focus: town }).bar).not.toContain("(town)");
  });

  it("shows the real terrain and coastal modifiers instead of the Market label", () => {
    const coastalTown: Tile = { ...town, town: { ...town.town!, terrainProfile: "DESERT", coastal: true } };
    const { left } = townScreenRegions({ town: coastalTown, focus: coastalTown, townView: view({}), focusView: view({}), townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined });
    expect(left).toContain("Trade Town · Coastal Town");
    expect(left).toContain("Coin +60% · Manpower cap -40% · Regen -40%");
    expect(left).toContain("Coin +20% · Manpower cap +20% · Regen +20%");
    expect(left).not.toContain("Market town");
  });

  // Regression: a town still being garrisoned showed "undefined / undefined" support and NaN coin.
  it("shows dashes, not NaN or undefined, before the town's economy arrives", () => {
    const partial = { ...town, ownershipState: "FRONTIER", town: { ...town.town, goldPerMinute: undefined, supportCurrent: undefined, supportMax: undefined, isFed: undefined } } as unknown as Tile;
    const { left } = townScreenRegions({ town: partial, focus: partial, townView: view({}), focusView: view({}), townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined });
    expect(left).not.toMatch(/NaN|undefined/);
    expect(left).toContain("—");
  });

  // Regression: selecting an ungarrisoned support tile opened the town screen, which only offered the town's
  // own Garrison, so the support tile could not be garrisoned from HUD v2 at all.
  it("offers Garrison on a selected ungarrisoned support tile once the town is garrisoned", () => {
    const frontierSupport: Tile = { ...support, ownershipState: "FRONTIER" };
    const regions = (focus: Tile, garrison: TileActionDef) => townScreenRegions({
      town,
      focus,
      townView: view({ actions: [act("muster_hold")] }),
      focusView: view({ actions: [garrison] }),
      townIndex: 0,
      townCount: 1,
      buildSelection: undefined,
      category: undefined
    }).bar;
    const bar = regions(frontierSupport, act("settle_land", { label: "Garrison", cost: "30 coin, 10 manpower" }));
    expect(bar.startsWith('<button type="button" class="v2t-act v2t-act-primary" data-hud-v2-action="settle_land" data-target-key="6,5"')).toBe(true);
    expect(bar).toContain(">Garrison<small>30 coin, 10 manpower</small>");
    const blocked = regions(frontierSupport, act("settle_land", { label: "Garrison", disabled: true, disabledReason: "Need 10 manpower" }));
    expect(blocked).toContain('data-target-key="6,5" disabled title="Need 10 manpower" data-first-sight="garrison">Garrison<small>Need 10 manpower</small>');
    // With the town itself selected, a stale focus view never puts a Garrison on the bar.
    expect(regions(town, act("settle_land", { label: "Garrison" }))).not.toContain('data-hud-v2-action="settle_land"');
  });

  // Regression: an ungarrisoned town's Garrison was a faint text link beside Raise flag, easy to miss.
  it("leads an ungarrisoned town's bar with Garrison as the main button, saying why when it can't", () => {
    const ungarrisoned: Tile = { ...town, ownershipState: "FRONTIER" };
    const regions = (garrison: TileActionDef) => townScreenRegions({ town: ungarrisoned, focus: ungarrisoned, townView: view({ actions: [garrison, act("muster_hold")] }), focusView: view({}), townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined });
    const ready = regions(act("settle_land", { label: "Garrison", cost: "30 coin, 10 manpower" })).bar;
    expect(ready.startsWith('<button type="button" class="v2t-act v2t-act-primary" data-hud-v2-action="settle_land" data-target-key="5,5"')).toBe(true);
    expect(ready).toContain("<small>30 coin, 10 manpower</small>");
    expect(ready).not.toContain('class="hud-v2-minor" data-hud-v2-action="settle_land"');
    const blocked = regions(act("settle_land", { label: "Garrison", disabled: true, disabledReason: "Need 10 manpower" })).bar;
    expect(blocked).toContain('data-hud-v2-action="settle_land" data-target-key="5,5" disabled');
    expect(blocked).toContain("<small>Need 10 manpower</small>");
  });

  it("only lists categories that have something to build", () => {
    expect(townBuildCategories([act("build_hydrogarden"), act("build_fortification")]).every((c) => c.count > 0)).toBe(true);
  });
});

describe("battle and neutral expand", () => {
  it("reads the win chance off the effort sheet line", () => {
    expect(parseWinPct("Win chance 62% · costs 120 manpower")).toBe(62);
    expect(parseWinPct("Win chance shown once the target borders you")).toBeUndefined();
  });

});

describe("detail-screen close-up camera", () => {
  const camDeps = () => {
    const state = { zoom: 22, camX: 1, camY: 2, camSubX: 0.5, camSubY: 0.25 };
    return { state, wrapX: (x: number) => x, wrapY: (y: number) => y, requestViewRefresh: () => undefined } as unknown as Parameters<typeof closeUpOn>[0] & { state: typeof state };
  };

  it("zooms in on the tile and returns to the earlier view", () => {
    const deps = camDeps();
    closeUpOn(deps, 30, 40, TOWN_ZOOM);
    expect(deps.state).toMatchObject({ zoom: TOWN_ZOOM, camX: 30, camY: 40, camSubX: 0 });
    closeUpOn(deps, 31, 40, TOWN_ZOOM);
    endCloseUp(deps);
    expect(deps.state).toMatchObject({ zoom: 22, camX: 1, camY: 2, camSubX: 0.5 });
  });

  it("never zooms out to reach the close-up, and can stay on the tile", () => {
    const deps = camDeps();
    deps.state.zoom = 150;
    closeUpOn(deps, 30, 40, TOWN_ZOOM);
    expect(deps.state.zoom).toBe(150);
    endCloseUp(deps, true);
    expect(deps.state).toMatchObject({ zoom: 150, camX: 30, camY: 40 });
  });

  // Regression: opening the battle from the town screen remembered the town's close-up zoom (the glide back out had
  // only just started), so leaving the battle stayed zoomed in.
  it("a close-up started while gliding back out returns to the original zoom", () => {
    const frames = new Map<number, FrameRequestCallback>();
    let nextId = 0;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { frames.set(++nextId, cb); return nextId; });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
    const flush = () => {
      for (let i = 0; i < 100 && frames.size > 0; i += 1) {
        const [id, cb] = frames.entries().next().value!;
        frames.delete(id);
        cb(performance.now() + 10_000);
      }
    };
    try {
      const deps = camDeps();
      closeUpOn(deps, 30, 40, TOWN_ZOOM);
      flush();
      endCloseUp(deps);
      closeUpOn(deps, 31, 41, TOWN_ZOOM + 12);
      flush();
      expect(deps.state.zoom).toBe(TOWN_ZOOM + 12);
      endCloseUp(deps);
      flush();
      expect(deps.state).toMatchObject({ zoom: 22, camX: 1, camY: 2 });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
