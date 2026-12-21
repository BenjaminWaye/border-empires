// Holds the effort sheet's Go when the order can't work as quoted (Playtest
// Run 7, PR 5): a reason with no override disables it outright; a reason with
// an override label ("Send anyway") disables it until the player presses that
// override. Re-checked on every refresh; a new reason needs a new press.

export type EffortGoGate = { reason: string; overrideLabel?: string };

export const renderGoGateSection = (): string => `
    <p class="effort-confirm-gate" data-effort-gate hidden></p>
    <button type="button" class="effort-confirm-override" data-effort-override aria-pressed="false" hidden></button>`;

export type GoGateController = {
  /** Re-reads the gate for the current choice and paints Go, the reason and the override. */
  update: (gate: EffortGoGate | undefined) => void;
  /** True while Go may confirm. */
  allowsGo: () => boolean;
};

export const wireGoGateSection = (root: HTMLElement, goBtn: HTMLButtonElement | null, onToggle: () => void): GoGateController => {
  const reasonEl = root.querySelector<HTMLElement>("[data-effort-gate]");
  const overrideBtn = root.querySelector<HTMLButtonElement>("[data-effort-override]");
  let current: EffortGoGate | undefined;
  let overridden = false;
  const allowsGo = (): boolean => !current || (Boolean(current.overrideLabel) && overridden);
  if (overrideBtn) {
    overrideBtn.onclick = () => {
      overridden = !overridden;
      onToggle();
    };
  }
  return {
    allowsGo,
    update: (gate) => {
      if (gate?.reason !== current?.reason) overridden = false;
      current = gate;
      if (reasonEl) {
        reasonEl.textContent = gate?.reason ?? "";
        reasonEl.hidden = !gate;
      }
      if (overrideBtn) {
        overrideBtn.hidden = !gate?.overrideLabel;
        overrideBtn.textContent = gate?.overrideLabel ?? "";
        overrideBtn.setAttribute("aria-pressed", String(overridden));
        overrideBtn.classList.toggle("is-active", overridden);
      }
      if (goBtn) goBtn.disabled = !allowsGo();
    }
  };
};
