import { titleFor } from "../renown.js";
import { h } from "./dom.js";

/** A player's title across contests, and how far the next one is. */
export const renownBar = (renown: number, gained = 0): HTMLElement => {
  const { title, next, part } = titleFor(renown);
  const rose = gained > 0 && titleFor(renown - gained).title !== title;
  return h("div", { class: "renown" },
    h("div", { class: "row" }, h("strong", {}, rose ? `New title: ${title}` : title), h("small", {}, `${gained > 0 ? `+${gained} renown. ` : ""}${next ? `${next.left} to ${next.title}` : `${renown} renown`}`)),
    h("div", { class: "bar", style: "--fill:#ffd65c" }, h("i", { style: `width:${part * 100}%` })));
};
