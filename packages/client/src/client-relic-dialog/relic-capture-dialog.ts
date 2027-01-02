import { isRedesignedRelic, RELIC_DEFINITIONS, relicOperationalState, relicReserveLabel, relicRemainingUses, worldSeed, type NaturalWonderState, type NaturalWonderType } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { garrisonCapturedRelic, relicCaptureGarrisonStatus } from "./relic-capture-garrison.js";
import "./relic-capture-dialog.css";

const atlas = new URL("./artwork/installation-atlas-v1.jpg", import.meta.url).href;
const armour = new URL("./artwork/armour-works-v1.jpg", import.meta.url).href;
const PANELS: Readonly<Record<NaturalWonderType, [number, number]>> = {
  FOUNDRY_HEART: [0, 0], DEEPWATER_ENGINE: [1, 0], CONSCRIPTION_ENGINE: [2, 0],
  WARPRESS: [0, 1], BASTION_FRAME: [1, 1], CALCULATING_ENGINE: [2, 1],
  QUICKFORGE: [0, 2], WATCHTOWER_ENGINE: [1, 2], CARTOGRAPHERS_LENS: [2, 2]
};

/** `at`: the relic's tile, so a dormant relic can offer Garrison now (or say it is out of reach). */
export function createRelicCaptureDialog(state: NaturalWonderState, garrisoned: boolean, secured = true, at?: { x: number; y: number }): HTMLDialogElement {
  const definition = RELIC_DEFINITIONS[state.type];
  // Read live where we can: a card opened from a notice can lag the relic, which may be garrisoned by now.
  const status = relicOperationalState(state, garrisoned || (at !== undefined && relicCaptureGarrisonStatus(at.x, at.y) === "garrisoned"));
  const dialog = document.createElement("dialog");
  dialog.className = "relic-capture-dialog";
  dialog.setAttribute("aria-label", definition.name);
  dialog.innerHTML = `<header><div class="relic-dialog-eyebrow">${secured ? "Relic secured" : "Concordance installation"}</div><button class="relic-dialog-close" type="button" autofocus aria-label="Close relic details">×</button><h1></h1><p class="relic-installation"></p></header>
    <figure><div class="relic-art" role="img"></div><figcaption>Surface access structure · buried installation · illustrative section</figcaption></figure>
    <section class="relic-dialog-copy"><p class="relic-description"></p><div class="relic-effect"><span class="relic-status"></span><p class="relic-benefit"></p><p class="relic-allocation"></p><p class="relic-reserve"></p></div><p class="relic-footnote"></p></section>
    <footer><button class="relic-dialog-garrison" type="button" hidden>Garrison now</button><button class="relic-dialog-continue" type="button">Continue →</button></footer>`;
  const set = (selector: string, value: string): void => { const node = dialog.querySelector(selector); if (node) node.textContent = value; };
  set("h1", definition.name); set(".relic-installation", definition.installation);
  set(".relic-description", definition.description);
  // What the installation does stays sealed until a garrison brings it online.
  const active = status === "active";
  set(".relic-status", status === "depleted" ? "Depleted" : active ? "Installation active" : "Garrison to activate");
  set(".relic-benefit", status === "depleted" ? "" : active ? definition.benefit : "");
  set(".relic-allocation", active && state.resourceBonus ? `+${state.resourceBonus.amount} ${state.resourceBonus.resource}` : "");
  set(".relic-reserve", active ? relicReserveLabel(state) ?? "" : "");
  // A dormant relic's effect panel holds only its status; boxed alone it read as a dead button (playtest), so it is plain text.
  if (status === "dormant") dialog.querySelector(".relic-effect")?.classList.add("relic-effect--status-only");
  if (status === "dormant" && at) mountRelicGarrison(dialog, at, set);
  set(".relic-footnote", "Capturing it doesn't refill it.");
  const art = dialog.querySelector<HTMLElement>(".relic-art")!;
  art.setAttribute("aria-label", `Cutaway artwork of a weathered ziggurat above ${definition.installation.toLowerCase()}`);
  if (state.type === "WARPRESS") { art.style.backgroundImage = `url("${armour}")`; art.classList.add("relic-art--armour"); }
  else { const [x, y] = PANELS[state.type]; art.style.backgroundImage = `url("${atlas}")`; art.style.backgroundPosition = `${x * 50}% ${y * 50}%`; }
  if (relicRemainingUses(state) === 0) dialog.classList.add("relic-dialog--depleted");
  let previousFocus: HTMLElement | undefined;
  dialog.addEventListener("beforetoggle", event => {
    if ("newState" in event && event.newState === "open") previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  });
  const close = (): void => dialog.close();
  dialog.querySelector(".relic-dialog-close")?.addEventListener("click", close);
  dialog.querySelector(".relic-dialog-continue")?.addEventListener("click", close);
  dialog.addEventListener("close", () => { if (previousFocus?.isConnected) previousFocus.focus(); });
  return dialog;
}

/** Read live: the card can show a while after the capture, by when the relic may be garrisoned, queued or lost. */
function mountRelicGarrison(dialog: HTMLDialogElement, at: { x: number; y: number }, set: (selector: string, value: string) => void): void {
  const garrison = relicCaptureGarrisonStatus(at.x, at.y);
  if (garrison === "on_its_way") set(".relic-status", "Garrison on its way");
  const button = dialog.querySelector<HTMLButtonElement>(".relic-dialog-garrison");
  if (!button || garrison !== "ready") return;
  button.hidden = false;
  button.addEventListener("click", () => { garrisonCapturedRelic(at.x, at.y); dialog.close(); });
}

export function showRelicDetails(state: NaturalWonderState, garrisoned: boolean, at?: { x: number; y: number }): void {
  document.querySelector<HTMLDialogElement>(".relic-capture-dialog[open]")?.close();
  const dialog = createRelicCaptureDialog(state, garrisoned, false, at);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog); dialog.showModal();
}

const SEEN_KEY = "be-relic-reveals-v1";
let noticeTimer: number | undefined;

/** One line at the foot of the map, with View relic; replaces the one before it. */
const showRelicNotice = (text: string, tile: Tile, state: NaturalWonderState, garrisoned: boolean): void => {
  document.querySelector(".relic-recapture-notice")?.remove();
  if (noticeTimer !== undefined) window.clearTimeout(noticeTimer);
  const notice = document.createElement("div");
  notice.className = "relic-recapture-notice";
  notice.setAttribute("role", "status");
  notice.textContent = text;
  const button = document.createElement("button");
  button.textContent = "View relic";
  button.onclick = () => { showRelicDetails(state, garrisoned, { x: tile.x, y: tile.y }); notice.remove(); };
  notice.append(button);
  document.body.append(notice);
  noticeTimer = window.setTimeout(() => { notice.remove(); noticeTimer = undefined; }, 12000);
};

/**
 * The garrison brought the player's relic online: says what it gives. The card before it only says "Garrison to
 * activate", and nothing said more: 2,000 manpower arrived unannounced (six-player playtest 2026-12-31, pt-explorer).
 */
export function notifyRelicActivated(existing: Tile | undefined, tile: Tile, viewerId: string | undefined): void {
  const relic = tile.naturalWonder;
  if (typeof document === "undefined" || !viewerId || !relic || !isRedesignedRelic(relic) || tile.fogged) return;
  if (existing?.ownerId !== viewerId || tile.ownerId !== viewerId || existing.ownershipState === "SETTLED" || tile.ownershipState !== "SETTLED") return;
  // Emptied by an earlier owner: it gives nothing now.
  if (existing.naturalWonder && relicRemainingUses(existing.naturalWonder) === 0) return;
  const { name, benefit } = RELIC_DEFINITIONS[relic.type];
  queueMicrotask(() => showRelicNotice(`${name} active. ${relic.type === "CONSCRIPTION_ENGINE" ? "+2,000 manpower." : benefit} `, tile, relic, true));
}

/** One bounded list for the current world/viewer, independent of reserve accounting. */
export function notifyRelicCapture(existing: Tile | undefined, tile: Tile, viewerId: string | undefined): void {
  if (typeof document === "undefined" || !existing || !viewerId || tile.ownerId !== viewerId || existing?.ownerId === viewerId || !tile.naturalWonder || !isRedesignedRelic(tile.naturalWonder) || tile.fogged) return;
  const namespace = `${worldSeed()}:${viewerId}`;
  const key = `${tile.x},${tile.y}`;
  let seen: string[] = [];
  try { const saved: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "null"); if (saved && typeof saved === "object" && "namespace" in saved && saved.namespace === namespace && "keys" in saved && Array.isArray(saved.keys)) seen = saved.keys.filter((v): v is string => typeof v === "string").slice(-9); } catch { /* Storage is optional. */ }
  const first = !seen.includes(key);
  if (first) { try { localStorage.setItem(SEEN_KEY, JSON.stringify({ namespace, keys: [...seen, key].slice(-9) })); } catch { /* Storage is optional. */ } }
  const state = tile.naturalWonder;
  const garrisoned = tile.ownershipState === "SETTLED";
  queueMicrotask(() => {
    if (first && !document.querySelector(".relic-capture-dialog[open]")) {
      const dialog = createRelicCaptureDialog(state, garrisoned, true, { x: tile.x, y: tile.y });
      dialog.addEventListener("close", () => dialog.remove(), { once: true }); document.body.append(dialog); dialog.showModal();
    } else {
      const status = relicOperationalState(state, garrisoned);
      const reserve = status === "active" ? relicReserveLabel(state) : undefined;
      const detail = status === "dormant" ? "Garrison to activate." : status === "depleted" ? "Depleted." : reserve ? `${reserve}.` : "";
      showRelicNotice(`${RELIC_DEFINITIONS[state.type].name} secured. ${detail} `, tile, state, garrisoned);
    }
  });
}

/** The relic's tile from the tile menu's View relic button, when it carries one. */
const relicTileOf = (button: HTMLElement): { x: number; y: number } | undefined => {
  const x = Number(button.dataset.relicX), y = Number(button.dataset.relicY);
  return button.dataset.relicX !== undefined && button.dataset.relicY !== undefined && Number.isInteger(x) && Number.isInteger(y) ? { x, y } : undefined;
};

if (typeof document !== "undefined") document.addEventListener("click", event => {
  const button = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-relic-state]") : null;
  if (!button?.dataset.relicState) return;
  try { const state: NaturalWonderState = JSON.parse(decodeURIComponent(button.dataset.relicState)); if (isRedesignedRelic(state) && state.type in RELIC_DEFINITIONS) showRelicDetails(state, button.dataset.relicGarrisoned === "true", relicTileOf(button)); } catch { /* Ignore invalid UI attributes. */ }
});
