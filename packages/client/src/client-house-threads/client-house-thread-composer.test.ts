// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";

import { houseThreadComposerHtml } from "./client-house-thread-html.js";
import { bindHouseMessageCount, houseMessagePasteClips, syncHouseMessageCount } from "./client-house-thread-composer.js";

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
  const clipNote = (): HTMLElement => document.querySelector<HTMLElement>("[data-v2-thread-clip]")!;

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

  it("knows when a paste won't fit", () => {
    expect(houseMessagePasteClips({ valueLength: 0, selectionLength: 0, pastedLength: 280 })).toBe(false);
    expect(houseMessagePasteClips({ valueLength: 0, selectionLength: 0, pastedLength: 281 })).toBe(true);
    expect(houseMessagePasteClips({ valueLength: 200, selectionLength: 0, pastedLength: 81 })).toBe(true);
    expect(houseMessagePasteClips({ valueLength: 200, selectionLength: 50, pastedLength: 81 })).toBe(false);
  });

  it("says so when a paste was cut, until the box has room again", () => {
    const input = mount();
    expect(clipNote().hidden).toBe(true);
    const paste = new Event("paste") as Event & { clipboardData: { getData: () => string } };
    Object.defineProperty(paste, "clipboardData", { value: { getData: () => "x".repeat(300) } });
    input.dispatchEvent(paste);
    expect(clipNote().hidden).toBe(false);
    expect(clipNote().textContent).toBe("Paste cut to 280 characters.");
    input.value = "x".repeat(280);
    input.dispatchEvent(new Event("input"));
    expect(count()).toBe("280/280");
    expect(clipNote().hidden).toBe(false);
    input.value = "x".repeat(279);
    input.dispatchEvent(new Event("input"));
    expect(clipNote().hidden).toBe(true);
  });
});
