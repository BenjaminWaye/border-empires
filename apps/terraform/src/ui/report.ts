import { projectOf, traitOf } from "../rules/content.js";
import { MILESTONES, standings } from "../rules/score.js";
import type { Game, GameEvent } from "../rules/types.js";
import { scoreTable } from "./panels.js";
import { count, h } from "./dom.js";

type Line = { readonly text: string; readonly tone?: "good" | "bad" };

const nameOf = (game: Game, id: number): string => (id === 0 ? "You" : game.houses[id]?.name ?? "Nobody");
const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
const pieceName = (piece: { kind: string; project?: string } | undefined): string => (!piece ? "claim" : piece.project ? projectOf(piece.project).name.toLowerCase() : piece.kind);

/** What the night did to the player first, then the news worth knowing about rivals. */
export const reportLines = (game: Game, events: readonly GameEvent[], rankBefore: number): Line[] => {
  const lines: Line[] = [];
  const gained = events.filter((e) => (e.type === "warmed" || e.type === "greened" || e.type === "poured") && e.house === 0).length;
  if (gained) lines.push({ text: `Your Terraform Rating rose by ${gained}.`, tone: "good" });
  for (const event of events) {
    if (event.type === "outbid" && event.house === 0) lines.push(event.winner < 0 ? { text: "A city went up next door, so your sealed order was refunded.", tone: "bad" } : { text: `${nameOf(game, event.winner)} outbid you for a hex with ${count(event.bid, "coin")}. Your coins are back.`, tone: "bad" });
    if (event.type === "flooded" && event.owner === 0) lines.push({ text: `${event.by === 0 ? "You" : nameOf(game, event.by)} flooded your ${pieceName(event.lost)}.${event.refund ? ` ${count(event.refund, "coin")} refunded.` : ""}`, tone: "bad" });
    if (event.type === "milestone") lines.push({ text: `${nameOf(game, event.house)} won a milestone: ${lowerFirst(MILESTONES.find((m) => m.id === event.milestone)?.text ?? "")}.`, ...(event.house === 0 ? { tone: "good" as const } : {}) });
    if (event.type === "melted") lines.push({ text: `Polar ice melted: ${count(event.hexes.length, "new hex", "new hexes")} to build on.` });
  }
  const won = events.filter((e) => e.type === "placed" && e.house === 0).length;
  if (won) lines.push({ text: `You won ${count(won, "contested hex", "contested hexes")}.`, tone: "good" });
  const drowned = events.filter((e) => e.type === "flooded" && e.owner > 0 && e.by === 0).length;
  if (drowned) lines.push({ text: `Your water took ${count(drowned, "rival hex", "rival hexes")}.`, tone: "good" });
  const rank = standings(game).findIndex((entry) => entry.house.id === 0) + 1;
  // Everyone starts level, so the first night's place says nothing.
  if (rank !== rankBefore && game.day > 2) lines.push({ text: `You ${rank < rankBefore ? "climbed" : "slipped"} from ${ordinal(rankBefore)} to ${ordinal(rank)}.`, tone: rank < rankBefore ? "good" : "bad" });
  return lines;
};

export const ordinal = (n: number): string => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;

export const morningReport = (game: Game, events: readonly GameEvent[], rankBefore: number, begin: () => void): HTMLElement => {
  const lines = reportLines(game, events, rankBefore);
  const table = standings(game);
  const mine = table.findIndex((entry) => entry.house.id === 0);
  const leader = table[0];
  const behind = (leader?.score.total ?? 0) - (table[mine]?.score.total ?? 0);
  return h("section", { class: "sheet", label: "Morning report" },
    h("div", {}, h("h2", {}, `Day ${game.day} begins`), h("small", {}, behind === 0 ? "You lead the contest." : `You are ${ordinal(mine + 1)}, ${count(behind, "point")} behind ${leader?.house.name}.`)),
    h("ul", {}, ...(lines.length ? lines : [{ text: "A quiet night. Nothing of yours changed." } as Line]).map((line) => h("li", { class: line.tone ?? "" }, line.text))),
    h("button", { class: "main", onclick: begin }, "Start the day"));
};

export const endScreen = (game: Game, again: () => void): HTMLElement => {
  const table = standings(game);
  const rank = table.findIndex((entry) => entry.house.id === 0) + 1;
  const winner = table[0]?.house;
  const lived = game.meters.oceans >= game.goals.oceans && game.meters.oxygen >= game.goals.oxygen && game.meters.temperature >= game.goals.temperature;
  return h("section", { class: "sheet", style: `--house:${traitOf(winner?.traitId ?? "tidal").color}` },
    h("div", {}, h("h2", {}, rank === 1 ? "The planet is yours" : `${winner?.name} wins. You came ${ordinal(rank)}.`), h("small", {}, `${lived ? "The planet became habitable" : "Time ran out"} on day ${game.day}. Leftover plants became forests.`)),
    scoreTable(game), h("button", { class: "main", onclick: again }, "Play again"));
};
