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

const ICONS = { ...ICON_PATHS, manpower: { path: "M12 4a3.5 3.5 0 1 0 0 7a3.5 3.5 0 0 0 0-7zM5 21c0-5 3-8 7-8s7 3 7 8z", color: "#fdf1e7" }, home: { path: "M4 11l8-7l8 7v9h-5v-6H9v6H4z", color: "#fdf1e7" }, sound: { path: "M4 9v6h4l5 4V5L8 9zM16 9q3 3 0 6M18.5 6.5q6 5.5 0 11", color: "#fdf1e7" }, silent: { path: "M4 9v6h4l5 4V5L8 9zM16 9l5 6M21 9l-5 6", color: "#dcbfae" }, oxygen: { path: ICON_PATHS.plants.path, color: ICON_PATHS.plants.color } };
const OUTLINED = new Set(["plants", "oxygen", "project", "sound", "silent"]);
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
    cost.manpower > 0 && h("span", {}, icon("manpower", "manpower"), String(cost.manpower)),
    coins > 0 && h("span", {}, icon("coins", "coins"), String(coins)),
    (cost.plants ?? 0) > 0 && h("span", {}, icon("plants", "plants"), String(cost.plants)),
    (cost.heat ?? 0) > 0 && h("span", {}, icon("heat", "heat"), String(cost.heat)));
};

export const sheet = (title: string, note: string | undefined, close: () => void, ...body: readonly Child[]): HTMLElement =>
  h("section", { class: "sheet", label: title }, h("header", {}, h("div", {}, h("h2", {}, title), note !== undefined && h("small", {}, note)), h("button", { label: "Close", onclick: close }, "×")), ...body);

export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
