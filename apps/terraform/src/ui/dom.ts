import type { Cost } from "../rules/types.js";
import { ICON_PATHS } from "../view/markers.js";

type Child = Node | string | undefined | false;
type Props = { readonly class?: string; readonly onclick?: () => void; readonly disabled?: boolean; readonly style?: string; readonly label?: string; readonly pressed?: boolean; readonly id?: string };

/** Builds an element. Strings become text, never markup. */
export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Props, ...children: readonly Child[]): HTMLElementTagNameMap[K] => {
  const element = document.createElement(tag);
  if (props.class) element.className = props.class;
  if (props.id) element.id = props.id;
  if (props.style) element.setAttribute("style", props.style);
  if (props.label) element.setAttribute("aria-label", props.label);
  if (props.pressed !== undefined) element.setAttribute("aria-pressed", String(props.pressed));
  if (props.onclick) element.addEventListener("click", props.onclick);
  if (props.disabled && element instanceof HTMLButtonElement) element.disabled = true;
  for (const child of children) if (child !== undefined && child !== false) element.append(child);
  return element;
};

const ICONS = { ...ICON_PATHS, star: { path: "M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3-5.6-3.1-5.6 3.1 1.2-6.3L3 9.6l6.3-.8z", color: "#fff2c4" }, gear: { path: "M12 7a5 5 0 1 0 0 10a5 5 0 0 0 0-10zM10.5 2h3v4h-3zM10.5 18h3v4h-3zM2 10.5h4v3H2zM18 10.5h4v3h-4zM12 10a2 2 0 1 0 0 4a2 2 0 0 0 0-4z", color: "#dfe9f2" }, works: { path: "M3 21V11l6 4v-4l6 4V4h4v17z", color: "#ffe3c2" }, shield: { path: "M12 2l8 3v6c0 6-4 9-8 11c-4-2-8-5-8-11V5z", color: "#cfe8ff" }, scheme: { path: "M13 2L5 14h6l-2 8 9-13h-6z", color: "#ffc4b8" }, undo: { path: "M9 5L4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3", color: "#7fdcff" }, home: { path: "M4 11l8-7l8 7v9h-5v-6H9v6H4z", color: "#fdf1e7" }, sound: { path: "M4 9v6h4l5 4V5L8 9zM16 9q3 3 0 6M18.5 6.5q6 5.5 0 11", color: "#fdf1e7" }, silent: { path: "M4 9v6h4l5 4V5L8 9zM16 9l5 6M21 9l-5 6", color: "#dcbfae" }, oxygen: { path: ICON_PATHS.plants.path, color: ICON_PATHS.plants.color } };
const OUTLINED = new Set(["plants", "oxygen", "project", "sound", "silent", "undo"]);
export type IconName = keyof typeof ICONS;

export const icon = (name: IconName, label = ""): SVGSVGElement => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const { path: d, color } = ICONS[name];
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "i");
  if (label) { svg.setAttribute("role", "img"); svg.setAttribute("aria-label", label); } else svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", d);
  path.setAttribute("fill", OUTLINED.has(name) ? "none" : color);
  path.setAttribute("fill-rule", "evenodd");
  path.setAttribute("stroke", color);
  path.setAttribute("stroke-width", "2");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
};

export const costChips = (cost: Cost, bid = 0): HTMLElement => {
  const coins = (cost.coins ?? 0) + bid;
  return h("span", { class: "cost" },
    coins > 0 && h("span", {}, icon("coins", "coins"), String(coins)),
    (cost.plants ?? 0) > 0 && h("span", {}, icon("plants", "plants"), String(cost.plants)),
    (cost.heat ?? 0) > 0 && h("span", {}, icon("heat", "heat"), String(cost.heat)));
};

export const sheet = (title: string, note: string | undefined, close: () => void, ...body: readonly Child[]): HTMLElement =>
  h("section", { class: "sheet", label: title }, h("header", {}, h("div", {}, h("h2", {}, title), note !== undefined && h("small", {}, note)), h("button", { label: "Close", onclick: close }, "×")), ...body);

export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** A line that opens to show more, and brings what it opened into view: it often sits at the bottom edge of a sheet. */
export const unfold = (title: string, ...inside: readonly Node[]): HTMLElement => {
  const box = h("details", {}, h("summary", {}, title), ...inside);
  box.addEventListener("toggle", () => { if ((box as HTMLDetailsElement).open) box.scrollIntoView({ block: "start", behavior: "smooth" }); });
  return box;
};

/** The same, already open while it is what matters most. */
export const unfolded = (open: boolean, title: string, ...inside: readonly Node[]): HTMLElement => { const box = h("details", {}, h("summary", {}, title), ...inside); (box as HTMLDetailsElement).open = open; return box; };

/** The one order waiting for its second press. It is kept here because the screen is often drawn anew between the two. */
let armed = "";
let redrawArmed = (): void => {};
export const disarm = (): void => { armed = ""; };
/** For what can't be taken back: the first press asks and the second gives the order. */
export const twice = (button: HTMLButtonElement, go: () => void): HTMLButtonElement => {
  const name = button.querySelector("h3");
  const asks = name?.textContent ?? "";
  const show = (): void => { const on = armed === asks; button.classList.toggle("armed", on); if (on) redrawArmed = show; if (name) name.textContent = on ? `${asks}: press again to do it` : asks; };
  show();
  button.onclick = () => {
    if (armed === asks) { disarm(); go(); return; }
    // Only one order can wait at a time, so the last one goes back to how it was.
    const before = redrawArmed;
    armed = asks;
    before();
    show();
  };
  return button;
};

export const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** "a wood", "an arcology", "hanging terraces". */
export const withArticle = (name: string): string => (/[^s]s$/.test(name) ? name : `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`);

export const picture = (source: string): HTMLElement | undefined => (source ? Object.assign(h("img", {}), { src: source, alt: "" }) : undefined);

/** How much more of the screen an open panel hides at the bottom than the bar hides at the top, so the map can be centred in what is left. */
export const coveredBy = (ui: HTMLElement): number => {
  const panel = ui.querySelector<HTMLElement>(".sheet");
  return panel ? Math.max(0, panel.offsetHeight - (ui.firstElementChild instanceof HTMLElement ? ui.firstElementChild.offsetHeight : 0)) : 0;
};
