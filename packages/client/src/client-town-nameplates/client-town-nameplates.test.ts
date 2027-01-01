// @vitest-environment happy-dom
import { liveActionMarkers, resetActionMarkers, showActionMarker } from "../client-action-markers/client-action-markers.js";
import { describe, expect, it, vi } from "vitest";
import type { Tile } from "../client-types.js";

let threeActive = false;
vi.mock("../client-renderer-mode.js", () => ({ isTrue3DRendererActive: () => threeActive }));
const showCaptureCard = vi.hoisted(() => vi.fn());
vi.mock("../client-town-capture/client-town-capture.js", () => ({ showTownCaptureOverlay: showCaptureCard }));
import { installPanelLinks } from "../client-hud-v2/client-hud-v2-panel-links.js";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
const { createTownNameplates, markerLabelBox, placeNameplates } = await import("./client-town-nameplates.js");
import type { BiotaTownStatus } from "@border-empires/sim-protocol";
import { setFoodFixLabel, setFoodFixRunner } from "../client-food-fix/client-food-fix-store.js";
import { announceTownCapture, hasUnreadTownCapture, resetUnreadTownCapturesForTests } from "../client-town-capture/client-town-capture-pending.js";
import type { TownCaptureInfo } from "../client-town-capture/client-town-capture.js";

const townTile = (x: number, overrides: Partial<NonNullable<Tile["town"]>> = {}): Tile => ({
  x, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED",
  town: { name: `Town${x}`, type: "FARMING", isFed: true, goldPerMinute: 1, population: 20_000, maxPopulation: 100_000, populationGrowthPerMinute: 5, populationTier: "TOWN", ...overrides }
}) as Tile;

const mount = (profileSetupRequired = false, biotaTowns?: BiotaTownStatus[], onboardingHighlightTiles: { x: number; y: number }[] = []) => {
  const host = document.createElement("div");
  const canvas = document.createElement("canvas");
  canvas.width = 800; canvas.height = 600;
  host.append(canvas); document.body.append(host);
  canvas.getBoundingClientRect = () => ({ width: 800, height: 600, left: 0, top: 0, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => ({}) });
  return { host, plates: createTownNameplates(canvas, { me: "me", authSessionReady: true, profileSetupRequired, playerColors: new Map([["me", "#e3b92b"]]), manpowerBreakdown: { biotaTowns }, onboardingHighlightTiles }) };
};
const at = (t: Tile, px: number, py: number) => ({ wx: t.x, wy: t.y, wk: `${t.x},${t.y}`, px, py, vis: "visible", t });
const project = () => ({ sx: 0, sy: 0 });

describe("createTownNameplates (2D path)", () => {
  // Six-player playtest 2026-12-31: a trained regiment was nowhere to be seen on the map.
  it("counts the regiments waiting in your town, not the ones training or away", () => {
    const { host, plates } = mount();
    const regiment = (id: string, homeX: number, status: string) => ({ id, homeX, homeY: 0, size: 100, status });
    applyRegimentsMessage({ type: "REGIMENTS", enabled: true, serverNow: 0, regiments: [regiment("a", 1, "STATIONED"), regiment("b", 1, "STATIONED"), regiment("c", 1, "TRAINING"), regiment("d", 5, "MARCHING")] }, 0);
    for (const three of [false, true]) {
      threeActive = three;
      plates.render([at(townTile(1), 100, 200), at(townTile(5), 500, 200)], { size: 40, project: (x: number) => ({ sx: 100 * x, sy: 200 }) });
      const counts = Array.from(host.querySelectorAll<HTMLElement>(".town-plate"), (el) => [el.dataset.townPlateKey, el.querySelector(".town-plate-regiments")?.textContent]);
      expect(counts).toEqual([["1,0", "2"], ["5,0", undefined]]);
    }
    threeActive = false;
    // A tap on the count opens the Regiments page, and never reaches the tile under it.
    const opened: string[] = [];
    installPanelLinks(document, (target) => opened.push(target));
    const underneath = vi.fn();
    host.addEventListener("click", underneath);
    host.querySelector<HTMLElement>(".town-plate-regiments")!.click();
    expect(opened).toEqual(["regiments"]);
    expect(underneath).not.toHaveBeenCalled();
    resetClientRegiments();
    plates.render([at(townTile(1), 100, 200)], { size: 40, project });
    expect(host.querySelector(".town-plate-regiments")).toBeNull();
  });

  it("draws a named plate with the struck-through food icon over an unfed own town", () => {
    const { host, plates } = mount();
    const unfed = townTile(1, { isFed: false, goldPerMinute: 0, populationGrowthPerMinute: 0 });
    plates.render([at(unfed, 100, 200)], { size: 40, project });
    const plate = host.querySelector<HTMLElement>(".town-plate");
    expect(plate?.querySelector(".town-plate-name")?.textContent).toBe("Town1");
    expect(plate?.querySelector('[data-status="unfed"] img')?.getAttribute("src")).toBe("/icons/resources/food-96.png");
    expect(plate?.querySelector('[data-status="unfed"] .town-plate-slash')).not.toBeNull();
    expect(plate?.querySelector(".town-plate-pop")?.textContent).toBe("20k");
    expect(plate?.style.getPropertyValue("--town-plate-owner")).toBe("#e3b92b");
    expect(plate?.getAttribute("title")).toBe("Town1: Unfed");
  });

  // First-15 playtest 2026-11-28: "unfed" showed only inside the Towns panel; owner: offer the fix on the map label too.
  it("spells out Unfed and offers the HUD's one-tap FOOD fix on an unfed town's plate", () => {
    const { host, plates } = mount();
    const unfed = townTile(1, { isFed: false, goldPerMinute: 0, populationGrowthPerMinute: 0 });
    setFoodFixLabel(undefined);
    plates.render([at(unfed, 100, 200)], { size: 40, project });
    expect(host.querySelector(".town-plate-tag")?.textContent).toBe("Unfed");
    expect(host.querySelector("[data-town-plate-fix]")).toBeNull();
    const run = vi.fn();
    setFoodFixRunner(run);
    setFoodFixLabel("Garrison grain");
    plates.render([at(unfed, 100, 200)], { size: 40, project });
    const fix = host.querySelector<HTMLButtonElement>("[data-town-plate-fix]");
    expect(fix?.textContent).toBe("Garrison grain ›");
    const mapPress = vi.fn();
    window.addEventListener("mousedown", mapPress);
    fix!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    fix!.click();
    window.removeEventListener("mousedown", mapPress);
    expect(run).toHaveBeenCalledOnce();
    expect(mapPress).not.toHaveBeenCalled();
    // On a phone a long one stays off the map (playtest 2026-12-30: it lay over two towns and a relic).
    document.body.classList.add("hud-v2-compact");
    plates.render([at(unfed, 100, 200)], { size: 40, project });
    expect(host.querySelector("[data-town-plate-fix]")?.textContent).toBe("Garrison grain ›");
    setFoodFixLabel("Build 3 Farm Plots · 900 MP");
    plates.render([at(unfed, 100, 200)], { size: 40, project });
    expect(host.querySelector("[data-town-plate-fix]")).toBeNull();
    document.body.classList.remove("hud-v2-compact");
    plates.render([at(unfed, 100, 200)], { size: 40, project });
    expect(host.querySelector("[data-town-plate-fix]")?.textContent).toBe("Build 3 Farm Plots · 900 MP ›");
    // A fed town offers nothing.
    plates.render([at(townTile(1), 100, 200)], { size: 40, project });
    expect(host.querySelector("[data-town-plate-fix]")).toBeNull();
    setFoodFixLabel(undefined);
    setFoodFixRunner(undefined);
  });

  // Review of PR #3086: cancelling touchstart/touchend makes a phone skip the click, so the fix never ran on a tap.
  it("never cancels the touch on an unfed plate's fix button, so a phone tap still clicks it", () => {
    const { host, plates } = mount();
    setFoodFixLabel("Garrison grain");
    plates.render([at(townTile(1, { isFed: false, goldPerMinute: 0, populationGrowthPerMinute: 0 }), 100, 200)], { size: 40, project });
    const fix = host.querySelector<HTMLButtonElement>("[data-town-plate-fix]")!;
    expect(fix.tabIndex).toBe(-1);
    const mapTouch = vi.fn();
    window.addEventListener("touchstart", mapTouch);
    for (const type of ["touchstart", "touchend"]) {
      const touch = new Event(type, { bubbles: true, cancelable: true });
      fix.dispatchEvent(touch);
      expect(touch.defaultPrevented).toBe(false);
    }
    window.removeEventListener("touchstart", mapTouch);
    expect(mapTouch).not.toHaveBeenCalled();
    setFoodFixLabel(undefined);
  });

  // Playtest 2026-11-21: the struck coin alone didn't tell the player their captured town was giving nothing.
  it("spells out Not garrisoned on an ungarrisoned town's plate", () => {
    const { host, plates } = mount();
    plates.render([at({ ...townTile(1), ownershipState: "FRONTIER" }, 100, 200)], { size: 40, project });
    const plate = host.querySelector<HTMLElement>(".town-plate");
    expect(plate?.querySelector('[data-status="ungarrisoned"]')).not.toBeNull();
    expect(plate?.querySelector(".town-plate-tag")?.textContent).toBe("Not garrisoned");
    plates.render([at(townTile(1), 100, 200)], { size: 40, project });
    expect(host.querySelector(".town-plate-tag")).toBeNull();
  });

  it("strikes through the biota icon on an unruly town short of biota", () => {
    const { host, plates } = mount(false, [
      { tileKey: "1,0", received: 1, needed: 3, manpowerTier: "CITY" },
      { tileKey: "2,0", received: 2, needed: 2, manpowerTier: "GREAT_CITY" }
    ]);
    plates.render([at(townTile(1, { populationTier: "METROPOLIS" }), 100, 200), at(townTile(2, { populationTier: "GREAT_CITY" }), 400, 200)], { size: 40, project });
    const [unruly, supplied] = Array.from(host.querySelectorAll<HTMLElement>(".town-plate"));
    expect(unruly?.querySelector('[data-status="unruly"] img')?.getAttribute("src")).toBe("/icons/resources/luxury-biota-96.png");
    expect(unruly?.querySelector('[data-status="unruly"] .town-plate-slash')).not.toBeNull();
    expect(unruly?.getAttribute("title")).toContain("Unruly");
    expect(supplied?.querySelector(".town-plate-badge")).toBeNull();
  });

  it("keeps plates up when zoomed far out, like Civ banners, so calm towns stay marked", () => {
    const { host, plates } = mount();
    plates.render([at(townTile(1), 100, 200), at({ ...townTile(9), ownerId: "rival" } as Tile, 400, 200)], { size: 10, project });
    expect(Array.from(host.querySelectorAll(".town-plate-name")).map((el) => el.textContent).sort()).toEqual(["Town1", "Town9"]);
  });

  it("draws a plate over a neutral town, in the plain edge colour with no owner line", () => {
    const { host, plates } = mount();
    const { ownerId: _owner, ownershipState: _state, ...neutral } = townTile(1, { name: "Thornwick" });
    plates.render([at(neutral as Tile, 100, 200)], { size: 40, project });
    const plate = host.querySelector<HTMLElement>(".town-plate");
    expect(plate?.querySelector(".town-plate-name")?.textContent).toBe("Thornwick");
    expect(plate?.classList.contains("town-plate-neutral")).toBe(true);
    expect(plate?.classList.contains("town-plate-own")).toBe(false);
    expect(plate?.querySelector(".town-plate-badge, .town-plate-pop")).toBeNull();
    expect(plate?.style.getPropertyValue("--town-plate-owner")).toBe("#5a4828");
  });

  it("keeps only the higher-ranked plate when two would overlap, and removes plates that leave view", () => {
    const { host, plates } = mount();
    const calm = townTile(1), unfed = townTile(2, { isFed: false, goldPerMinute: 0, populationGrowthPerMinute: 0 });
    plates.render([at(calm, 100, 200), at(unfed, 110, 200)], { size: 40, project });
    expect(Array.from(host.querySelectorAll(".town-plate-name")).map((el) => el.textContent)).toEqual(["Town2"]);
    plates.render([], { size: 40, project });
    expect(host.querySelectorAll(".town-plate")).toHaveLength(0);
  });

  it("escapes town names instead of injecting them as HTML", () => {
    const { host, plates } = mount();
    plates.render([at(townTile(1, { name: "<img src=x>" }), 100, 200)], { size: 40, project });
    expect(host.querySelector(".town-plate img")).toBeNull();
    expect(host.querySelector(".town-plate-name")?.textContent).toBe("<img src=x>");
  });

  it("hides plates during profile setup, like the AFC layer", () => {
    const { host, plates } = mount(true);
    plates.render([at(townTile(1), 100, 200)], { size: 40, project });
    expect(host.querySelectorAll(".town-plate")).toHaveLength(0);
  });

  it("sits just above the 2D tile and moves by transform, so panning never dirties layout", () => {
    const { host, plates } = mount();
    plates.render([at(townTile(1), 100, 200)], { size: 8, project });
    const plate = host.querySelector<HTMLElement>(".town-plate");
    // Tile centre x 104; the plate's bottom is 4px above the tile's top edge (y 200).
    expect(plate?.style.transform).toBe("translate3d(104px, 196px, 0) translate(-50%, -100%) scale(1.000)");
    expect(plate?.style.left).toBe("");
  });

  it("breaks rank ties by tile key, so two overlapping equal plates don't swap while panning", () => {
    const { host, plates } = mount();
    const a = townTile(1), b = townTile(2);
    plates.render([at(b, 110, 200), at(a, 100, 200)], { size: 40, project });
    plates.render([at(a, 100, 200), at(b, 110, 200)], { size: 40, project });
    expect(Array.from(host.querySelectorAll(".town-plate-name")).map((el) => el.textContent)).toEqual(["Town1"]);
  });

  it("lets two short plates sit closer than two long ones", () => {
    const { host, plates } = mount();
    const short = (x: number) => ({ ...townTile(x, { name: "Ux" }), ownerId: "rival" }) as Tile;
    plates.render([at(short(1), 100, 200), at(short(2), 170, 200)], { size: 40, project });
    expect(host.querySelectorAll(".town-plate")).toHaveLength(2);
    const long = (x: number) => ({ ...townTile(x, { name: "Harrowgate Reach" }), ownerId: "rival" }) as Tile;
    plates.render([at(long(1), 100, 200), at(long(2), 170, 200)], { size: 40, project });
    expect(host.querySelectorAll(".town-plate")).toHaveLength(1);
  });

  it("grows the plate as the 2D tiles grow, like Civ banners", () => {
    const { host, plates } = mount();
    plates.render([at(townTile(1), 100, 200)], { size: 192, project });
    expect(host.querySelector<HTMLElement>(".town-plate")?.style.transform).toMatch(/scale\(1\.600\)$/);
  });
});

describe("paused growth", () => {
  it("shows a nearby-war town with a fire bubble and its population marked paused", () => {
    const { host, plates } = mount();
    plates.render([at(townTile(1, { nearbyWarPausedUntil: Date.now() + 60_000 }), 100, 200)], { size: 40, project });
    const badge = host.querySelector('[data-status="war"]');
    expect(badge?.querySelector("img")?.getAttribute("src")).toBe("/icons/simple/town-war.svg");
    expect(badge?.querySelector(".town-plate-slash")).toBeNull();
    expect(host.querySelector('.town-plate-pop[data-growth="paused"] .town-plate-growth')).not.toBeNull();
    expect(host.querySelector(".town-plate")?.getAttribute("title")).toBe("Town1: Nearby war: growth paused");
  });

  it("marks a growing town's population with the growth arrow, and a captured town with the raised fist", () => {
    const { host, plates } = mount();
    const captured = townTile(2, { captureShockUntil: Date.now() + 60_000 });
    plates.render([at(townTile(1), 100, 200), at(captured, 500, 200)], { size: 40, project });
    expect(host.querySelectorAll('.town-plate-pop[data-growth="growing"]')).toHaveLength(1);
    expect(host.querySelector('[data-status="captured"] img')?.getAttribute("src")).toBe("/icons/simple/town-captured-fist.svg");
    expect(host.querySelectorAll('.town-plate-pop[data-growth="paused"]')).toHaveLength(1);
  });
});

describe("createTownNameplates (true-3D path)", () => {
  it("sits on the town tile's projected back edge and scales with the tile, not with the raw zoom", () => {
    threeActive = true;
    try {
      const { host, plates } = mount();
      // Camera projection: each world tile is 200 screen px wide, independent of the zoom value passed in.
      const project3d = (x: number, y: number) => ({ sx: 300 + x * 200, sy: 400 + y * 120 });
      plates.render([at(townTile(1), 0, 0)], { size: 160, project: project3d });
      // Tile centre (500, 400), 120px deep: back edge at y 340, plate bottom 4px above it.
      // The old lift (1.5 × zoom = 240px) put it at y 160, deep in the tile behind.
      expect(host.querySelector<HTMLElement>(".town-plate")?.style.transform).toBe("translate3d(500px, 336px, 0) translate(-50%, -100%) scale(1.600)");
    } finally {
      threeActive = false;
    }
  });

  it("draws a neutral town's plate on the 3D map too, on its projected back edge", () => {
    threeActive = true;
    try {
      const { host, plates } = mount();
      const { ownerId: _owner, ...neutral } = townTile(1, { name: "Thornwick" });
      const project3d = (x: number, y: number) => ({ sx: 300 + x * 200, sy: 400 + y * 120 });
      plates.render([at(neutral as Tile, 0, 0)], { size: 160, project: project3d });
      const plate = host.querySelector<HTMLElement>(".town-plate.town-plate-neutral");
      expect(plate?.querySelector(".town-plate-name")?.textContent).toBe("Thornwick");
      expect(plate?.style.transform).toContain("translate3d(500px, 336px, 0)");
    } finally {
      threeActive = false;
    }
  });

  it("finds the back edge whichever way world y runs on screen", () => {
    threeActive = true;
    try {
      const { host, plates } = mount();
      const flipped = (x: number, y: number) => ({ sx: 300 + x * 200, sy: 400 - y * 120 });
      plates.render([at(townTile(1), 0, 0)], { size: 160, project: flipped });
      expect(host.querySelector<HTMLElement>(".town-plate")?.style.transform).toContain("translate3d(500px, 336px, 0)");
    } finally {
      threeActive = false;
    }
  });
});

describe("placeNameplates", () => {
  const plate = (rank: number) => ({ name: "Ux", ownerId: "me", own: true, rank });
  it("treats plates as growing upward from their bottom when their scales differ", () => {
    // A big near plate (1.6x) and a small far one (1x) stacked: the big one spans 51.2px up from its bottom.
    const near = { key: "a", plate: plate(2), x: 100, y: 300, scale: 1.6 };
    const above = { key: "b", plate: plate(1), x: 100, y: 255, scale: 1 };
    expect(placeNameplates([near, above]).map((p) => p.key)).toEqual(["a"]);
    const clear = { key: "c", plate: plate(1), x: 100, y: 245, scale: 1 };
    expect(placeNameplates([near, clear]).map((p) => p.key)).toEqual(["a", "c"]);
  });
});

// Owner, 2026-12-04: a capture after the first leaves a "!" on the town's plate, in both renderers, instead of a card.
describe("unread capture mark", () => {
  const laterCapture = (x: number): void => {
    resetUnreadTownCapturesForTests();
    const storage = { getItem: () => "1", setItem: () => {} };
    announceTownCapture({ x, y: 0, townName: `Town${x}`, onJumpToTown: () => {} } as unknown as TownCaptureInfo, { show: vi.fn(), storage });
  };

  for (const three of [false, true]) {
    it(`shows a tappable report mark, not the fist, that opens the capture card (${three ? "3D" : "2D"})`, () => {
      threeActive = three;
      showCaptureCard.mockClear();
      laterCapture(7);
      const { host, plates } = mount();
      const town = townTile(7);
      const project3d = (x: number, y: number) => ({ sx: 100 + x * 10, sy: 300 + y * 10 });
      plates.render([at(town, 100, 200)], { size: 40, project: three ? project3d : project });
      const mark = host.querySelector<HTMLButtonElement>("[data-town-plate-capture]");
      expect(mark?.classList.contains("town-plate-capture-mark")).toBe(true);
      expect(mark?.querySelector("img")?.getAttribute("src")).toBe("/icons/simple/town-capture-report.svg");
      expect(host.querySelector('img[src="/icons/simple/town-captured-fist.svg"]')).toBeNull();
      expect(mark?.title).toBe("Capture report");
      mark!.click();
      expect(showCaptureCard).toHaveBeenCalledWith(expect.objectContaining({ townName: "Town7" }));
      expect(hasUnreadTownCapture("7,0")).toBe(false);
      plates.render([at(town, 100, 200)], { size: 40, project: three ? project3d : project });
      expect(host.querySelector("[data-town-plate-capture]")).toBeNull();
      threeActive = false;
    });
  }

  // UI review: one town carries one signal, not an amber tag beside an amber mark.
  it("makes an ungarrisoned town's Not garrisoned tag the button, with no second mark", () => {
    laterCapture(9);
    showCaptureCard.mockClear();
    const { host, plates } = mount();
    const ungarrisoned = { ...townTile(9, { goldPerMinute: 0 }), ownershipState: "FRONTIER" } as Tile;
    plates.render([at(ungarrisoned, 100, 200)], { size: 40, project });
    const marks = host.querySelectorAll<HTMLButtonElement>("[data-town-plate-capture]");
    expect(marks).toHaveLength(1);
    expect(marks[0]!.classList.contains("town-plate-capture-tag")).toBe(true);
    expect(marks[0]!.textContent).toBe("Not garrisoned ›");
    marks[0]!.click();
    expect(showCaptureCard).toHaveBeenCalledOnce();
  });

  // Owner, 2026-12-06: the fist means "recently captured: growth paused", never "see what the capture gave you".
  it("keeps a recently-captured town's fist as its status badge and adds the report mark beside it", () => {
    laterCapture(10);
    const { host, plates } = mount();
    plates.render([at(townTile(10, { captureShockUntil: Date.now() + 60_000 }), 100, 200)], { size: 40, project });
    const marks = host.querySelectorAll<HTMLButtonElement>("[data-town-plate-capture]");
    expect(marks).toHaveLength(1);
    expect(marks[0]!.classList.contains("town-plate-capture-mark")).toBe(true);
    expect(marks[0]!.querySelector("img")?.getAttribute("src")).toBe("/icons/simple/town-capture-report.svg");
    const fist = host.querySelector('span.town-plate-badge[data-status="captured"]');
    expect(fist?.querySelector("img")?.getAttribute("src")).toBe("/icons/simple/town-captured-fist.svg");
    expect(fist?.closest("[data-town-plate-capture]")).toBeNull();
  });

  it("drops the mark when the town is no longer yours", () => {
    laterCapture(8);
    const { host, plates } = mount();
    plates.render([at(townTile(8), 100, 200)], { size: 40, project });
    expect(host.querySelector("[data-town-plate-capture]")).not.toBeNull();
    plates.render([at({ ...townTile(8), ownerId: "rival" } as Tile, 100, 200)], { size: 40, project });
    expect(host.querySelector("[data-town-plate-capture]")).toBeNull();
    expect(hasUnreadTownCapture("8,0")).toBe(false);
  });
});

// Regression (fast playtest runs 5 and 6, pt-grandparent): "Tap the marked plot" -- under the town's own name.
describe("a plate over a tile the guide marks", () => {
  const plot = (x: number): Tile => ({ x, y: 1, terrain: "LAND" }) as Tile;
  it("steps aside, and only then", () => {
    const marked = mount(false, undefined, [{ x: 7, y: 1 }]);
    marked.plates.render([at(townTile(1), 100, 200), at(plot(7), 100, 160)], { size: 40, project });
    expect(marked.host.querySelector(".town-plate")?.classList.contains("town-plate-aside")).toBe(true);
    marked.plates.render([at(townTile(1), 100, 200), at(plot(7), 100, 260)], { size: 40, project });
    expect(marked.host.querySelector(".town-plate")?.classList.contains("town-plate-aside")).toBe(false);
  });
  // Regression (fast playtest run 14, pt-warlord): "Beaten back" faded behind the plate of the town beside the fight.
  it("steps aside for the result of a fight beside it", () => {
    const fight = mount(false, undefined, []);
    const draw = (): boolean => {
      fight.plates.render([at(townTile(1), 100, 200), at(plot(7), 130, 200)], { size: 40, project });
      return Boolean(fight.host.querySelector(".town-plate")?.classList.contains("town-plate-aside"));
    };
    expect(draw()).toBe(false);
    showActionMarker(7, 1, "Beaten back · -60 MP", 1_000);
    expect(draw()).toBe(false); // still held back by the notice gate
    liveActionMarkers(1_000, false);
    expect(draw()).toBe(true);
    resetActionMarkers();
    expect(draw()).toBe(false);
  });
  // Review of PR 3437: every label was taken for a 120px one, so a long one's end stayed under the plate.
  it("clears as much as the label takes", () => {
    const long = markerLabelBox("Attack not sent · launch tile under attack");
    expect(long.halfWidth).toBe(115);
    expect(long.halfHeight).toBeGreaterThan(markerLabelBox("Lost").halfHeight);
    expect(markerLabelBox("Town won", true).halfWidth).toBeGreaterThan(markerLabelBox("Town won").halfWidth);
  });
  it("stays when the mark is its own town", () => {
    const own = mount(false, undefined, [{ x: 1, y: 0 }]);
    own.plates.render([at(townTile(1), 100, 200)], { size: 40, project });
    expect(own.host.querySelector(".town-plate")?.classList.contains("town-plate-aside")).toBe(false);
  });
});
