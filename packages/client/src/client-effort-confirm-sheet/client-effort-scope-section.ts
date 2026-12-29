// The "how much to attack" switch of the effort confirm sheet: This tile, or
// every visible tile of the enemy region connected to it. It replaced the
// tile menu's separate "Attack Connected Region (N)" button, so one Attack
// button leads to both. Picking the other choice reopens the sheet for those
// targets (client-launch-attack-effort.ts); the switch only paints and reports.

import type { MusterCommitPreset } from "../client-muster-commit-tab/client-muster-commit-tab.js";

export type EffortSheetScope = {
  choices: ReadonlyArray<{ label: string; detail: string }>;
  /** Index of the choice the open sheet is for. */
  selected: number;
  /** `preset`: the effort picked so far, for the reopened sheet to keep; undefined off a preset. */
  onSelect: (index: number, preset: MusterCommitPreset | undefined) => void;
};

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);

export const renderScopeSection = (scope: EffortSheetScope): string => `
    <div class="effort-section">
      <div class="effort-section-head"><span class="effort-section-label">Attack</span></div>
      <div class="effort-seg" role="group" aria-label="Which tiles to attack">
        ${scope.choices
          .map(
            (choice, index) =>
              `<button type="button" class="effort-seg-item effort-scope${index === scope.selected ? " is-active" : ""}" data-target-scope="${index}" aria-pressed="${index === scope.selected}"><span class="effort-seg-name">${escapeHtml(choice.label)}</span><small>${escapeHtml(choice.detail)}</small></button>`
          )
          .join("")}
      </div>
    </div>`;

/** Hooks up the choices rendered by renderScopeSection inside `root`; the selected one does nothing. */
export const wireScopeSection = (root: HTMLElement, scope: EffortSheetScope, preset: () => MusterCommitPreset | undefined): void => {
  for (const btn of Array.from(root.querySelectorAll<HTMLButtonElement>("[data-target-scope]"))) {
    btn.onclick = () => {
      const index = Number(btn.dataset.targetScope);
      if (index !== scope.selected) scope.onSelect(index, preset());
    };
  }
};
