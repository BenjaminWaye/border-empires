// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";

import { houseThreadComposerHtml } from "./client-house-thread-html.js";
import { bindHouseMessageCount, syncHouseMessageCount } from "./client-house-thread-composer.js";

// Run 7 (diplomat): a long letter was cut at 280 with no sign of it.
describe("house message length", () => {
  const view = { entries: [], canMessage: true };
  const mount = (): HTMLTextAreaElement => {
    document.body.innerHTML = `<div id="v2h-composer">${houseThreadComposerHtml(view)}</div>`;
    const input = document.getElementById("v2h-input") as HTMLTextAreaElement;
    bindHouseMessageCount(input);
    return input;
  };
  const count = (): string => document.querySelector("[data-v2-thread-count]")?.textContent ?? "";
  const note = (): HTMLElement => document.querySelector<HTMLElement>("[data-v2-thread-too-long]")!;

  it("shows n/280 and keeps it current", () => {
    const input = mount();
    expect(count()).toBe("0/280");
    input.value = "Hold the ford.";
    input.dispatchEvent(new Event("input"));
    expect(count()).toBe("14/280");
    input.value = "";
    syncHouseMessageCount(input);
    expect(count()).toBe("0/280");
  });

  // No paste event: a phone keyboard's clipboard chip and dictation only fire input.
  it("keeps text over the limit, says how much to cut and holds Send until it fits", () => {
    const input = mount();
    const send = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>("[data-v2-thread-send]")!;
    expect(input.hasAttribute("maxlength")).toBe(false);
    expect(note().hidden).toBe(true);
    input.value = "x".repeat(300);
    input.dispatchEvent(new Event("input"));
    expect(input.value).toHaveLength(300);
    expect(count()).toBe("300/280");
    expect(note().hidden).toBe(false);
    expect(note().textContent).toBe("Too long to send: cut 20.");
    expect(send().disabled).toBe(true);
    input.value = "x".repeat(280);
    input.dispatchEvent(new Event("input"));
    expect(note().hidden).toBe(true);
    expect(send().disabled).toBe(false);
  });
});
