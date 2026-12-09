// "Give orders" for a flag a Launch Attack just raised without any (owner 2026-12-09: the Launch Attack
// sheet only asks "Then the flag" when it opens anyway, so the most common launch, one border tile at low
// risk, raised a flag that just sat there). Once that flag is up and its attack has gone out
// (client-launch-flag-orders.ts), a small prompt offers its Orders panel for a few seconds. It asks; it
// never sets orders itself, and it doesn't slow the attack down.
import "./client-flag-orders-prompt.css";

/** How long the prompt stays up unless tapped or dismissed. */
export const FLAG_ORDERS_PROMPT_MS = 15_000;

let activeTeardown: (() => void) | undefined;

export const hideFlagOrdersPrompt = (): void => activeTeardown?.();

/** Shows the prompt for the flag at (x, y); false when there is no DOM to show it in. */
export const showFlagOrdersPrompt = (x: number, y: number, onOpen: () => void): boolean => {
  if (typeof document === "undefined" || !document.body) return false;
  hideFlagOrdersPrompt();
  const prompt = document.createElement("div");
  prompt.className = "flag-orders-prompt";
  prompt.setAttribute("role", "status");
  prompt.innerHTML = `
    <span class="flag-orders-prompt-text">Flag raised at (${x}, ${y})</span>
    <button type="button" class="flag-orders-prompt-open" data-flag-orders-prompt-open>Give orders</button>
    <button type="button" class="flag-orders-prompt-close" data-flag-orders-prompt-close aria-label="Dismiss">×</button>`;
  const timer = setTimeout(() => teardown(), FLAG_ORDERS_PROMPT_MS);
  const teardown = (): void => {
    clearTimeout(timer);
    prompt.remove();
    if (activeTeardown === teardown) activeTeardown = undefined;
  };
  prompt.querySelector("[data-flag-orders-prompt-open]")?.addEventListener("click", () => {
    teardown();
    onOpen();
  });
  prompt.querySelector("[data-flag-orders-prompt-close]")?.addEventListener("click", teardown);
  document.body.appendChild(prompt);
  activeTeardown = teardown;
  return true;
};
