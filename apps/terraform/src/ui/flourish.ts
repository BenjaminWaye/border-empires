import type { Project } from "../rules/content.js";
import { h } from "./dom.js";

const LASTS_MS = 1500;
const toss = (kind: string, name: string, image: string, points?: number): void => {
  document.querySelector(".flourish")?.remove();
  const card = h("div", { class: `flourish${points === undefined ? "" : " place"}` }, h("div", { class: `art ${kind}` }, image ? Object.assign(h("img", {}), { src: image, alt: "" }) : ""), h("strong", {}, name), points !== undefined && h("b", {}, `+${points}`));
  card.setAttribute("aria-hidden", "true");
  document.body.append(card);
  setTimeout(() => card.remove(), LASTS_MS);
};
/** A place just made, held up with what it scored: the best moment of a day should look like one. */
export const celebrate = (name: string, image: string, points: number): void => toss("building", name, image, points);
/** The card just played lifts off the table for a moment. It never takes a tap from the map. */
export const flourish = (project: Project, image: string): void => toss(project.kind, project.name, image);
