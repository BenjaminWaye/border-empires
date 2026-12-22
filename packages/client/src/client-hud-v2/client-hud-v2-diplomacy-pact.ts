// The pact line on the Diplomacy deal screen: where you stand with this
// empire and the controls that end it (Break Truce / Break Alliance).
//
// Playtest 2026-11-13: Break Truce lived only in the Alliances panel and the
// tile menu on a truced empire's land, and the Alliances panel opened only
// from an ally's tile. On a phone with no partner's land in view, neither
// could be reached (pt-strategist, pt-diplomat).
import { breakAllianceConsequences, breakTruceConsequences, showBreakPactSheet, type BreakPactSheetOptions } from "../client-break-pact-sheet/client-break-pact-sheet.js";
import { TRUCE_MAX_LIFETIME_MS, truceExtensionFits } from "@border-empires/shared";
import { socialRemainingLabel } from "../client-panel-html/client-panel-html.js";
import { isTruceEndingSoon, truceTimeLeftLabel } from "../client-truce-ending/client-truce-ending.js";
import type { ActiveAllianceBreakView, ActiveTruceView } from "../client-types.js";
import type { HudV2Deps } from "./client-hud-v2-context.js";

export type DealPactInput = {
  targetId: string;
  allies: readonly string[];
  activeTruces: readonly ActiveTruceView[];
  activeAllianceBreaks: readonly ActiveAllianceBreakView[];
  nowMs: number;
  /** The ally's status when it isn't plain "Allied": "Your liege" / "Sworn to you" (client-fealty.ts). */
  allyLabel?: string;
};

const esc = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * The 48h cap and what follows, said up front: run 7 players found the cap only when Extend greyed out,
 * and nothing said whether a new truce could follow. Extensions come in 12h or 24h and can
 * follow one another, so this is the total in 12h steps that still fits. Once a truce ends the same pair can agree a new one straight away; there is
 * no re-truce cooldown (docs/game-mechanics.md, Truces).
 */
export const truceCapNote = (truce: Pick<ActiveTruceView, "startedAt" | "endsAt">, nowMs: number): string => {
  let addable = 0;
  while (truceExtensionFits(truce.startedAt, truce.endsAt + addable * 3_600_000, 12, nowMs)) addable += 12;
  const room = addable ? `${addable}h more can be added` : "can't be extended";
  return `Max ${TRUCE_MAX_LIFETIME_MS / 3_600_000}h · ${room} · A new truce can be offered once this ends`;
};

/** Empty when there is no pact with the target. */
export const dealPactHtml = (input: DealPactInput): string => {
  const id = esc(input.targetId);
  if (input.allies.includes(input.targetId)) {
    const breaking = input.activeAllianceBreaks.find((b) => b.otherPlayerId === input.targetId && b.endsAt > input.nowMs);
    const control = breaking
      ? `<span class="v2d-pact-note">Oath ends in ${esc(socialRemainingLabel(breaking.endsAt, input.nowMs))}</span>`
      : `<button type="button" class="v2s-btn v2s-btn-sm" data-v2-dip-break="alliance" data-player-id="${id}">Break Oath</button>`;
    return `<div class="v2d-pact"><span class="v2d-pact-state">${esc(input.allyLabel ?? "Bound by oath")}</span>${control}</div>`;
  }
  const truce = input.activeTruces.find((t) => t.otherPlayerId === input.targetId && t.endsAt > input.nowMs);
  if (!truce) return "";
  // Last two hours: the minutes and a warning colour; the deal's Extend 12h / 24h buttons sit just below.
  const ending = isTruceEndingSoon(truce, input.nowMs);
  const left = ending ? `Truce ends in ${esc(truceTimeLeftLabel(truce.endsAt, input.nowMs))}` : `Truce · ${esc(socialRemainingLabel(truce.endsAt, input.nowMs))} left`;
  const control = truce.origin === "court"
    ? `<span class="v2d-pact-note">Court armistice · binding</span>`
    : `<button type="button" class="v2s-btn v2s-btn-sm" data-v2-dip-break="truce" data-player-id="${id}" title="Breaking a truce locks you out of new truces for 24h">Break Truce</button>`;
  return `<div class="v2d-pact${ending ? " v2d-pact-ending" : ""}"><span class="v2d-pact-state">${left}</span>${control}<span class="v2d-pact-note v2d-pact-cap" data-v2-truce-cap>${esc(truceCapNote(truce, input.nowMs))}</span></div>`;
};

/** The confirmation sheet for a Break button on the pact line. */
export const breakPactSheetFor = (kind: "truce" | "alliance", targetId: string, name: string, deps: Pick<HudV2Deps, "sendGameMessage">): BreakPactSheetOptions =>
  kind === "truce"
    ? {
        title: `Break truce with ${name}?`,
        subtitle: `Breaking the truce with ${name} has consequences.`,
        consequences: breakTruceConsequences(name),
        confirmLabel: "Break Truce",
        onConfirm: () => void deps.sendGameMessage({ type: "TRUCE_BREAK", targetPlayerId: targetId }, "Finish sign-in before breaking truces.")
      }
    : {
        title: `Break your oath with ${name}?`,
        subtitle: `${name} is bound to you by fealty. Breaking takes 24 hours.`,
        consequences: breakAllianceConsequences(name),
        confirmLabel: "Break Oath",
        onConfirm: () => void deps.sendGameMessage({ type: "ALLIANCE_BREAK", targetPlayerId: targetId }, "Finish sign-in before breaking an oath.")
      };

/** Clicks on the pact line's Break buttons; true when handled. */
export const dealPactClick = (
  deps: Pick<HudV2Deps, "state" | "sendGameMessage">,
  target: Element,
  showSheet: (options: BreakPactSheetOptions) => boolean = showBreakPactSheet
): boolean => {
  const breakButton = target.closest<HTMLElement>("[data-v2-dip-break]");
  if (!breakButton) return false;
  const targetId = breakButton.dataset.playerId ?? "";
  const kind = breakButton.dataset.v2DipBreak === "alliance" ? "alliance" : "truce";
  if (targetId) showSheet(breakPactSheetFor(kind, targetId, deps.state.playerNames.get(targetId) || "this empire", deps));
  return true;
};
