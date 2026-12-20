// @vitest-environment happy-dom
// Second review of PR 3356: with the town upgrade confirm on its own sheet, one Escape closed both stacked sheets.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createConfirmSheet, hideBreakPactSheet, showBreakPactSheet, type BreakPactSheetOptions } from "./client-break-pact-sheet.js";

const options = (title: string, onCancel = vi.fn()): BreakPactSheetOptions => ({ title, subtitle: "", consequences: [], confirmLabel: "Go", onConfirm: vi.fn(), onCancel });
const escape = (): void => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })); };
const titles = (): string[] => Array.from(document.querySelectorAll(".effort-confirm-title")).map((el) => el.textContent ?? "");

afterEach(() => {
  hideBreakPactSheet();
  document.body.innerHTML = "";
});

describe("stacked confirm sheets", () => {
  it("backs out of the top sheet only on Escape", () => {
    const other = createConfirmSheet();
    const lower = options("Break truce?");
    const upper = options("Remove?");
    showBreakPactSheet(lower);
    other.show(upper);
    escape();
    expect(upper.onCancel).toHaveBeenCalledTimes(1);
    expect(lower.onCancel).not.toHaveBeenCalled();
    expect(titles()).toEqual(["Break truce?"]);
    escape();
    expect(lower.onCancel).toHaveBeenCalledTimes(1);
    other.hide();
  });

  it("backs out of other sheets, with their onCancel, when a closeOthersOnShow sheet opens", () => {
    const upgrade = createConfirmSheet({ closeOthersOnShow: true });
    const pact = options("Break truce?");
    showBreakPactSheet(pact);
    upgrade.show(options("Upgrade Aelwatch to City?"));
    expect(pact.onCancel).toHaveBeenCalledTimes(1);
    expect(titles()).toEqual(["Upgrade Aelwatch to City?"]);
    upgrade.hide();
  });
});
