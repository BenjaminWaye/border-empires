import type { GameEvent, Hex } from "../rules/types.js";
import type { Stage } from "../view/stage.js";
import { count } from "./dom.js";

export type Change = Extract<GameEvent, { type: "grown" | "walled" | "reefed" | "raided" }>;

/** The things of the night that change a hex already on the map, in the order they are shown. */
export const changesOf = (events: readonly GameEvent[]): readonly Change[] =>
  events.flatMap((event) => (event.type === "grown" || event.type === "walled" || event.type === "reefed" || (event.type === "raided" && !event.turned) ? [event] : []));

/** Puts one of them on the map as shown. Says what to play over it: a fire, a ring of the House's colour, or nothing. */
export const applyChange = (hex: Hex | undefined, event: Change): "blaze" | "pulse" | undefined => {
  if (hex && event.type === "reefed") { hex.reef = event.house; return undefined; }
  if (!hex || hex.terrain !== "land") return undefined;
  if (event.type === "walled") hex.walled = true;
  else if (event.type === "raided" && event.burnt) hex.piece = undefined;
  else if (hex.piece) hex.piece = { ...hex.piece, grown: event.type === "grown" };
  return event.type === "raided" ? "blaze" : "pulse";
};

/** Water falling on the ground it will cover, one hex after another, with what the order earned. */
export const showPour = (stage: Pick<Stage, "waterfall" | "float">, hexes: readonly number[], points: number, lookAt: (hex: number) => void): void => {
  hexes.forEach((hex, i) => stage.waterfall(hex, performance.now() + 450 + i * 200));
  const [first] = hexes;
  if (first === undefined) return;
  lookAt(first);
  if (points > 0) stage.float(first, `+${count(points, "point")}`, "#ffffff", performance.now() + 1100);
};
