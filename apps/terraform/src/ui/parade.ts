import type { Action } from "../rules/types.js";
import { count } from "./dom.js";

export type ParadeDeps = {
  /** Gives one order, which should appear on the map only after this many milliseconds. */
  readonly give: (action: Action, wait: number) => void;
  readonly points: () => number;
  readonly later: (wait: number, run: () => void) => void;
  readonly show: (message: string, hex: number | undefined) => void;
};

/** Gives several orders at once, then shows them one after another with a running total, so a big move is seen and not just counted. */
export const parade = (actions: readonly Action[], { give, points, later, show }: ParadeDeps): void => {
  const had = points();
  const beat = Math.max(450, Math.min(900, 4000 / actions.length));
  actions.forEach((action, i) => {
    give(action, i * beat);
    const total = points() - had;
    later(i * beat, () => show(count(total, "more point"), "hex" in action ? action.hex : undefined));
  });
};
