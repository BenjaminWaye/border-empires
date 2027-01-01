const GLIDE_MS = 900;
const OPENING_MS = 2600;
const TURN_MS = 1600;
const CLOSE_TURN_MS = 2900;

/** When each House's last night is told, from the lowest up. The player and the three on top get longer: theirs are the ones that decide it. */
export const paceOf = (order: readonly number[]): { readonly starts: readonly number[]; readonly end: number } => {
  let at = OPENING_MS;
  const starts = order.map((house, i) => { const start = at; at += house === 0 || i >= order.length - 3 ? CLOSE_TURN_MS : TURN_MS; return start; });
  return { starts, end: at };
};

/** Puts the rows in a new order, each gliding from where it stood, so the eye can follow who passed whom. */
export const glide = (list: HTMLElement, rows: readonly HTMLElement[]): void => {
  const before = new Map(rows.map((row) => [row, row.offsetTop]));
  if (rows.every((row, i) => list.children[i] === row)) return;
  list.replaceChildren(...rows);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const row of rows) {
    const step = (before.get(row) ?? row.offsetTop) - row.offsetTop;
    if (step !== 0) row.animate([{ transform: `translateY(${step}px)` }, { transform: "none" }], { duration: GLIDE_MS, easing: "cubic-bezier(.3,.8,.3,1)" });
  }
};

/** Counts a score up or down to its new value instead of swapping it. A later count takes over from an earlier one. */
export const countTo = (label: HTMLElement, value: number): void => {
  const from = Number(label.textContent);
  label.dataset["goal"] = String(value);
  if (!label.textContent || from === value || matchMedia("(prefers-reduced-motion: reduce)").matches) { label.textContent = String(value); return; }
  const start = performance.now();
  const step = (now: number): void => {
    if (label.dataset["goal"] !== String(value)) return;
    const done = Math.min(1, Math.max(0, (now - start) / GLIDE_MS));
    label.textContent = String(Math.round(from + (value - from) * done));
    if (done < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};
