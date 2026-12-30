// The Waystation reward card's pictures (owner, 2026-12-28: "remove text and show images and the user can press
// it to find out more"). Each thing found is one medallion, with an amount at most; pressing it opens its name, one
// short line and what can be done with it.
export type WaystationReward = {
  /** The picture's markup. */
  art: string;
  /** "+40" under the picture; nothing for a reward without an amount. */
  amount?: string | undefined;
  /** Shown once pressed, and what a screen reader calls the picture. */
  name: string;
  line: string;
  /** `stays`: the action opens nothing else, so the card need not make way for it. */
  action?: { id: string; label: string; stays?: boolean } | undefined;
  /** A cosmetic to keep: cyan, not brass. */
  keep?: boolean;
  id?: string;
};

export const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);

export const rewardHtml = (reward: WaystationReward): string => `
  <div class="wsr-reward${reward.keep ? " wsr-keep" : ""}"${reward.id ? ` id="${reward.id}"` : ""}>
    <button type="button" class="wsr-medal" aria-expanded="false" aria-label="${escapeHtml(reward.name)}">
      <span class="wsr-rays" aria-hidden="true"></span>
      <span class="wsr-face">${reward.art}</span>
      <span class="wsr-more" aria-hidden="true">i</span>
    </button>
    ${reward.amount ? `<div class="wsr-amount" aria-hidden="true">${escapeHtml(reward.amount)}</div>` : ""}
    <div class="wsr-about" hidden>
      <strong>${escapeHtml(reward.name)}</strong>
      <span>${escapeHtml(reward.line)}</span>
      ${reward.action ? `<button type="button" id="${reward.action.id}" class="wsr-action"${reward.action.stays ? " data-stays" : ""}>${escapeHtml(reward.action.label)}</button>` : ""}
    </div>
  </div>`;

/** Pressing a picture opens its details and closes the other's; pressing it again closes them. */
export const toggleReward = (medal: Element): void => {
  const reward = medal.closest(".wsr-reward");
  const open = medal.getAttribute("aria-expanded") !== "true";
  for (const other of Array.from(medal.closest(".wsr-rewards")?.querySelectorAll(".wsr-reward") ?? [])) {
    const on = open && other === reward;
    other.classList.toggle("is-open", on);
    if (on) other.setAttribute("data-read", "");
    other.querySelector(".wsr-medal")?.setAttribute("aria-expanded", String(on));
    const about = other.querySelector<HTMLElement>(".wsr-about");
    if (about) about.hidden = !on;
  }
};

/** The picture of a reward whose details the player has not opened yet, if any. */
export const unreadMedal = (overlay: Element): Element | null => overlay.querySelector(".wsr-reward:not([data-read]) .wsr-medal");
