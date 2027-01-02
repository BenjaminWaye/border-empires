import { describe, expect, it } from "vitest";
import { evaluateGuide, guideBeaconSite, guideRecommendsAfcUpgrade, guideRecommendsManifest, RECOMMENDED_FIRST_AFC_UPGRADE_ID, GUIDE_STEPS, type GuideInput } from "./tutorial-guide-steps.js";
import { EMPTY_GUIDE_GROW } from "./tutorial-guide-grow-input.js";
import { scanGuideTiles } from "./tutorial-guide-input.js";
import type { Tile } from "../client-types.js";

const baseInput = (overrides: Partial<GuideInput> = {}): GuideInput => ({
  checklist: {
    step: "EXPAND_TOWN",
    townFound: false,
    townExpanded: false,
    foodFound: false,
    foodExpanded: false,
    foodSlotsFound: 0,
    foodSlotsClaimed: 0,
    foodSlotsTarget: 4,
    highlightTiles: [{ x: 5, y: 5 }]
  },
  footholdTargets: { town: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] }, food: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] } },
  manufactoryResearched: false,
  manufactoryUnlocked: false,
  afcUpgradeReady: false,
  afcUpgradeInstalled: false,
  foodSlotFree: true,
  rivalHouseMet: false,
  diplomacyUsed: false,
  panned: false,
  zoomed: false,
  openPanel: null,
  chargesStage: "undealt",
  hudV2: false,
  activityDashboardOpen: false,
  manifestCount: 0,
  ownsBuiltStructure: false,
  ownsRelayBeacon: false,
  beaconSite: () => undefined,
  buildTargetTiles: [],
  musterUnlocked: false,
  ownsMusterFlag: false,
  musterTargetTiles: [],
  attackLaunched: false,
  attackTargetTiles: () => [],
  truceStage: "none",
  camp: { inFog: false, sighted: false, won: false, bordersMine: false, selected: false, flagTiles: [], landRoute: false, marching: false },
  grow: () => EMPTY_GUIDE_GROW,
  allianceStanding: "SWEAR",
  allianceSeen: false,
  scout: "none",
  exploreTarget: () => undefined,
  nothingToExplore: () => false,
  scoutFlights: 0,
  ...overrides
});

const footholdDone: GuideInput["checklist"] = {
  step: "DONE",
  townFound: true,
  townExpanded: true,
  foodFound: true,
  foodExpanded: true,
  foodSlotsFound: 4,
  foodSlotsClaimed: 4,
  foodSlotsTarget: 4,
  highlightTiles: []
};

const ids = (prefix: string) => GUIDE_STEPS.filter((s) => s.id.startsWith(prefix)).map((s) => s.id);

describe("tutorial guide steps", () => {
  it("starts a fresh account on the first Look around step", () => {
    const view = evaluateGuide(baseInput(), new Set());
    expect(view.kind === "step" && view.step.id).toBe("look-pan");
  });

  it("completes steps from game state, in any order, and reports them for persisting", () => {
    const view = evaluateGuide(baseInput({ panned: true, zoomed: true, manifestCount: 1, manufactoryResearched: true }), new Set());
    if (view.kind !== "step") throw new Error("expected a step");
    expect(view.newlyCompleted).toEqual(expect.arrayContaining(["look-pan", "look-zoom", "manifest-open", "manifest-commission"]));
    expect(view.step.id).toBe("foothold-take-town");
  });

  it("teaches the Manifest before building: Build waits until one is commissioned", () => {
    const manifestIndex = GUIDE_STEPS.findIndex((s) => s.id === "manifest-commission");
    const buildIndex = GUIDE_STEPS.findIndex((s) => s.id === "build-first");
    expect(manifestIndex).toBeLessThan(buildIndex);

    // Manifest steps marked done via Skip, but the Industrial Tooling Module never commissioned.
    const doneBeforeBuild = new Set([...ids("look"), ...ids("foothold"), ...ids("reach"), ...ids("manpower"), ...ids("manifest")]);
    const noManifest = evaluateGuide(baseInput({ checklist: footholdDone, buildTargetTiles: [{ x: 1, y: 1 }] }), doneBeforeBuild);
    // Build isn't available, so the guide moves on rather than asking for the impossible.
    expect(noManifest.kind === "step" && noManifest.step.id).not.toBe("build-first");

    const withManifest = evaluateGuide(
      baseInput({ checklist: footholdDone, manifestCount: 1, manufactoryResearched: true, manufactoryUnlocked: true, buildTargetTiles: [{ x: 1, y: 1 }] }),
      doneBeforeBuild
    );
    if (withManifest.kind !== "step") throw new Error("expected a step");
    expect(withManifest.step.id).toBe("build-first");
    expect(withManifest.highlightTiles).toEqual([{ x: 1, y: 1 }]);
  });

  it("shows the waiting note (and no highlights) when only a not-yet-available step is left", () => {
    const allButContest = new Set(GUIDE_STEPS.filter((s) => s.id !== "contest-muster").map((s) => s.id));
    const view = evaluateGuide(baseInput({ checklist: footholdDone, musterTargetTiles: [{ x: 2, y: 2 }] }), allButContest);
    if (view.kind !== "step") throw new Error("expected a step");
    expect(view.waiting).toBe(true);
    expect(view.title).toMatch(/Insurgents/);
    expect(view.highlightTiles).toEqual([]);

    // A House seen only across water: a flag there has nothing to fight (six-player playtest 2026-12-31, pt-oldphone).
    const outOfReach = evaluateGuide(baseInput({ checklist: footholdDone, musterUnlocked: true, musterTargetTiles: [{ x: 2, y: 2 }] }), allButContest);
    expect(outOfReach).toEqual(expect.objectContaining({ waiting: true, highlightTiles: [], title: "Expand until an enemy tile borders your land: this starts then." }));

    const enemyBesideLand = { attackTargetTiles: () => [{ x: 3, y: 2 }] };
    const unlocked = evaluateGuide(baseInput({ checklist: footholdDone, musterUnlocked: true, musterTargetTiles: [{ x: 2, y: 2 }], ...enemyBesideLand }), allButContest);
    expect(unlocked.kind === "step" && unlocked.highlightTiles).toEqual([{ x: 2, y: 2 }]);
  });

  it("points at the HUD button for panel steps and only rings the checklist's beacon site when no town is in sight", () => {
    const pastLook = new Set(ids("look"));
    const found = { ...baseInput().checklist, townFound: true };
    // The checklist's other highlights (here a town it targets) are not a beacon site.
    expect(evaluateGuide(baseInput({ checklist: found }), pastLook)).toEqual(expect.objectContaining({ highlightTiles: [] }));
    const town = evaluateGuide(baseInput({ checklist: { ...found, relayBeaconSite: { x: 6, y: 6 } } }), pastLook);
    expect(town.kind === "step" && town.highlightTiles).toEqual([{ x: 6, y: 6 }]);

    const manpower = evaluateGuide(baseInput({ checklist: footholdDone, ownsRelayBeacon: true }), pastLook);
    expect(manpower.kind === "step" && manpower.anchor).toBe("manpower");
    expect(evaluateGuide(baseInput({ checklist: footholdDone, ownsRelayBeacon: true, openPanel: "manpower" }), pastLook)).toEqual(
      expect.objectContaining({ step: expect.objectContaining({ id: "manifest-open" }), anchor: "manifest" })
    );
  });

  // Playtest Run 4: a newcomer flew the drone five times in random directions over three mornings and never
  // saw a town, then built four beacons. With no town known, the guide now marks the nearest real town
  // (the server's lead) and asks for Explore there, for as many flights as it takes.
  it("points the drone at the server's town lead while no town is known, never at a beacon loop", () => {
    const pastFind = new Set(ids("look"));
    const checklist = { ...baseInput().checklist, step: "EXPAND_RELAY_BEACON" as const, relayBeaconSite: { x: 1, y: 1 } };
    const lead = { x: 60, y: 8 };
    const view = evaluateGuide(baseInput({ checklist, scout: "ready", scoutFlights: 7, ownsRelayBeacon: true, townLead: lead }), pastFind);
    expect(view).toEqual(expect.objectContaining({ title: "Let's try exploring some more: tap the mark, then Explore and Go", highlightTiles: [lead] }));
    expect(guideBeaconSite("foothold-take-town", baseInput({ checklist, scout: "ready", townLead: lead }))).toBeUndefined();
    const flying = evaluateGuide(baseInput({ checklist, scout: "out", townLead: lead }), pastFind);
    expect(flying.kind === "step" && flying.title).toBe("Your drone is flying: wait for its report");
    // Review of PR #2933: with too few charges for the whole way, a part-way flight would repeat forever: wait.
    const short = evaluateGuide(baseInput({ checklist, scout: "ready", townLead: lead, townLeadChargesShort: 2 }), pastFind);
    expect(short).toEqual(expect.objectContaining({ title: "Let's explore further: wait for 2 more drone charges", highlightTiles: [] }));
    // Once a town is known (here, beyond reach), the usual town steps take over.
    const known = evaluateGuide(baseInput({ checklist, scout: "ready", townLead: lead, footholdTargets: { town: { outOfReach: 1, unreachable: 0, pending: [], garrison: [], expand: [] }, food: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] } } }), pastFind);
    expect(known.kind === "step" && known.title).toMatch(/build a Relay Beacon/);
  });

  it("tells the player to Garrison a town that is already their frontier, Expand To a neutral town in vision, else build a beacon", () => {
    const pastFind = new Set(ids("look"));
    const found = { ...baseInput().checklist, townFound: true };

    const garrison = evaluateGuide(baseInput({ checklist: found, footholdTargets: { town: { outOfReach: 0, unreachable: 0, pending: [], garrison: [{ x: 3, y: 0 }], expand: [{ x: 9, y: 9 }] }, food: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] } } }), pastFind);
    expect(garrison).toEqual(expect.objectContaining({ title: "Tap the marked town, then Garrison", highlightTiles: [{ x: 3, y: 0 }] }));
    expect(garrison.kind === "step" && garrison.why).toMatch(/counts as yours/);

    const expand = evaluateGuide(baseInput({ checklist: found, footholdTargets: { town: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [{ x: 9, y: 9 }] }, food: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] } } }), pastFind);
    expect(expand).toEqual(expect.objectContaining({ title: "Tap the marked town, then Expand To", highlightTiles: [{ x: 9, y: 9 }] }));

    const beacon = evaluateGuide(baseInput({ checklist: { ...found, step: "EXPAND_RELAY_BEACON", highlightTiles: [{ x: 1, y: 1 }], relayBeaconSite: { x: 1, y: 1 } } }), pastFind);
    expect(beacon).toEqual(expect.objectContaining({ title: "No town nearby: build a Relay Beacon: tap the marked tile, then Build", highlightTiles: [{ x: 1, y: 1 }] }));
    // No recommended site: say where instead of pointing at a ring that isn't there.
    const noSite = evaluateGuide(baseInput({ checklist: { ...found, step: "EXPAND_RELAY_BEACON" } }), pastFind);
    expect(noSite).toEqual(
      expect.objectContaining({ title: "No town nearby: build a Relay Beacon on garrisoned land at your edge", highlightTiles: [] })
    );

    // Right after Expand To, the town is our pending frontier: don't ask for a Garrison that is already queued.
    const pending = evaluateGuide(
      baseInput({ checklist: found, footholdTargets: { town: { outOfReach: 0, unreachable: 0, pending: [{ x: 3, y: 0 }], garrison: [], expand: [] }, food: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] } } }),
      pastFind
    );
    expect(pending).toEqual(expect.objectContaining({ title: "Taking the marked town...", highlightTiles: [{ x: 3, y: 0 }] }));
  });

  it("treats food like towns: Garrison own frontier food, Expand To food in vision, never a beacon, and shows the grain and fish icons", () => {
    const pastTown = new Set([...ids("look"), "foothold-take-town"]);
    const checklist = { ...footholdDone, step: "EXPAND_FOOD" as const, foodExpanded: false, foodSlotsClaimed: 1, highlightTiles: [{ x: 1, y: 1 }] };
    const food = (garrison: Array<{ x: number; y: number }>, expand: Array<{ x: number; y: number }>) => ({ town: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] }, food: { outOfReach: 0, unreachable: 0, pending: [], garrison, expand } });

    const garrison = evaluateGuide(baseInput({ checklist, footholdTargets: food([{ x: 2, y: 2 }], [{ x: 8, y: 8 }]) }), pastTown);
    expect(garrison).toEqual(expect.objectContaining({ title: "Tap a marked food tile, then Garrison (1/4 slots)", highlightTiles: [{ x: 2, y: 2 }], lookFor: ["FOOD", "FISH"] }));

    const expand = evaluateGuide(baseInput({ checklist, footholdTargets: food([], [{ x: 8, y: 8 }]) }), pastTown);
    expect(expand).toEqual(expect.objectContaining({ title: "Tap a marked food tile, then Expand To (1/4 slots)", highlightTiles: [{ x: 8, y: 8 }] }));

    // No food, no plot, no drone: the end line, never a Relay Beacon (first-15 playtest round 3 and 4: food beacon loops).
    const none = evaluateGuide(baseInput({ checklist: { ...checklist, relayBeaconSite: { x: 1, y: 1 } } }), pastTown);
    expect(none).toEqual(expect.objectContaining({ title: "No food land yet: Farm Plots will feed your town", highlightTiles: [] }));
    expect(guideBeaconSite("foothold-take-food", baseInput({ checklist: { ...checklist, relayBeaconSite: { x: 1, y: 1 } } }))).toBeUndefined();
  });

  it("offers Finish once every other step left is waiting, but not while one can still be done", () => {
    const waitingOnly = new Set(GUIDE_STEPS.filter((s) => !["contest-muster", "diplomacy-truce", "turn-finish"].includes(s.id)).map((s) => s.id));
    const noContact = evaluateGuide(baseInput({ checklist: footholdDone }), waitingOnly);
    expect(noContact).toEqual(expect.objectContaining({ step: expect.objectContaining({ id: "turn-finish" }), waiting: false }));

    const outOfReach = evaluateGuide(baseInput({ checklist: footholdDone, musterUnlocked: true }), waitingOnly);
    expect(outOfReach.kind === "step" && outOfReach.step.id).toBe("turn-finish");
    const contact = evaluateGuide(baseInput({ checklist: footholdDone, musterUnlocked: true, attackTargetTiles: () => [{ x: 3, y: 2 }] }), waitingOnly);
    expect(contact.kind === "step" && contact.step.id).toBe("contest-muster");
  });

  it("recommends the Industrial Tooling Module, then a Manufactory once the module is installed", () => {
    const beforeManifest = new Set([...ids("look"), ...ids("foothold"), ...ids("reach"), ...ids("manpower"), "manifest-open"]);
    expect(evaluateGuide(baseInput({ checklist: footholdDone }), beforeManifest)).toEqual(
      expect.objectContaining({ title: "Commission the Industrial Tooling Module", anchor: "manifest" })
    );
    // Any Manifest completes the step: choosing another one skips the Manufactory steps (see "choosing a different Manifest").
    const other = evaluateGuide(baseInput({ checklist: footholdDone, manifestCount: 1 }), beforeManifest);
    expect(other.kind === "step" && other.newlyCompleted).toContain("manifest-commission");
    const allButBuild = new Set(GUIDE_STEPS.filter((s) => s.id !== "build-first").map((s) => s.id));
    expect(evaluateGuide(baseInput({ checklist: footholdDone }), allButBuild)).toEqual(
      expect.objectContaining({ waiting: true, title: "Commission the Industrial Tooling Module to unlock the Manufactory." })
    );
    // Commissioned but still docking at the AFC: the tile menu has no Manufactory yet.
    expect(evaluateGuide(baseInput({ checklist: footholdDone, manifestCount: 1, manufactoryResearched: true, buildTargetTiles: [{ x: 4, y: 4 }] }), allButBuild)).toEqual(
      expect.objectContaining({ waiting: false, title: "Your Industrial Tooling Module is docking at your AFC: then build a Manufactory on your marked town" })
    );
    expect(
      evaluateGuide(baseInput({ checklist: footholdDone, manifestCount: 1, manufactoryResearched: true, manufactoryUnlocked: true, buildTargetTiles: [{ x: 4, y: 4 }] }), allButBuild)
    ).toEqual(expect.objectContaining({ title: "Tap your marked town and build a Manufactory", highlightTiles: [{ x: 4, y: 4 }] }));
  });

  it("shows the diplomacy step only after meeting a rival House and completes it on opening Diplomacy", () => {
    const allButDiplomacy = new Set(GUIDE_STEPS.filter((s) => s.id !== "diplomacy-truce" && s.id !== "turn-finish").map((s) => s.id));
    expect(evaluateGuide(baseInput({ checklist: footholdDone }), allButDiplomacy)).toEqual(expect.objectContaining({ step: expect.objectContaining({ id: "turn-finish" }) }));
    expect(evaluateGuide(baseInput({ checklist: footholdDone, rivalHouseMet: true }), allButDiplomacy)).toEqual(
      expect.objectContaining({ title: "You've met a rival House: open Diplomacy", anchor: "diplomacy" })
    );
    expect(evaluateGuide(baseInput({ checklist: footholdDone, rivalHouseMet: true, hudV2: true }), allButDiplomacy)).toEqual(
      expect.objectContaining({ title: "You've met a rival House: open Diplomacy" })
    );
    // Opening Allies before meeting anyone doesn't silently complete it.
    const early = evaluateGuide(baseInput({ checklist: footholdDone, diplomacyUsed: true }), allButDiplomacy);
    expect(early.kind === "step" && early.newlyCompleted).not.toContain("diplomacy-truce");
    const opened = evaluateGuide(baseInput({ checklist: footholdDone, rivalHouseMet: true, diplomacyUsed: true }), allButDiplomacy);
    expect(opened.kind === "step" && opened.newlyCompleted).toContain("diplomacy-truce");
  });

  // Six-player playtest 2026-12-31, pt-predator: it kept asking for a truce with the House being invaded.
  it("asks for no truce while your army marches on a rival", () => {
    const allButTruce = new Set(GUIDE_STEPS.filter((s) => !s.id.startsWith("diplomacy-truce")).map((s) => s.id));
    const peace = evaluateGuide(baseInput({ checklist: footholdDone, rivalHouseMet: true }), allButTruce);
    expect(peace.kind === "step" && peace.waiting).toBe(false);
    const war = evaluateGuide(baseInput({ checklist: footholdDone, rivalHouseMet: true, marchingOnRival: true }), allButTruce);
    expect(war).toEqual(expect.objectContaining({ waiting: true, title: "Your army is on the march: a truce can wait." }));
  });

  it("knows a march on a rival House from a flag's own order", () => {
    const flag = (targetX: number) => ({ x: 1, y: 1, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: 0, mode: "MARCH", targetX, targetY: 1 } }) as unknown as Tile;
    const rival = { x: 5, y: 1, terrain: "LAND", ownerId: "ai-3", ownershipState: "SETTLED" } as Tile;
    expect(scanGuideTiles(new Map([["1,1", flag(5)], ["5,1", rival]]), "me", undefined).marchingOnRival).toBe(true);
    expect(scanGuideTiles(new Map([["1,1", flag(3)], ["5,1", rival]]), "me", undefined).marchingOnRival).toBe(false);
  });

  // Owner, 2026-11-26: raising a muster flag was the whole Contest chapter, and nothing attacked.
  it("asks for an attack on a marked enemy tile after the muster flag", () => {
    const allButAttack = new Set(GUIDE_STEPS.filter((s) => s.id !== "contest-attack" && s.id !== "turn-finish").map((s) => s.id));
    const targets = [{ x: 3, y: 3 }];
    const view = evaluateGuide(baseInput({ checklist: footholdDone, musterUnlocked: true, ownsMusterFlag: true, attackTargetTiles: () => targets }), allButAttack);
    expect(view).toEqual(expect.objectContaining({ step: expect.objectContaining({ id: "contest-attack" }), title: "Tap a marked enemy tile, then Launch Attack", highlightTiles: targets, anchor: "attack" }));
    const launched = evaluateGuide(baseInput({ checklist: footholdDone, musterUnlocked: true, attackLaunched: true }), allButAttack);
    expect(launched.kind === "step" && launched.newlyCompleted).toContain("contest-attack");
    // Opening the Chronicle early must not skip it.
    const chronicleFirst = new Set(GUIDE_STEPS.filter((s) => s.id !== "contest-attack" && s.id !== "contest-muster" && s.id !== "turn-finish").map((s) => s.id));
    const flagged = evaluateGuide(baseInput({ checklist: footholdDone, musterUnlocked: true, ownsMusterFlag: true, attackTargetTiles: () => targets }), chronicleFirst);
    expect(flagged.kind === "step" && flagged.step.id).toBe("contest-attack");
  });

  // Review of #3012: with an enemy seen only across neutral land there is nothing to
  // attack, and an always-available attack step kept the guide from offering Finish.
  it("waits on the attack step, and still offers Finish, while no enemy tile borders your land", () => {
    const allButAttack = new Set(GUIDE_STEPS.filter((s) => s.id !== "contest-attack" && s.id !== "turn-finish").map((s) => s.id));
    const view = evaluateGuide(baseInput({ checklist: footholdDone, musterUnlocked: true, ownsMusterFlag: true }), allButAttack);
    expect(view.kind === "step" && view.step.id).toBe("turn-finish");
  });

  // Owner, 2026-11-26: the guide stopped at opening Diplomacy; it now walks the offer through to a truce.
  it("walks a truce from the offer to a truce in force", () => {
    const allButTruce = new Set(GUIDE_STEPS.filter((s) => s.id !== "diplomacy-truce-made" && s.id !== "turn-finish").map((s) => s.id));
    const at = (truceStage: GuideInput["truceStage"]) => evaluateGuide(baseInput({ checklist: footholdDone, rivalHouseMet: true, truceStage }), allButTruce);
    expect(at("none")).toEqual(expect.objectContaining({ title: "Tap a rival House, pick Truce 12h, then send it", anchor: "truce" }));
    expect(at("offered")).toEqual(expect.objectContaining({ title: "Truce offered: waiting for their answer", anchor: "truce" }));
    expect(at("incoming")).toEqual(expect.objectContaining({ title: "A rival offers a truce: tap Accept", anchor: "truceAccept" }));
    const made = at("active");
    expect(made.kind === "step" && made.newlyCompleted).toContain("diplomacy-truce-made");
    // Waits for a rival House like the open-Diplomacy step.
    expect(evaluateGuide(baseInput({ checklist: footholdDone }), allButTruce)).toEqual(expect.objectContaining({ step: expect.objectContaining({ id: "turn-finish" }) }));
  });

  it("names the Chronicle under the new desktop HUD", () => {
    const allButActivity = new Set(GUIDE_STEPS.filter((s) => s.id !== "turn-activity" && s.id !== "turn-finish").map((s) => s.id));
    expect(evaluateGuide(baseInput({ checklist: footholdDone, hudV2: true }), allButActivity)).toEqual(expect.objectContaining({ title: "Open the Chronicle" }));
    expect(evaluateGuide(baseInput({ checklist: footholdDone }), allButActivity)).toEqual(expect.objectContaining({ title: "Open the Activity dashboard" }));
  });

  it("only finishes on the acknowledge step's own Finish, then reports done", () => {
    const allButFinish = new Set(GUIDE_STEPS.filter((s) => s.id !== "turn-finish").map((s) => s.id));
    const last = evaluateGuide(baseInput(), allButFinish);
    expect(last.kind === "step" && last.step.acknowledge).toBe(true);
    expect(evaluateGuide(baseInput(), new Set(GUIDE_STEPS.map((s) => s.id)))).toEqual({ kind: "done", newlyCompleted: [] });
  });

  it("teaches a Relay Beacon after the foothold, ringing the best site, and ticks it off once one is built", () => {
    const footholdIndex = GUIDE_STEPS.findIndex((s) => s.id === "foothold-take-food");
    const beaconIndex = GUIDE_STEPS.findIndex((s) => s.id === "reach-beacon");
    const manifestIndex = GUIDE_STEPS.findIndex((s) => s.id === "manifest-open");
    expect(footholdIndex).toBeLessThan(beaconIndex);
    // A beacon needs no Manifest, so it is taught before the Manifest chapter.
    expect(beaconIndex).toBeLessThan(manifestIndex);

    const pastFoothold = new Set([...ids("look"), ...ids("foothold")]);
    const site = { x: 12, y: 3 };
    const input = baseInput({ checklist: footholdDone, beaconSite: () => site });
    const view = evaluateGuide(input, pastFoothold);
    expect(view).toEqual(expect.objectContaining({ title: "Tap the marked tile and build a Relay Beacon", chapterTitle: "Your reach", highlightTiles: [site] }));
    // The marked tile's build menu badges the beacon as Recommended.
    expect(guideBeaconSite("reach-beacon", input)).toEqual(site);

    expect(evaluateGuide(baseInput({ checklist: footholdDone }), pastFoothold)).toEqual(
      expect.objectContaining({ title: "Build a Relay Beacon on garrisoned land at your edge", highlightTiles: [] })
    );

    const built = evaluateGuide(baseInput({ checklist: footholdDone, ownsRelayBeacon: true }), pastFoothold);
    expect(built.kind === "step" && built.newlyCompleted).toContain("reach-beacon");
    expect(built.kind === "step" && built.step.id).toBe("manpower-open");
  });

  it("only badges a beacon site while a step asks for a beacon", () => {
    const input = baseInput({ checklist: { ...footholdDone, relayBeaconSite: { x: 1, y: 1 } }, beaconSite: () => ({ x: 2, y: 2 }) });
    expect(guideBeaconSite("manpower-open", input)).toBeUndefined();
    expect(guideBeaconSite("foothold-take-town", input)).toEqual({ x: 1, y: 1 });
  });

  it("recommends a Manifest only on the Manifest steps", () => {
    expect(guideRecommendsManifest("manifest-open")).toBe(true);
    expect(guideRecommendsManifest("manifest-commission")).toBe(true);
    expect(guideRecommendsManifest("build-first")).toBe(false);
  });

  it("does not send a player already past it back to the new Relay Beacon step", () => {
    // Saved progress from before the step existed: the foothold and Manpower are done, no beacon built.
    const saved = new Set([...ids("look"), ...ids("foothold"), "manpower-open"]);
    const view = evaluateGuide(baseInput({ checklist: footholdDone }), saved);
    if (view.kind !== "step") throw new Error("expected a step");
    expect(view.newlyCompleted).toContain("reach-beacon");
    expect(view.step.id).toBe("manifest-open");
  });

  describe("choosing a different Manifest", () => {
    it("skips the food slot and Manufactory steps instead of waiting for a module that was never commissioned", () => {
      const done = new Set([...ids("look"), ...ids("foothold"), ...ids("reach"), ...ids("manpower"), "manifest-open", "afc-upgrade"]);
      const view = evaluateGuide(baseInput({ checklist: footholdDone, manifestCount: 1, manufactoryResearched: false, foodSlotFree: false }), done);
      if (view.kind !== "step") throw new Error("expected a step");
      expect(view.newlyCompleted).toEqual(expect.arrayContaining(["manifest-commission", "build-food-slot", "build-first"]));
      expect(["build-food-slot", "build-first"]).not.toContain(view.step.id);
    });
  });

  describe("AFC upgrade and food slot before the first Manufactory", () => {
    const beforeAfc = new Set([...ids("look"), ...ids("foothold"), ...ids("reach"), ...ids("manpower"), ...ids("manifest")]);
    const withManifest = { checklist: footholdDone, manifestCount: 1, manufactoryResearched: true, buildTargetTiles: [{ x: 1, y: 1 }] };

    it("recommends the Founding Concession once a Manifest unlocks an AFC upgrade", () => {
      expect(RECOMMENDED_FIRST_AFC_UPGRADE_ID).toBe("afc-exchequer-1");
      const view = evaluateGuide(baseInput({ ...withManifest, afcUpgradeReady: true }), beforeAfc);
      if (view.kind !== "step") throw new Error("expected a step");
      expect(view.step.id).toBe("afc-upgrade");
      expect(view.anchor).toBe("afc");
      expect(view.title).toMatch(/Founding Concession/);
      expect(guideRecommendsAfcUpgrade(view.step.id)).toBe(true);
      expect(guideRecommendsAfcUpgrade("build-first")).toBe(false);
    });

    it("does not block the guide while the upgrade is not unlocked yet, and ticks off once one is installed", () => {
      const waiting = evaluateGuide(baseInput({ ...withManifest, foodSlotFree: true }), beforeAfc);
      expect(waiting.kind === "step" && waiting.step.id).toBe("build-first");
      const installed = evaluateGuide(baseInput({ ...withManifest, afcUpgradeInstalled: true, afcUpgradeReady: false }), beforeAfc);
      if (installed.kind !== "step") throw new Error("expected a step");
      expect(installed.newlyCompleted).toContain("afc-upgrade");
    });

    it("works the player through finding a food slot before the Manufactory when none is free", () => {
      const afcDone = new Set([...beforeAfc, "afc-upgrade"]);
      const food = { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [{ x: 7, y: 7 }] };
      const noSlot = evaluateGuide(
        baseInput({ ...withManifest, foodSlotFree: false, manufactoryUnlocked: true, footholdTargets: { town: food, food } }),
        afcDone
      );
      if (noSlot.kind !== "step") throw new Error("expected a step");
      expect(noSlot.step.id).toBe("build-food-slot");
      expect(noSlot.title).toMatch(/free food slot/i);
      expect(noSlot.highlightTiles).toEqual([{ x: 7, y: 7 }]);
      expect(noSlot.step.lookFor).toEqual(["FOOD", "FISH"]);

      const slotFree = evaluateGuide(baseInput({ ...withManifest, foodSlotFree: true, manufactoryUnlocked: true }), new Set([...afcDone, "build-food-slot"]));
      expect(slotFree.kind === "step" && slotFree.step.id).toBe("build-first");
    });

    it("skips the food-slot step when a slot is already free, and does not tick it early when it is not yet reachable", () => {
      const free = evaluateGuide(baseInput({ ...withManifest, foodSlotFree: true }), new Set([...beforeAfc, "afc-upgrade"]));
      if (free.kind !== "step") throw new Error("expected a step");
      expect(free.newlyCompleted).toContain("build-food-slot");
      expect(free.step.id).toBe("build-first");

      // Slot free before the Manifest is commissioned (e.g. spare slot, later used by a beacon): not ticked off yet.
      const early = evaluateGuide(baseInput({ checklist: footholdDone, foodSlotFree: true }), beforeAfc);
      if (early.kind !== "step") throw new Error("expected a step");
      expect(early.newlyCompleted).not.toContain("build-food-slot");
    });

    it("never sends the player to a Relay Beacon for the slot", () => {
      const input = baseInput({ ...withManifest, foodSlotFree: false, checklist: { ...footholdDone, relayBeaconSite: { x: 3, y: 3 } } });
      expect(guideBeaconSite("build-food-slot", input)).toBeUndefined();
    });
  });

  it("asks for a town the player can take before a Relay Beacon while they own none, then the beacon", () => {
    const pastFoothold = new Set([...ids("look"), ...ids("foothold")]);
    const site = { x: 12, y: 3 };
    const townInSight = { town: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [{ x: 4, y: 1 }] }, food: { outOfReach: 0, unreachable: 0, pending: [], garrison: [], expand: [] } };
    // The town step was skipped: no town held yet.
    const noTown = { ...footholdDone, step: "EXPAND_TOWN" as const, townExpanded: false };
    const input = baseInput({ checklist: noTown, beaconSite: () => site, footholdTargets: townInSight });
    expect(evaluateGuide(input, pastFoothold)).toEqual(
      expect.objectContaining({ title: "Tap the marked town, then Expand To", chapterTitle: "Your reach", highlightTiles: [{ x: 4, y: 1 }] })
    );
    // No beacon badge in the build menu while the step points at the town.
    expect(guideBeaconSite("reach-beacon", input)).toBeUndefined();

    // Once a town is held, more towns in sight don't keep deferring the beacon.
    const held = baseInput({ checklist: footholdDone, beaconSite: () => site, footholdTargets: townInSight });
    expect(evaluateGuide(held, pastFoothold)).toEqual(expect.objectContaining({ title: "Tap the marked tile and build a Relay Beacon", highlightTiles: [site] }));
    expect(guideBeaconSite("reach-beacon", held)).toEqual(site);
  });

  // Playtest 2026-11-27: the card sat on "Drag the map" at 4/18. The drag signal lives only in the page,
  // so a player with later steps saved (after a reload) was sent back to step 1 forever.
  it("counts the look-around steps done once a later step is saved", () => {
    const view = evaluateGuide(baseInput(), new Set(["look-explore", "foothold-take-town", "foothold-take-food", "reach-beacon"]));
    expect(view.kind === "step" ? view.step.id : view.kind).not.toBe("look-pan");
    expect(view.kind === "step" ? view.newlyCompleted : []).toEqual(expect.arrayContaining(["look-pan", "look-zoom"]));
  });

  // First-15 playtest 2026-11-28: opening Manifests first saved "manifest-open", and every earlier
  // doneIfLaterStepDone step (drag, zoom, explore, Relay Beacon) counted as done: the guide began at 5/18.
  it("does not tick earlier steps when a step far ahead was done out of order", () => {
    const view = evaluateGuide(baseInput(), new Set(["manifest-open"]));
    expect(view.kind === "step" ? view.newlyCompleted : ["done"]).toEqual([]);
    expect(view).toEqual(expect.objectContaining({ completedCount: 1, step: expect.objectContaining({ id: "look-pan" }) }));
  });
});
