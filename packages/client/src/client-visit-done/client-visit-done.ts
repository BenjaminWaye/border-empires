// What the manpower orb's action button offers (docs/visit-as-a-turn.md §2.4): the next thing the
// player can do right now. Once each has been looked at it says "I'm done", which lists what is left; with nothing
// left (or "I'm done anyway") it signs the visit off. The suggestions stay on the player's own land, but for open land in reach and drones left to send: never where to explore,
// expand or attack (owner).
// Pure; client-visit-done-state.ts reads ClientState into the input.

import { AMBARIC_TRANSFORMER_TECH_ID } from "@border-empires/shared";
import type { PersonalActivityCard } from "@border-empires/game-domain";
import type { AgendaItem, AgendaKind } from "../client-visit-agenda/client-visit-agenda.js";

export type DoneSuggestion = {
  kind: "attack" | "flag" | "food" | "garrison" | "build" | "beacon" | "expand" | "explore" | AgendaKind;
  title: string;
  sub: string;
  /** A tile whose own menu (or town screen) has the action. */
  focus?: { x: number; y: number };
  /** A HUD screen that has the action (data-hud-v2-open). */
  open?: string;
  /** Relay Beacons already standing: the next one is a new suggestion. */
  owned?: number;
};

export type DoneInput = {
  /** Attacks on the player's tiles that have not landed yet, soonest first. */
  attacks: ReadonlyArray<{ x: number; y: number; attackerName: string }>;
  /** Flags that stopped or wait for orders (the tracker's own "Needs you" rows). */
  flags: ReadonlyArray<{ title: string; sub: string; x?: number; y?: number }>;
  agenda: readonly AgendaItem[];
  /** The FOOD fix, when towns are short and something in reach fixes it. The button only goes there. */
  foodFix?: { label: string; x: number; y: number } | undefined;
  manpower: number;
  /** Manpower one garrison costs. */
  garrisonCost: number;
  /** Plots around own towns that a Garrison could start on now. */
  plots: ReadonlyArray<{ town: string; x: number; y: number; count: number }>;
  /** A town with an open plot and a building it can start now. */
  build?: { town: string; x: number; y: number } | undefined;
  /** Manpower a Relay Beacon that adds reach would take now, when one can be built, and how many already stand. */
  beacon?: { manpower: number; owned: number } | undefined;
  /** A held deposit, dock, relic or AFC with no garrison. */
  site?: { x: number; y: number; name: string } | undefined;
  /** Unclaimed tiles in reach the pool can claim and garrison. Never which (owner). */
  openLand?: number | undefined;
  /** Scout drones a flight plan could send now. */
  drones?: number | undefined;
};

/** Most rows the "I'm done" list shows. The button goes through every one. */
export const DONE_SUGGESTION_CAP = 3;

const count = (n: number): string => Math.floor(n).toLocaleString("en-US");
const plural = (n: number, one: string, many = `${one}s`): string => `${count(n)} ${n === 1 ? one : many}`;

/** The agenda's rows that are an action the player can take now. The rest say "wait" or repeat the manpower figure. */
const DOABLE_AGENDA: ReadonlySet<AgendaKind> = new Set<AgendaKind>(["waystation", "town_ungarrisoned", "town_upgrade", "manifest", "afc_upgrade"]);

/** Most plots first, as many as the pool pays for. */
const garrisonSuggestion = (input: DoneInput): DoneSuggestion | undefined => {
  const affordable = input.garrisonCost > 0 ? Math.floor(input.manpower / input.garrisonCost) : Infinity;
  const best = [...input.plots].sort((a, b) => b.count - a.count)[0];
  const plots = best ? Math.min(best.count, affordable) : 0;
  if (!best || plots < 1) return undefined;
  return {
    kind: "garrison",
    title: plots === 1 ? `Garrison a plot by ${best.town}` : `Garrison ${plots} plots by ${best.town}`,
    sub: `${count(plots * input.garrisonCost)} manpower`,
    focus: { x: best.x, y: best.y }
  };
};

/** Danger first, then what is stalled, then things to buy, then ways to use manpower (building, garrisons, open land), then drones left to send. */
export const doneSuggestions = (input: DoneInput): DoneSuggestion[] => {
  const out: DoneSuggestion[] = [];
  const attack = input.attacks[0];
  if (attack) {
    const n = input.attacks.length;
    out.push({ kind: "attack", title: n === 1 ? "You are under attack" : `${n} of your tiles are under attack`, sub: `${attack.attackerName} at (${attack.x}, ${attack.y})`, focus: { x: attack.x, y: attack.y } });
  }
  for (const flag of input.flags) {
    out.push({ kind: "flag", title: flag.title, sub: flag.sub, ...(flag.x !== undefined && flag.y !== undefined ? { focus: { x: flag.x, y: flag.y } } : {}) });
  }
  if (input.foodFix) out.push({ kind: "food", title: "Short of FOOD", sub: input.foodFix.label, focus: { x: input.foodFix.x, y: input.foodFix.y } });
  for (const item of input.agenda) {
    if (!DOABLE_AGENDA.has(item.kind)) continue;
    if (item.kind === "town_ungarrisoned" && input.manpower < input.garrisonCost) continue;
    out.push(item);
  }
  if (input.build) out.push({ kind: "build", title: `Build at ${input.build.town}`, sub: "Open build plot", focus: { x: input.build.x, y: input.build.y } });
  if (input.beacon) out.push({ kind: "beacon", title: "Build a Relay Beacon", sub: `${count(input.beacon.manpower)} manpower`, owned: input.beacon.owned });
  const garrison = garrisonSuggestion(input);
  if (garrison) out.push(garrison);
  if (input.site && input.manpower >= input.garrisonCost) {
    out.push({ kind: "garrison", title: `Garrison your ${input.site.name}`, sub: `${count(input.garrisonCost)} manpower`, focus: { x: input.site.x, y: input.site.y } });
  }
  const open = input.openLand ?? 0;
  if (open > 0) out.push({ kind: "expand", title: `${plural(open, "open tile")} in reach`, sub: `${count(input.manpower)} manpower to spend` });
  // Only that there are drones left: "I'm done" with 8 unused was misleading (fast playtest run 10, pt-techtree).
  const drones = Math.floor(input.drones ?? 0);
  if (drones > 0) out.push({ kind: "explore", title: `${plural(drones, "drone")} ready`, sub: "Explore the map" });
  return out;
};

/** Two or three words for the round button: a verb, and what or where. */
export type DoneFace = { icon: "attack" | "flag" | "food" | "garrison" | "build" | "upgrade" | "manifest" | "afc" | "waystation" | "expand" | "explore"; word: string; sub: string };

/** "Bromhall is not garrisoned" → "Bromhall"; "3 towns can grow" → "3 towns". */
const subject = (title: string): string => /^(.+?) (?:is|are|can) /.exec(title)?.[1] ?? "";
const place = (focus: DoneSuggestion["focus"]): string => (focus ? `(${focus.x}, ${focus.y})` : "");

export const doneFace = (row: DoneSuggestion): DoneFace => {
  switch (row.kind) {
    // Nothing can be ordered on a tile under attack: "Defend" promised an action that isn't there (fast playtest 2026-12-27).
    case "attack": return { icon: "attack", word: "Attacked", sub: place(row.focus) };
    case "flag": return { icon: "flag", word: "Flag", sub: place(row.focus) };
    case "food": return { icon: "food", word: "Food", sub: row.sub };
    case "garrison": return { icon: "garrison", word: "Garrison", sub: row.title.replace(/^Garrison (?:a plot|(\d+) plots) by /, (_, n?: string) => (n ? `${n} by ` : "by ")).replace(/^Garrison your /, "") };
    case "build": return { icon: "build", word: "Build", sub: row.title.replace(/^Build /, "") };
    case "beacon": return { icon: "build", word: "Build", sub: "Relay Beacon" };
    case "expand": return { icon: "expand", word: "Expand", sub: row.title.replace(/ in reach$/, "") };
    case "explore": return { icon: "explore", word: "Explore", sub: row.title.replace(/ ready$/, "") };
    case "manifest": return { icon: "manifest", word: "Manifest", sub: row.sub.split(" · ")[0] ?? "" };
    case "afc_upgrade": return { icon: "afc", word: "AFC", sub: "Upgrade ready" };
    case "waystation": return { icon: "waystation", word: "Activate", sub: "Waystation" };
    case "town_upgrade": return { icon: "upgrade", word: "Upgrade", sub: subject(row.title) };
    default: return { icon: "garrison", word: "Garrison", sub: subject(row.title) };
  }
};

/** Tells one suggestion from another. Drones go by how many are left, so a flight that leaves some, or one that came back, offers them again. A garrison goes by its place: its plot count follows the pool up and down, and so does the count of open land.
 * A beacon goes by how many stand: the first ones are up at once, so nothing is ever seen to start. */
export const doneKey = (row: DoneSuggestion): string =>
  `${row.kind}|${row.kind === "garrison" || row.kind === "expand" ? "" : row.kind === "beacon" ? row.owned ?? "" : row.title}|${place(row.focus)}`;

/**
 * The suggestions still counted as looked at. One that went away is new when it returns. Once something has `started`,
 * there may be more to build, garrison or claim. Spending alone says nothing: flags draw on the pool too.
 */
export const stillSeen = (seen: Iterable<string>, rows: readonly DoneSuggestion[], started: boolean): string[] => {
  const current = new Set(rows.map(doneKey));
  return [...seen].filter((key) => current.has(key) && !(started && /^(build|garrison|expand)\|/.test(key)));
};

/** Manifests held. The Ambaric Transformer that some of them bring along is no Manifest of its own. */
export const manifestCount = (techIds: readonly string[]): number => techIds.filter((id) => id !== AMBARIC_TRANSFORMER_TECH_ID).length;

let heldAtStart: { visit: number; count: number } | undefined;

/** Manifests gained since the visit that began at `visit`; call it while the game runs, so the visit's first count is known. */
export const manifestsThisVisit = (visit: number, held: number): number => {
  if (heldAtStart?.visit !== visit || held < heldAtStart.count) heldAtStart = { visit, count: held };
  return held - heldAtStart.count;
};

/** `manifests`: commissioned this visit; the activity has no card for them, and the recap left them out (fast playtest run 15, pt-techtree).
 * What came of this visit, from the activity since it began: "+12 tiles", "2 fights won", "3 built". Empty when nothing did. */
export const visitResults = (cards: readonly PersonalActivityCard[], since: number, me: string, manifests = 0): string[] => {
  let gained = 0, lost = 0, built = 0, taken = 0, townsLost = 0, grown = 0, caches = 0, won = 0, beaten = 0, coin = 0;
  for (const card of cards) {
    if (card.occurredAt < since) continue;
    if (card.kind === "TERRITORY_FLIP_GROUP") {
      if (card.direction === "GAINED") gained += card.tileCount;
      else lost += card.tileCount;
    } else if (card.kind === "BUILDING_COMPLETED") built += 1;
    else if (card.kind === "TOWN_CAPTURED") taken += 1;
    else if (card.kind === "TOWN_LOST") townsLost += 1;
    else if (card.kind === "TOWN_UPGRADED") grown += 1;
    else if (card.kind === "WAYSTATION_ACTIVATED") caches += 1;
    else if (card.kind === "COMBAT" && card.attackerId === me) {
      if (card.attackerWon) won += 1;
      else beaten += 1;
      coin += card.pillagedGold;
    } else if (card.kind === "COMBAT_GROUP" && card.role === "ATTACKER") {
      won += card.captures;
      beaten += Math.max(0, card.attempts - card.captures);
      coin += card.pillagedGold;
    }
  }
  return [
    ...(gained > 0 ? [`+${plural(gained, "tile")}`] : []),
    ...(lost > 0 ? [`−${plural(lost, "tile")}`] : []),
    ...(won > 0 ? [`${plural(won, "attack")} won`] : []),
    // Left out, a visit that ended on a lost battle read "1 attack won" (fast playtest run 13, pt-oldphone).
    ...(beaten > 0 ? [`${plural(beaten, "attack")} beaten back`] : []),
    ...(Math.round(coin) > 0 ? [`+${count(Math.round(coin))} coin plundered`] : []),
    ...(taken > 0 ? [`${plural(taken, "town")} taken`] : []),
    ...(townsLost > 0 ? [`${plural(townsLost, "town")} lost`] : []),
    ...(grown > 0 ? [`${plural(grown, "town")} upgraded`] : []),
    ...(manifests > 0 ? [plural(manifests, "Manifest")] : []),
    ...(built > 0 ? [`${count(built)} built`] : []),
    ...(caches > 0 ? [plural(caches, "waystation")] : [])
  ];
};
