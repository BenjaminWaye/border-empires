import type { Project } from "../rules/content.js";
import { h } from "./dom.js";

const LASTS_MS = 1500;
/** The card just played lifts off the table for a moment. It never takes a tap from the map. */
export const flourish = (project: Project, image: string): void => {
  document.querySelector(".flourish")?.remove();
  const card = h("div", { class: "flourish" }, h("div", { class: `art ${project.kind}` }, image ? Object.assign(h("img", {}), { src: image, alt: "" }) : ""), h("strong", {}, project.name));
  card.setAttribute("aria-hidden", "true");
  document.body.append(card);
  setTimeout(() => card.remove(), LASTS_MS);
};
