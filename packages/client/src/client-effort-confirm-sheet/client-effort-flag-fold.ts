// The new flag's choices (where it stands, what it does next), folded into one line that says what is picked. They took
// half the attack sheet though most attacks keep both defaults (owner 2027-01-01: "this is a game not an essay").

/** Wraps the flag sections; "" when the attack raises no flag. */
export const flagFoldHtml = (sectionsHtml: string): string =>
  sectionsHtml ? `<details class="effort-flag-fold" data-effort-flag-fold><summary data-effort-flag-picked>New flag</summary>${sectionsHtml}</details>` : "";

/** "New flag: Safe, then Stay". */
export const flagPickedText = (spot: string, order: string): string =>
  `New flag${spot || order ? ": " : ""}${[spot, order && (spot ? `then ${order}` : order)].filter(Boolean).join(", ")}`;

const activeName = (root: ParentNode, kind: string): string => root.querySelector(`[${kind}].is-active .effort-seg-name`)?.textContent?.trim() ?? "";

export const paintFlagFold = (root: ParentNode): void => {
  const summary = root.querySelector("[data-effort-flag-picked]");
  const text = flagPickedText(activeName(root, "data-flag-spot"), activeName(root, "data-flag-order"));
  if (summary && summary.textContent !== text) summary.textContent = text;
};
