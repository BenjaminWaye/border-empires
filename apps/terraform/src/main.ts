import "./ui/style.css";
import { playRivals } from "./rules/ai.js";
import { endDayInTheOpen } from "./rules/intents.js";
import { projectOf, RULES, traitOf } from "./rules/content.js";
import { fairBid, act, check, coastBonus, land, landRivals, reachOf, roomAt, withdraw } from "./rules/engine.js";
import { placeIn, scoreOf } from "./rules/score.js";
import type { Action, Game, GameEvent, Hex } from "./rules/types.js";
import { bestSite, canLand, goodSites, newGame } from "./rules/worldgen.js";
import { stepsOrdered } from "./rules/threat.js";
import { breakthroughOf, breakthroughsFor } from "./rules/visions.js";
import { betterLegacy, breakthroughPanel, legacyPanel, planetCard } from "./ui/visionPanels.js";
import { addRecord, readRecords, todaysSeed } from "./records.js";
import { keepAcrossReloads, load, save } from "./save.js";
import { createSound } from "./sound.js";
import { count, disarm, h, icon, withArticle, coveredBy } from "./ui/dom.js";
import { finale } from "./ui/finale.js";
import { hangUp, keepsake } from "./ui/keepsake.js";
import { headlinesOf, secondLook, strikeNews } from "./ui/headlines.js";
import { bidRoom, hexSheet, landingSheet } from "./ui/hexSheet.js";
import { hintFor, choiceOffer, undoButton, navBar, topBar, type Panel, watchOffer } from "./ui/hud.js";
import { createCardArt } from "./view/cardArt.js";
import { createGarden, freePlanet, type Garden } from "./garden.js";
import { bestSpot, marksFor, sitesFor } from "./ui/mapMarks.js";
import type { Landmark } from "./view/landmarks.js";
import { placesOf } from "./rules/places.js";
import { celebrate, flourish } from "./ui/flourish.js";
import { advicePanel, ideaHexes } from "./ui/advice.js";
import { coinsPanel, planetPanel, projectsPanel, scoresPanel, watchPanel, wonderPanel, type PanelDeps } from "./ui/panels.js";
import { ordinal, linesOf, morningReport, surgeNews } from "./ui/report.js";
import { startScreen } from "./ui/start.js";
import { centreOf, framing, HEX, inView, mapDepth, mapWidth } from "./view/layout.js";
import type { Marker } from "./view/markers.js";
import { createStage, type Afc } from "./view/stage.js";
import { LIFE, settlesAt } from "./ui/life.js";
import { applyChange, changesOf, showPour } from "./ui/night.js";
import { wetTonight } from "./rules/ground.js";
import { parade } from "./ui/parade.js";
import { bookPanel, stampPlaces } from "./ui/book.js";

type Mode = "alive" | "garden" | "start" | "landing" | "falling" | "day" | "night" | "report" | "over";

const canvas = document.querySelector<HTMLCanvasElement>("#world");
const ui = document.querySelector<HTMLElement>("#ui");
if (!canvas || !ui) throw new Error("The page is missing its canvas");

const seedNow = (): number => { const forced = new URLSearchParams(location.search).get("seed"); return forced ? Number(forced) : Math.floor(Math.random() * 1e9); };
let game: Game = newGame(seedNow(), "builders");
let mode: Mode = "start";
let selected = -1;
let panel: Panel | undefined;
/** The player's own bid, or undefined to follow the going rate. */
let bid: number | undefined;
/** A project waiting for the player to choose its hex or basin. */
let placing: string | undefined;
let pouring: string | undefined;
/** Hexes a panel is pointing at. While it is set the panel stands aside, so the map can be seen. */
let spot: { readonly hexes: readonly number[]; readonly label: string } | undefined;
let message = "";
let shown: Hex[] = [];
let climate = { temperature: 0, oxygen: 0, oceans: 0 };
const bornAt = new Map<number, number>();
const landsAt = new Map<number, number>();
let timers: number[] = [];
const sound = createSound();
/** The bar as it stood when the day ended, so the night keeps its surprises. */
let nightBar: HTMLElement | undefined;
let touring = false;
/** Shows what a forest or a city would score on every hex in reach. */
const art = createCardArt();
let scouting: "forest" | "city" | "reef" | undefined;
const scout = (): void => { scouting = scouting === undefined ? "forest" : scouting === "forest" ? "city" : scouting === "city" && game.hexes.some((_, hex) => roomAt(game, 0, hex, "reef")) ? "reef" : undefined; message = !scouting ? "" : markersNow().length ? `Points for a ${scouting} on each hex` : `Nowhere in reach for a ${scouting}${scouting === "forest" && game.day >= RULES.colony.from ? ". Tap again to see where a city could go, even far away" : ""}`; sound.play("tap"); draw(); if (scouting && scouting !== "forest") { const best = bestSpot(game, scouting); if (best !== undefined) lookAt(best); } };
/** The day as it was before each order that can still be taken back, newest last. */
/** What the player did to rivals today, so the morning can say how it landed. */
let dayEvents: readonly GameEvent[] = [];
let undo: { readonly before: Game; readonly hex: number | undefined }[] = [];
const takeLast = (): void => {
  const last = undo.pop();
  if (!last) return;
  game = last.before;
  if (last.hex !== undefined) bornAt.delete(last.hex);
  timers.forEach((id) => clearTimeout(id));
  timers = [];
  stage.skipEffects();
  shown = copyHexes();
  message = "Taken back";
  spot = undefined;
  returnTo = undefined;
  save(game);
  selected = -1;
  draw();
};
let finishNight: (() => void) | undefined;

const stage = createStage(canvas, game.grid, (hex) => tapped(hex));
const colors = (): string[] => game.houses.map((house) => traitOf(house.traitId).color);
const copyHexes = (): Hex[] => game.hexes.map((hex) => ({ ...hex }));
const later = (at: number, run: () => void): void => { timers.push(window.setTimeout(run, Math.max(0, at - performance.now()))); };
const lookAt = (hex: number, zoom?: number): void => { const at = centreOf(game.grid, hex); stage.rig.flyTo(at.x, at.z, zoom); };
const readClimate = (): void => {
  climate = { temperature: game.meters.temperature / game.goals.temperature, oxygen: game.meters.oxygen / game.goals.oxygen, oceans: game.meters.oceans / game.goals.oceans };
  sound.climate(climate.oxygen * 0.7 + climate.temperature * 0.3, climate.oceans);
};

const markersNow = (): Marker[] => marksFor({ game, shown, day: mode === "day", spot, scouting, placing, allowed: () => allowedNow() ?? new Set(), landsAt, ideas: panel === "ideas" && mode === "day" ? ideaHexes(game) : [], names: mode === "alive" || mode === "garden" || touring || fresh !== undefined ? placesShown().filter(({ mine, hex }) => mine && (fresh === undefined || mode !== "day" || hex === fresh)) : [] });

/** The hex of a place made just now, whose name is shown until the next tap. */
let fresh: number | undefined;
const placesShown = (): Landmark[] => (mode === "alive" && message === "Day 1" ? [] : game.houses.flatMap((house) => placesOf(game, house).map(({ kind, hex, name, great }) => ({ hex, name, great, id: kind.id, color: traitOf(house.traitId).color, mine: house.id === 0 }))));
const allowedNow = (): Set<number> | undefined => {
  if (mode === "landing") return new Set(game.hexes.map((_, i) => i).filter((i) => canLand(game, i)));
  if (placing) { const project = placing; return new Set([...reachOf(game, 0), ...game.hexes.map((_, i) => i).filter((i) => game.hexes[i]?.owner === 0)].filter((hex) => check(game, 0, { type: "play", project, hex }).ok)); }
  return undefined;
};

const drawWorld = (instant = false): void => {
  const afcs: Afc[] = game.houses.filter((house) => house.afc >= 0).map((house) => ({ hex: house.afc, color: traitOf(house.traitId).color, modules: house.modules, owner: house.id, life: house.played.map(({ id }) => id), landsAt: landsAt.get(house.id) ?? 0 }));
  const doomed = game.basins.flatMap((basin) => basin.hexes.slice(basin.filled).filter((_, i) => i < RULES.hexesPerPour * RULES.poursPerNight)).filter((hex) => shown[hex]?.terrain === "land");
  stage.show(shown, colors(), climate, afcs, { places: placesShown(), reach: mode === "day" ? new Set([...reachOf(game, 0)].filter((hex) => shown[hex]?.terrain !== "ocean")) : undefined, allowed: mode === "landing" ? goodSites(game) : allowedNow(), glow: mode === "landing" ? "#b6f27a" : undefined, selected, doomed, wet: mode === "day" ? wetTonight(game) : [], markers: mode === "start" ? [] : markersNow() }, bornAt, instant);
};

const pointAt = (hexes: readonly number[], label: string): void => {
  returnTo ??= stage.rig.view();
  const first = hexes[0];
  if (first === undefined) return;
  spot = { hexes, label };
  lookAt(first, 20);
  for (const hex of hexes) stage.pulse(hex, "#fff2c4", performance.now() + 300);
  draw();
};
/** Where the map was before a panel or a new creature moved it. */
let returnTo: { readonly x: number; readonly z: number; readonly zoom: number } | undefined;
const stopPointing = (): void => { spot = undefined; if (returnTo) stage.rig.flyTo(returnTo.x, returnTo.z, returnTo.zoom); returnTo = undefined; message = ""; draw(); };
const closeAll = (): void => { disarm(); spot = undefined; returnTo = undefined; selected = -1; panel = undefined; placing = undefined; pouring = undefined; bid = undefined; draw(); };
/** Closes the open sheet but keeps a building in hand, so a wrong tap doesn't lose it. */
const closeSheet = (): void => { if (placing && selected >= 0) { selected = -1; draw(); } else closeAll(); };
const openPanel = (next: Panel): void => { sound.play("tap"); if (spot) stopPointing(); closeAll(); message = ""; panel = next; if (next === "ideas") { drawWorld(); const view = framing(game.grid, ideaHexes(game).map(({ hex }) => hex)); if (view) stage.rig.flyTo(view.x, view.z, view.zoom); } drawUi(); };
/** How long the next order waits before it is seen on the map, so several can be watched one after another. */
let wait = 0;
/** Several orders given with one press are taken back with one press too. */
const orderAll = (actions: readonly Action[]): void => {
  const before = undo;
  parade(actions, { give: (action, after) => { wait = after; order(action); wait = 0; }, points: () => (game.houses[0] ? scoreOf(game, game.houses[0]).total : 0), later: (after, run) => later(performance.now() + after, run),
    show: (text, hex) => { if (mode !== "day") return; if (hex !== undefined) lookAt(hex, 17); message = text; drawUi(); } });
  undo = [...before, ...undo.slice(before.length, before.length + 1)];
};
const takeBack = (hex: number): void => { undo = []; withdraw(game, 0, hex); save(game); sound.play("tap"); draw(); };

const order = (action: Action): void => {
  const verdict = check(game, 0, action);
  if (!verdict.ok) { message = verdict.reason; drawUi(); return; }
  // A gift project would let you look at the deck and take it back, so that order stands.
  // A scheme shows at once whether its target was on watch, so it can't be taken back either.
  const peeks = action.type === "sabotage" || (action.type === "legacy" && !game.lastDay) || action.type === "raid" || (action.type === "play" && projectOf(action.project).strike !== undefined) || ("hex" in action && action.hex !== undefined && game.hexes[action.hex]?.bonus?.kind === "project") || action.type === "redraw";
  undo = peeks ? [] : [...undo, { before: structuredClone(game), hex: "hex" in action ? action.hex : undefined }];
  const house = game.houses[0];
  const hex = "hex" in action ? action.hex : undefined;
  const was = house && scoreOf(game, house);
  const before = (was?.total ?? 0) + stepsOrdered(game);
  const bonus = hex === undefined || action.type === "buyout" ? undefined : game.hexes[hex]?.bonus;
  const coast = hex === undefined || !house || action.type === "claim" || action.type === "grow" || action.type === "wall" || action.type === "clear" || action.type === "raid" || action.type === "reef" ? 0 : coastBonus(game, house, hex);
  const had = house ? placesOf(game, house).map(({ kind, great }) => `${kind.id}${great}`) : [];
  const wasWet = wetTonight(game);
  const done = act(game, 0, action);
  const place = house && placesOf(game, house).find(({ kind, great }) => !had.includes(`${kind.id}${great}`) && (great || !had.includes(`${kind.id}true`)));
  sound.play(verdict.sealed ? "seal" : action.type === "warm" ? "warm" : action.type === "pour" || pouring ? "pour" : "order");
  const gained = house ? scoreOf(game, house).total + stepsOrdered(game) - before : 0;
  message = action.type === "adopt" ? `${breakthroughOf(action.breakthrough)?.name}. ${breakthroughOf(action.breakthrough)?.text}${action.breakthrough === "company-towns" ? " Buildings come from your projects." : ""}` : action.type === "legacy" ? game.lastDay ? "Your legacy is sealed. Change it today by tapping it at the top." : "You have pledged your legacy. Every House has heard of it" : action.type === "truce" ? action.onto !== undefined ? `They took your coins, and will go after ${game.houses[action.onto]?.name} tonight.` : "They took your coins, and will stay home tonight." : action.type === "guard" ? action.what === "lander" ? "Your watch guards your lander and its coins tonight." : "Your watch guards your land tonight." : action.type === "warm" ? "Ordered. The planet warms tonight." : action.type === "pour" || pouring ? "Water is on its way. The sea covers this low ground tonight" : verdict.sealed ? "Your bid is in. Rivals can reach this hex too, so it is settled tonight." : action.type === "fair" ? `Bid sealed. The ${game.lastDay ? "World fair" : "great work"} is settled tonight.` : action.type === "clear" ? "Cleared. The hex is free again." : gained > 0 ? count(gained, "more point") : "";
  message = strikeNews(game, done) ?? message;
  const hit = done.find((event) => event.type === "struck");
  const raided = done.find((event) => event.type === "raided");
  const stay = action.type === "keep" || action.type === "redraw" || action.type === "shift" || action.type === "warm";
  const keepOpen = stay ? panel : undefined;
  if (hex !== undefined && house && !verdict.sealed && action.type !== "clear" && action.type !== "raid") {
    const touchdown = stage.deliver(house.afc, hex, performance.now() + wait);
    if (action.type !== "wall" && action.type !== "grow" && action.type !== "reef") bornAt.set(hex, touchdown);
    later(touchdown, () => sound.play("land"));
    if (bonus) sound.play("coins");
    if (gained > 0) stage.float(hex, `+${gained} ${gained === 1 ? "point" : "points"}`, "#ffffff", touchdown);
    if (bonus) stage.float(hex, bonus.kind === "project" ? "+1 project" : `+${bonus.amount} ${bonus.kind}`, "#fff2c4", performance.now());
    if (coast) stage.float(hex, `+${coast} coins`, "#bfeeff", performance.now() + 500);
    stage.pulse(hex, traitOf(house.traitId).color, touchdown);
  }
  if (action.type === "play" && projectOf(action.project).kind === "module" && house) { lookAt(house.afc); stage.pulse(house.afc, "#7fe8ff", performance.now() + 300); }
  shown = copyHexes();
  save(game);
  const said = message;
  closeAll();
  message = said;
  panel = keepOpen;
  dayEvents = [...dayEvents, ...done.filter(({ type }) => type === "struck" || type === "raided")];
  if (action.type === "play") { flourish(projectOf(action.project), art(action.project)); showLife(action.project); }
  if (raided?.type === "raided" && hex !== undefined) {
    pointAt([hex], raided.turned ? "Turned away" : "Struck");
    if (!raided.turned) { stage.blaze(hex, performance.now() + 450); stage.float(hex, `-${raided.points}`, "#ffb3a0", performance.now() + 700); }
    message = said;
  } else if (hit?.type === "struck") { const lander = game.houses[hit.turned ? 0 : hit.target]?.afc ?? -1; if (lander >= 0) { pointAt([lander], hit.turned ? "It backfired" : "Struck"); stage.blaze(lander, performance.now() + 450); message = said; } }
  // The sea itself comes at night, but water that has been paid for is seen to fall at once.
  showPour(stage, wetTonight(game).filter((at) => !wasWet.includes(at)), gained, (at) => lookAt(at, 22));
  if (place) { stampPlaces([place.kind.id]); fresh = place.hex; celebrate(place.name, art(`place-${place.kind.id}`), place.great ? RULES.greatPlace : RULES.placePoints); message = place.great ? `The ring is closed: ${place.name}. ${RULES.greatPlace} more points` : `You made ${withArticle(place.kind.name.toLowerCase())}: ${place.name}. ${RULES.placePoints} points`; sound.play("good"); draw(); return; }
  drawUi();
};

/** Life has no hex of its own, so the map goes to where it now lives. */
const showLife = (id: string): void => {
  const home = LIFE[id];
  if (!home) return;
  const where = settlesAt(game, home.where);
  // The way back is a button: sliding back unasked would move hexes from under the player's finger.
  if (where !== undefined) pointAt([where], projectOf(id).name);
  message = `${message ? `${message}. ` : ""}${where === undefined ? home.later : home.now}`;
};

/** The player's own view of the map, put back after anything that moves it. */
let myView: { readonly x: number; readonly z: number; readonly zoom: number } | undefined;
const lookBack = (): void => { if (myView) stage.rig.flyTo(myView.x, myView.z, myView.zoom); };

const HEADLINE_MS = 1500;
/** The player has been told once that another legacy pays much more. */
let warned = false;
let spilled = 0;
const night = (): void => {
  // Nobody finishes without a legacy by mistake.
  if (game.lastDay && (!game.houses[0]?.legacy || (!warned && betterLegacy(game)))) { warned = true; openPanel("legacy"); return; }
  const doubt = secondLook(game);
  if (doubt && spilled !== game.day) { spilled = game.day; message = doubt; draw(); return; }
  myView = stage.rig.view();
  scouting = undefined;
  undo = [];
  closeAll();
  mode = "night";
  nightBar = barNow();
  stage.setNight(true);
  const rivals = [...dayEvents, ...playRivals(game)];
  dayEvents = [];
  const events = endDayInTheOpen(game);
  // The game is already in tomorrow; what follows only shows how it got there.
  save(game.phase === "day" ? game : undefined);
  const start = performance.now() + 400;
  const put = (event: Extract<GameEvent, { type: "placed" }>, at: number): void => later(at, () => {
    const hex = shown[event.hex];
    if (!hex || hex.terrain !== "land") return;
    hex.owner = event.house;
    hex.bonus = undefined;
    sound.play("land");
    if (event.placement !== "claim" && event.placement !== "buyout") hex.piece = event.placement === "building" ? { kind: "building", project: event.project ?? "" } : { kind: event.placement };
    bornAt.set(event.hex, performance.now());
    stage.pulse(event.hex, colors()[event.house] ?? "#fff", performance.now());
    drawWorld();
  });
  const placed = [...rivals, ...events].filter((event): event is Extract<GameEvent, { type: "placed" }> => event.type === "placed");
  let last = start;
  placed.forEach((event, i) => { const touch = stage.deliver(game.houses[event.house]?.afc ?? event.hex, event.hex, start + i * Math.min(140, 3200 / placed.length)); last = Math.max(last, touch); put(event, touch); });
  events.forEach((event) => { if (event.type === "lapsed") later(start + 200, () => { const hex = shown[event.hex]; if (hex && !hex.piece) { hex.owner = -1; drawWorld(); } }); });
  changesOf([...rivals, ...events]).forEach((event, i) => later(start + 600 + i * 160, () => {
    const effect = applyChange(shown[event.hex], event);
    if (effect === "blaze") stage.blaze(event.hex, performance.now());
    else if (effect) stage.pulse(event.hex, colors()[event.house] ?? "#fff", performance.now());
    drawWorld();
  }));
  message = "Night falls. Rival Houses are building";
  drawUi();
  const mine = game.houses[0]?.afc ?? 0;
  lookAt(mine, Math.max(30, stage.rig.zoom()));

  // The night's biggest moves, one at a time, with the map on each.
  const news: readonly { text: string; hex?: number | undefined; gain?: string }[] = [...headlinesOf(game, [...rivals, ...events]), ...surgeNews(game)];
  news.forEach(({ text, hex, gain }, i) => later(last + 300 + i * HEADLINE_MS, () => { message = text; if (hex !== undefined) { lookAt(hex, 22); stage.pulse(hex, "#fff2c4", performance.now() + 250); if (gain) stage.float(hex, gain, "#ffd65c", performance.now() + 500); } drawUi(); }));
  const planetAt = last + 700 + news.length * HEADLINE_MS;
  later(planetAt, () => { message = "The planet changes"; sound.play("warm"); readClimate(); drawWorld(); drawUi(); });
  const floods = events.filter((event): event is Extract<GameEvent, { type: "flooded" }> => event.type === "flooded");
  const wet = floods.find((event) => event.owner === 0) ?? floods[0];
  if (wet) later(planetAt, () => lookAt(wet.hex, 24));
  floods.forEach((event, i) => {
    const at = planetAt + 500 + i * 130;
    stage.waterfall(event.hex, at);
    later(at + 550, () => { const hex = shown[event.hex]; if (hex) Object.assign(hex, { ...(hex.piece?.kind === "forest" ? { reef: hex.owner } : {}), terrain: "ocean", owner: -1, piece: undefined, bonus: undefined }); sound.play("flood"); drawWorld(); });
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
    nightBar = undefined;
    stage.setNight(false);
    lookBack();
    if (game.phase === "over") {
      mode = "over";
      const me = game.houses[0];
      const place = placeIn(game, 0);
      const record = addRecord(me?.traitId ?? "", me ? scoreOf(game, me).total : 0, place, game.kind);
      report = finale({ game, record, picture: stage.picture(mine).then((after) => keepsake(firstDay, after, `${me?.name}, ${ordinal(place)} with ${me ? scoreOf(game, me).total : 0} points`, `Planet ${game.seed}, ${game.day} days`)).then((image) => { hangUp(image); return image; }), losses: linesOf(game, [...rivals, ...events]).lines.filter(({ text, tone }) => /last stand/.test(text) || (tone === "bad" && !text.startsWith("You lost"))).map(({ text }) => text), buildOn, again: restart, look: () => { touring = true; stage.drift(false); const mine = game.houses[0]?.afc; if (mine !== undefined) lookAt(mine, 20); drawUi(); }, onReveal: (last, won) => sound.play(last ? (won ? "win" : "good") : "land") });
      lookAt(mine, 27);
      stage.drift(true);
    } else {
      mode = game.lastDay ? "alive" : "report";
      const lost = events.some((event) => (event.type === "flooded" && event.owner === 0) || (event.type === "bought" && event.from === 0));
      sound.play(events.some((event) => event.type === "milestone" && event.house === 0) ? "good" : lost ? "bad" : "morning");
      const brief = (): HTMLElement => morningReport(game, [...rivals, ...events], (first) => { if (first) { report = undefined; mode = "day"; order(first); message = ""; mode = "report"; report = brief(); draw(); return; } report = undefined; mode = "day"; if (game.day === 3 && readRecords().played === 0) scouting = "forest"; if (game.lastDay) panel = undefined; else if (game.houses[0] && breakthroughsFor(game, game.houses[0]).length > 0) panel = "breakthrough"; lookBack(); draw(); });
      report = brief();
    }
    draw();
    if (mode === "alive") comeAlive();
  };
  
  later(end, () => finishNight?.());
};
let report: HTMLElement | undefined;

/** The planet as it was on the first day, then everything it has become. */
let firstDay: string | undefined;
let taken: Promise<void> = Promise.resolve();
const comeAlive = (): void => {
  const mine = game.houses[0]?.afc ?? 0;
  const today = climate;
  shown = newGame(game.seed, "builders", game.kind).hexes.map((hex) => ({ ...hex, bonus: undefined }));
  climate = { temperature: 0, oxygen: 0, oceans: 0 };
  message = "Day 1";
  lookAt(mine, innerHeight > innerWidth ? 50 : 40);
  drawWorld(true);
  drawUi();
  const now = performance.now();
  firstDay = undefined;
  // A slow phone may need longer to draw the dead planet, and it must not change before its picture is taken.
  taken = stage.picture(mine).then((image) => { if (mode === "alive" && message === "Day 1") firstDay = image; });
  later(now + 2200, () => void taken.then(() => {
    if (mode !== "alive") return;
    shown = copyHexes();
    climate = today;
    message = "The planet is alive";
    sound.play("win");
    shown.forEach((hex, i) => { if (hex.piece?.kind === "forest") bornAt.set(i, performance.now() - 700 + (i % 9) * 60); });
    stage.drift(true);
    draw();
    later(performance.now() + 6800, wake);
  }));
};
const wake = (): void => {
  if (mode !== "alive") return;
  if (message === "Day 1" && !firstDay) { void taken.then(wake); return; }
  timers.forEach((id) => clearTimeout(id));
  timers = [];
  bornAt.clear();
  shown = copyHexes();
  readClimate();
  stage.drift(false);
  message = "";
  mode = "report";
  draw();
};

let garden: Garden | undefined;
/** After the result, the player can go on shaping the planet for as long as they like. */
/** With no contest behind it, a contest saved for later is left alone. */
const buildOn = (alone = false): void => {
  [report, touring, mode] = [undefined, false, "garden"];
  stage.drift(false);
  garden = createGarden({ game: () => game, built: (hex) => { shown = copyHexes(); readClimate(); bornAt.set(hex, stage.deliver(game.houses[0]?.afc ?? hex, hex, performance.now())); sound.play("order"); }, say: (text) => { message = text; }, redraw: () => { shown = copyHexes(); readClimate(); draw(); }, done: () => {
    void stage.picture(game.houses[0]?.afc ?? 0).then((after) => keepsake(firstDay, after, alone ? "Built for its own sake" : `${game.houses[0]?.name}, built on after the contest`, `Planet ${game.seed}`)).then((image) => hangUp(image, !alone)).finally(alone ? leave : restart);
  } });
  message = "Choose what to build, then tap the map. Nobody is counting";
  lookAt(game.houses[0]?.afc ?? 0, 20);
  draw();
};
const leave = (): void => { closeAll(); report = undefined; touring = false; mode = "start"; drawUi(); };
const restart = (): void => { save(undefined); report = undefined; touring = false; warned = false; stage.drift(false); mode = "start"; game = newGame(seedNow(), "builders"); reset(); };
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
  message = "Your lander is coming down. It is a factory: its drones build everything";
  sound.play("drop");
  draw();
  later(down + 200, () => {
    landRivals(game);
    shown = copyHexes();
    message = "Seven rivals have landed";
    save(game);
    game.houses.filter((house) => house.id > 0).forEach((house, i) => { const at = performance.now() + 700 + i * 260; landsAt.set(house.id, at); stage.pulse(house.afc, traitOf(house.traitId).color, at); });
    lookAt(hex, 40);
    draw();
    later(performance.now() + 3400, () => {
      mode = "report";
      message = "";
      report = planetCard(game, readRecords().played === 0, () => { report = undefined; mode = "day"; sound.play("morning"); lookAt(hex, 21); draw(); });
      draw();
    });
  });
};

function tapped(hex: number): void {
  // With a pour in hand, a tap goes back to the choice of basin instead of dropping it.
  if (spot && pouring) { stopPointing(); return; }
  spot = undefined;
  returnTo = undefined;
  fresh = undefined;
  if (mode === "garden") { if (garden?.paint(hex)) draw(); else drawUi(); return; }
  if (mode === "landing" || mode === "day") {
    const project = placing;
    if (project && !allowedNow()?.has(hex)) { message = `The ${projectOf(project).name.toLowerCase()} can't stand there. Tap a marked hex`; draw(); return; }
    const again = selected === hex;
    selected = again ? -1 : hex;
    panel = undefined;
    pouring = undefined;
    bid = undefined;
    placing = project;
    message = "";
    sound.play("tap");
    draw();
  } else if (mode === "night") finishNight?.();
  else if (mode === "alive") wake();
}

const deps = (): PanelDeps => ({
  leave,
  game,
  order,
  close: closeAll,
  open: openPanel,
  art,
  pickHexFor: (project) => { closeAll(); message = ""; placing = project; const [me] = game.houses; const [best] = me ? sitesFor(game, me, project, allowedNow() ?? new Set()) : []; if (best && best.points > 0) lookAt(best.hex, 20); draw(); },
  pickBasinFor: (project) => { closeAll(); pouring = project; drawUi(); },
  pointAt
});

const barNow = (): HTMLElement => topBar(game, (next) => { if (mode === "day") openPanel(next); }, sound.muted(), () => { sound.toggle(); if (mode === "night") nightBar = barNow(); drawUi(); }, () => { const afc = game.houses[0]?.afc ?? 0; lookAt(afc, 22); });

const openSheet = (): HTMLElement | undefined => {
  if (report && mode !== "alive") return report;
  if (selected >= 0 && mode === "landing") { const hex = selected; return landingSheet(game, hex, canLand(game, hex), () => landHere(hex), closeAll); }
  if (mode !== "day" || spot) return undefined;
  if (selected >= 0) return hexSheet({ game, hex: selected, bid: bid ?? Math.min(fairBid(game), bidRoom(game, selected)), setBid: (next) => { bid = next; drawUi(); }, order, withdraw: takeBack, close: closeSheet, only: placing });
  if (pouring) return planetPanel(deps(), pouring);
  const plain = { projects: projectsPanel, coins: coinsPanel, scores: scoresPanel, wonder: wonderPanel, places: bookPanel }[panel as "projects"] as typeof projectsPanel | undefined;
  if (plain) return plain(deps());
  if (panel === "planet") return planetPanel(deps(), undefined);
  if (panel === "ideas") return advicePanel(game, (action, hex) => { order(action); if (hex !== undefined && !inView(stage.rig.view(), centreOf(game.grid, hex))) lookAt(hex); }, orderAll, (hex) => pointAt([hex], "Here"), closeAll, night);
  if (panel === "breakthrough") return breakthroughPanel(game, order, closeAll);
  if (panel === "legacy" || panel === "watch") return panel === "watch" ? watchPanel(game, order, closeAll) : legacyPanel(game, order, closeAll, art);
  return undefined;
};

function drawUi(): void {
  if (!ui) return;
  if (mode === "start") {
    const saved = load();
    ui.replaceChildren(startScreen(readRecords(), saved ? { day: saved.day, go: () => { game = saved; mode = "day"; reset(); lookAt(game.houses[0]?.afc ?? 0, 22); } } : undefined, (trait, daily, setup) => {
      undo = [];
      game = newGame(daily ? todaysSeed() : seedNow(), trait, daily ? { daily } : setup);
      mode = "landing";
      message = "";
      sound.play("tap");
      reset();
      // The map opens on a good place to land, so the first thing seen is somewhere to tap.
      lookAt(bestSite(game) ?? 0, 27);
    }, () => { game = freePlanet(seedNow()); reset(); void stage.picture(game.houses[0]?.afc ?? 0).then((image) => { firstDay = image; buildOn(true); }); }, art));
    return;
  }
  const scroll = ui.querySelector(".sheet")?.scrollTop ?? 0;
  const open = touring ? undefined : openSheet();
  const say = mode === "landing" && selected < 0 ? "Your lander falls from orbit and builds from there. Green outlines are good starts, but any dry hex works." : message || (placing && !open ? `Choose a hex for the ${projectOf(placing).name.toLowerCase()}` : undefined) || (mode === "day" && !open && !placing && !spot ? hintFor(game) : undefined);
  const low = h("div", { class: "low" },
    mode === "landing" && selected < 0 && h("p", { class: "key" }, ...(["coins", "plants", "heat", "project"] as const).map((name) => h("span", {}, icon(name), name === "project" ? "project card" : name)), h("span", {}, h("i", { class: "wet" }), "floods first")),
    say !== undefined && say !== "" && h("p", { class: mode === "alive" ? "say title" : "say" }, say),
    mode === "alive" && h("button", { onclick: wake }, "Go on"),
    open,
    mode === "garden" && garden?.bar(),
    touring && h("button", { class: "main", onclick: () => { touring = false; drawUi(); } }, "Show the result"),
    mode === "night" && h("button", { onclick: () => finishNight?.() }, "Skip to morning"),
    spot && h("button", { class: "main", onclick: stopPointing }, panel || pouring ? "Back to the list" : "Back"),
    mode === "day" && !open && !spot && placing === undefined && h("div", { class: "tools" }, h("button", { pressed: scouting !== undefined, onclick: scout }, scouting === "forest" ? "Forests" : scouting === "city" ? "Cities" : scouting === "reef" ? "Reefs" : "Points"), h("button", { class: "ideas", onclick: () => openPanel("ideas") }, "Ideas"), choiceOffer(game, openPanel), watchOffer(game, openPanel), undoButton(undo.length, takeLast)),
    placing !== undefined && selected < 0 && h("button", { onclick: closeAll }, "Cancel"),
    mode === "day" && !open && !spot && placing === undefined && navBar(game, openPanel, night));
  const bar = mode === "night" ? nightBar : mode === "day" || mode === "report" ? barNow() : undefined;
  ui.replaceChildren(bar ?? h("div", {}), low);
  stage.rig.setCovered(mode === "day" ? coveredBy(ui) : 0);
  if (open) open.scrollTop = scroll;
}
function draw(): void { drawWorld(); drawUi(); }

addEventListener("keydown", (event) => { if (event.key === "Escape" && mode === "day") closeAll(); });
keepAcrossReloads(() => (game.phase === "day" ? game : undefined));
stage.rig.jumpTo(mapWidth(game.grid) / 2, mapDepth(game.grid) / 2 + HEX, 34);
reset();
