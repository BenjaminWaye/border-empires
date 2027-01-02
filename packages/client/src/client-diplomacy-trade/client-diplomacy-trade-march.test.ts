// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { installPanelLinks } from "../client-hud-v2/client-hud-v2-panel-links.js";
import { marchRival } from "../client-regiments/client-regiments-rival.js";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { renderTradeHeader } from "./client-diplomacy-trade-header.js";
import type { DiplomacyStanceReply } from "./client-diplomacy-trade-view.js";

const rivalAt = (playerId: string, overWater = false): void =>
  void applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 1_000, regiments: [], nearestRival: { playerId, direction: "north", tiles: 9, ...(overWater ? { overWater } : {}) } });
const page = (): HTMLElement => {
  const overlay = document.createElement("div");
  overlay.innerHTML = '<p data-trade-stance></p><p data-trade-temperament></p><ul data-trade-modifiers></ul><div data-trade-war></div><button data-trade-cancel></button>';
  return overlay;
};
const show = (overlay: HTMLElement): void => renderTradeHeader(overlay, { found: true, ai: true, targetPlayerId: "foe" } as DiplomacyStanceReply, "House Hollowmere", undefined);
const link = (overlay: HTMLElement) => overlay.querySelectorAll<HTMLButtonElement>("[data-trade-march]");

// Six-player playtest 2027-01-02 (pt-warlord): "their armies are spent", and no way to march on them from there.
describe("a rival's page leads to the army", () => {
  afterEach(() => resetClientRegiments());

  it("closes and opens the Regiments page", () => {
    rivalAt("foe");
    const open = vi.fn();
    installPanelLinks(document, open);
    const overlay = page();
    const closed = vi.fn();
    overlay.querySelector("[data-trade-cancel]")!.addEventListener("click", closed);
    show(overlay);
    show(overlay);
    expect(link(overlay)).toHaveLength(1);
    expect(link(overlay)[0]!.textContent).toBe("March on them · 9 tiles north ›");
    link(overlay)[0]!.click();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith("regiments");
    expect(marchRival()).toBe("foe");
  });

  it("shows only for the nearest rival an army can walk to", () => {
    const overlay = page();
    rivalAt("other");
    show(overlay);
    expect(link(overlay)).toHaveLength(0);
    rivalAt("foe");
    show(overlay);
    expect(link(overlay)).toHaveLength(1);
    rivalAt("foe", true);
    show(overlay);
    expect(link(overlay)).toHaveLength(0);
  });
});
