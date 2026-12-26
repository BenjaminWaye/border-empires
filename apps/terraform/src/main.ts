import "./ui/style.css";
import { playRivals } from "./rules/ai.js";
import { projectOf, RULES, traitOf } from "./rules/content.js";
import { act, check, coastBonus, endDay, land, landRivals, reachOf } from "./rules/engine.js";
import { standings } from "./rules/score.js";
import type { Action, Game, GameEvent, Hex } from "./rules/types.js";
import { canLand, newGame } from "./rules/worldgen.js";
import { keepAcrossReloads, load, save } from "./save.js";
import { h } from "./ui/dom.js";
import { hexSheet, landingSheet } from "./ui/hexSheet.js";
import { hintFor, navBar, topBar, type Panel } from "./ui/hud.js";
import { planetPanel, projectsPanel, scoresPanel, type PanelDeps } from "./ui/panels.js";
import { endScreen, morningReport } from "./ui/report.js";
import { startScreen } from "./ui/start.js";
import { centreOf, HEX, mapDepth, mapWidth } from "./view/layout.js";
import type { Marker } from "./view/markers.js";
import { createStage, type Afc } from "./view/stage.js";

type Mode = "start" | "landing" | "falling" | "day" | "night" | "report" | "over";

const canvas = document.querySelector<HTMLCanvasElement>("#world");
const ui = document.querySelector<HTMLElement>("#ui");
if (!canvas || !ui) throw new Error("The page is missing its canvas");

const seedNow = (): number => { const forced = new URLSearchParams(location.search).get("seed"); return forced ? Number(forced) : Math.floor(Math.random() * 1e9); };
let game: Game = newGame(seedNow(), "builders");
let mode: Mode = "start";
let selected = -1;
let panel: Panel | undefined;
let bid = 0;
/** A project waiting for the player to choose its hex or basin. */
let placing: string | undefined;
let pouring: string | undefined;
let message = "";
let shown: Hex[] = [];
let climate = { temperature: 0, oxygen: 0, oceans: 0 };
const bornAt = new Map<number, number>();
const landsAt = new Map<number, number>();
let timers: number[] = [];
let finishNight: (() => void) | undefined;

const stage = createStage(canvas, game.grid, (hex) => tapped(hex));
const colors = (): string[] => game.houses.map((house) => traitOf(house.traitId).color);
const copyHexes = (): Hex[] => game.hexes.map((hex) => ({ ...hex }));
const later = (at: number, run: () => void): void => { timers.push(window.setTimeout(run, Math.max(0, at - performance.now()))); };
const lookAt = (hex: number, zoom?: number): void => { const at = centreOf(game.grid, hex); stage.rig.flyTo(at.x, at.z, zoom); };
const readClimate = (): void => { climate = { temperature: game.meters.temperature / game.goals.temperature, oxygen: game.meters.oxygen / game.goals.oxygen, oceans: game.meters.oceans / game.goals.oceans }; };

const markersNow = (): Marker[] => {
  const list: Marker[] = [];
  shown.forEach((hex, i) => { if (hex.bonus && hex.terrain === "land" && hex.owner < 0) list.push({ hex: i, icon: hex.bonus.kind }); });
  for (const basin of game.basins) { const at = basin.hexes[0]; if (at !== undefined) list.push({ hex: at, label: basin.name, color: "#bfeeff", lift: 1 }); }
  for (const house of game.houses) if (house.afc >= 0 && house.id > 0 && performance.now() >= (landsAt.get(house.id) ?? 0)) list.push({ hex: house.afc, label: house.name.replace("House ", ""), color: traitOf(house.traitId).color, lift: 2 });
  for (const order of game.pending.sealed) if (order.house === 0) list.push({ hex: order.hex, label: `Sealed, ${order.bid}`, color: "#ffffff", lift: 0.8 });
  return list;
};

const allowedNow = (): Set<number> | undefined => {
  if (mode === "landing") return new Set(game.hexes.map((_, i) => i).filter((i) => canLand(game, i)));
  if (placing) { const project = placing; return new Set([...reachOf(game, 0), ...game.hexes.map((_, i) => i).filter((i) => game.hexes[i]?.owner === 0)].filter((hex) => check(game, 0, { type: "play", project, hex }).ok)); }
  return undefined;
};

const drawWorld = (instant = false): void => {
  const afcs: Afc[] = game.houses.filter((house) => house.afc >= 0).map((house) => ({ hex: house.afc, color: traitOf(house.traitId).color, modules: house.modules, landsAt: landsAt.get(house.id) ?? 0 }));
  const doomed = game.basins.flatMap((basin) => basin.hexes.slice(basin.filled).filter((_, i) => i < RULES.hexesPerPour)).filter((hex) => shown[hex]?.terrain === "land");
  stage.show(shown, colors(), climate, afcs, { reach: mode === "day" ? new Set([...reachOf(game, 0)].filter((hex) => shown[hex]?.terrain !== "ocean")) : undefined, allowed: allowedNow(), selected, doomed, markers: mode === "start" ? [] : markersNow() }, bornAt, instant);
};

const closeAll = (): void => { selected = -1; panel = undefined; placing = undefined; pouring = undefined; bid = 0; draw(); };
const openPanel = (next: Panel): void => { closeAll(); panel = next; drawUi(); };

const order = (action: Action): void => {
  const verdict = check(game, 0, action);
  if (!verdict.ok) { message = verdict.reason; drawUi(); return; }
  const house = game.houses[0];
  const hex = "hex" in action ? action.hex : undefined;
  const bonus = hex === undefined ? undefined : game.hexes[hex]?.bonus;
  const coast = hex === undefined || !house || action.type === "claim" ? 0 : coastBonus(game, house, hex);
  act(game, 0, action);
  message = action.type === "warm" ? "Ordered. The planet warms tonight." : action.type === "pour" || pouring ? "Ordered. The water falls tonight." : verdict.sealed ? "Order sealed. It is settled tonight." : "";
  const stay = action.type === "keep" || action.type === "warm" || (action.type === "pour" && !pouring);
  const keepOpen = stay ? panel : undefined;
  if (hex !== undefined && house && !verdict.sealed) {
    const touchdown = stage.deliver(house.afc, hex, performance.now());
    bornAt.set(hex, touchdown);
    if (bonus) stage.float(hex, bonus.kind === "project" ? "+1 project" : `+${bonus.amount} ${bonus.kind}`, "#fff2c4", performance.now());
    if (coast) stage.float(hex, `+${coast} coins`, "#bfeeff", performance.now() + 500);
    stage.pulse(hex, traitOf(house.traitId).color, touchdown);
  }
  if (action.type === "play" && projectOf(action.project).kind === "module" && house) { lookAt(house.afc, 13); stage.pulse(house.afc, "#7fe8ff", performance.now() + 300); }
  shown = copyHexes();
  save(game);
  closeAll();
  panel = keepOpen;
  drawUi();
};

const night = (): void => {
  closeAll();
  mode = "night";
  const rankBefore = standings(game).findIndex((entry) => entry.house.id === 0) + 1;
  const rivals = playRivals(game);
  const events = endDay(game);
  // The game is already in tomorrow; what follows only shows how it got there.
  save(game.phase === "day" ? game : undefined);
  const start = performance.now() + 400;
  const put = (event: Extract<GameEvent, { type: "placed" }>, at: number): void => later(at, () => {
    const hex = shown[event.hex];
    if (!hex || hex.terrain !== "land") return;
    hex.owner = event.house;
    hex.bonus = undefined;
    if (event.placement !== "claim") hex.piece = event.placement === "building" ? { kind: "building", project: event.project ?? "" } : { kind: event.placement };
    bornAt.set(event.hex, performance.now());
    stage.pulse(event.hex, colors()[event.house] ?? "#fff", performance.now());
    drawWorld();
  });
  const placed = [...rivals, ...events].filter((event): event is Extract<GameEvent, { type: "placed" }> => event.type === "placed");
  let last = start;
  placed.forEach((event, i) => { const touch = stage.deliver(game.houses[event.house]?.afc ?? event.hex, event.hex, start + i * Math.min(140, 3200 / placed.length)); last = Math.max(last, touch); put(event, touch); });
  message = "Rival Houses are building";
  drawUi();
  const mine = game.houses[0]?.afc ?? 0;
  lookAt(mine, 32);

  const planetAt = last + 700;
  later(planetAt, () => { message = "The planet changes"; readClimate(); drawWorld(); drawUi(); });
  const floods = events.filter((event): event is Extract<GameEvent, { type: "flooded" }> => event.type === "flooded");
  const wet = floods.find((event) => event.owner === 0) ?? floods[0];
  if (wet) later(planetAt, () => lookAt(wet.hex, 24));
  floods.forEach((event, i) => {
    const at = planetAt + 500 + i * 130;
    stage.waterfall(event.hex, at);
    later(at + 550, () => { const hex = shown[event.hex]; if (hex) Object.assign(hex, { terrain: "ocean", owner: -1, piece: undefined, bonus: undefined }); drawWorld(); });
  });
  const end = planetAt + 1900 + floods.length * 130;
  finishNight = () => {
    finishNight = undefined;
    timers.forEach((id) => clearTimeout(id));
    timers = [];
    stage.skipEffects();
    shown = copyHexes();
    readClimate();
    message = "";
    mode = game.phase === "over" ? "over" : "report";
    report = game.phase === "over" ? endScreen(game, restart) : morningReport(game, events, rankBefore, () => { report = undefined; mode = "day"; lookAt(mine, 24); draw(); });
    lookAt(mine, 30);
    draw();
  };
  later(end, () => finishNight?.());
};
let report: HTMLElement | undefined;

const restart = (): void => { save(undefined); report = undefined; mode = "start"; game = newGame(seedNow(), "builders"); reset(); };
const reset = (): void => {
  bornAt.clear();
  landsAt.clear();
  shown = copyHexes();
  readClimate();
  drawWorld(true);
  draw();
};

const landHere = (hex: number): void => {
  land(game, 0, hex);
  mode = "falling";
  selected = -1;
  const down = stage.dropAfc(hex, performance.now() + 500);
  landsAt.set(0, down);
  shown = copyHexes();
  lookAt(hex, 13);
  message = "Your AFC is coming down";
  draw();
  later(down + 200, () => {
    landRivals(game);
    shown = copyHexes();
    message = "Seven rivals have landed";
    game.houses.filter((house) => house.id > 0).forEach((house, i) => { const at = performance.now() + 700 + i * 260; landsAt.set(house.id, at); stage.pulse(house.afc, traitOf(house.traitId).color, at); });
    lookAt(hex, 40);
    draw();
    later(performance.now() + 3400, () => { mode = "day"; message = ""; save(game); lookAt(hex, 21); draw(); });
  });
};

function tapped(hex: number): void {
  if (mode === "landing" || mode === "day") {
    const project = placing;
    const again = selected === hex;
    selected = again ? -1 : hex;
    panel = undefined;
    pouring = undefined;
    bid = 0;
    placing = project;
    message = "";
    if (!again) lookAt(hex);
    draw();
  } else if (mode === "night") finishNight?.();
}

const deps = (): PanelDeps => ({
  game,
  order,
  close: closeAll,
  pickHexFor: (project) => { closeAll(); placing = project; message = `Choose a hex for the ${projectOf(project).name.toLowerCase()}`; draw(); },
  pickBasinFor: (project) => { closeAll(); pouring = project; drawUi(); },
  lookAt: (hex) => lookAt(hex, 20)
});

const openSheet = (): HTMLElement | undefined => {
  if (report) return report;
  if (selected >= 0 && mode === "landing") { const hex = selected; return landingSheet(game, hex, canLand(game, hex), () => landHere(hex), closeAll); }
  if (mode !== "day") return undefined;
  if (selected >= 0) return hexSheet({ game, hex: selected, bid, setBid: (next) => { bid = next; drawUi(); }, order, close: closeAll, only: placing });
  if (pouring) return planetPanel(deps(), pouring);
  if (panel === "projects") return projectsPanel(deps());
  if (panel === "planet") return planetPanel(deps(), undefined);
  if (panel === "scores") return scoresPanel(deps());
  return undefined;
};

function drawUi(): void {
  if (!ui) return;
  if (mode === "start") {
    const saved = load();
    stage.rig.setCovered(0);
    ui.replaceChildren(startScreen(saved ? { day: saved.day, go: () => { game = saved; mode = "day"; reset(); lookAt(game.houses[0]?.afc ?? 0, 22); } } : undefined, (trait) => { game = newGame(seedNow(), trait); mode = "landing"; message = ""; reset(); stage.rig.flyTo(mapWidth(game.grid) / 2, mapDepth(game.grid) / 2, 36); }));
    return;
  }
  const scroll = ui.querySelector(".sheet")?.scrollTop ?? 0;
  const open = openSheet();
  const say = mode === "landing" && selected < 0 ? "Choose where your AFC lands. It needs a marked hex." : message || (mode === "day" && !open ? hintFor(game) : undefined);
  const low = h("div", { class: "low" },
    say !== undefined && say !== "" && h("p", { class: "say" }, say),
    open,
    mode === "night" && h("button", { onclick: () => finishNight?.() }, "Skip to morning"),
    placing !== undefined && selected < 0 && h("button", { onclick: closeAll }, "Cancel"),
    mode === "day" && !open && placing === undefined && navBar(game, openPanel, night));
  ui.replaceChildren(mode === "day" || mode === "night" || mode === "report" ? topBar(game, (next) => { if (mode === "day") openPanel(next); }) : h("div", {}), low);
  if (open) open.scrollTop = scroll;
  const top = ui.querySelector<HTMLElement>(".top")?.offsetHeight ?? 0;
  stage.rig.setCovered((open ? open.offsetHeight : 60) - top);
}
function draw(): void { drawWorld(); drawUi(); }

addEventListener("keydown", (event) => { if (event.key === "Escape" && mode === "day") closeAll(); });
keepAcrossReloads(() => (game.phase === "day" ? game : undefined));
stage.rig.jumpTo(mapWidth(game.grid) / 2, mapDepth(game.grid) / 2 + HEX, 34);
reset();
