// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { HouseChargeView, HouseChargesPayload } from "@border-empires/shared";
import { resetHouseChargesBubbleForTests, syncHouseChargesBubble } from "./client-house-charges-bubble.js";
import { houseChargesDockHidden, houseChargesDockSettingHtml, resetHouseChargesDockSettingForTests } from "./client-house-charges-dock-setting.js";

const charge = (id: string, kept: boolean): HouseChargeView => ({
  id,
  kind: "SURVEY",
  title: `Survey ${id}`,
  rarity: "COMMON",
  renown: 1,
  kept,
  held: kept,
  size: 0,
  searchCircle: { x: 5, y: 5, radius: 10 },
  targets: []
});
// A keep the House chose (not the first two), so the deal counts as opened and the cards dock.
const opened: HouseChargesPayload = { type: "HOUSE_CHARGES", dealtAt: 1_000, choiceClosesAt: 90_000, charges: [charge("a", false), charge("b", true), charge("c", true)] };
const unopened: HouseChargesPayload = { type: "HOUSE_CHARGES", dealtAt: 2_000, choiceClosesAt: 90_000, charges: [charge("a", true), charge("b", true), charge("c", false)] };
const root = () => document.getElementById("house-charges-bubble");

const toggle = (): HTMLInputElement => {
  document.body.insertAdjacentHTML("beforeend", `<div id="settings">${houseChargesDockSettingHtml()}</div>`);
  return document.querySelector<HTMLInputElement>("[data-settings-house-charges-dock]")!;
};

// Android playtest 2026-12-07: "I still see the house charges floating icon ... why can't I hide them?"
describe("hiding the docked House Charge cards", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.body.innerHTML = "";
    resetHouseChargesBubbleForTests();
    resetHouseChargesDockSettingForTests();
  });

  it("shows the docked cards by default", () => {
    expect(toggle().checked).toBe(true);
    syncHouseChargesBubble({ houseCharges: opened, activePanel: null }, 3_000, false, () => {});
    expect(root()?.querySelector(".hcb-orb.is-docked")).not.toBeNull();
  });

  it("turning the setting off takes the docked cards off the map, and it survives a reload", () => {
    syncHouseChargesBubble({ houseCharges: opened, activePanel: null }, 3_000, false, () => {});
    const input = toggle();
    input.checked = false;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    syncHouseChargesBubble({ houseCharges: opened, activePanel: null }, 3_250, false, () => {});
    expect(root()).toBeNull();
    resetHouseChargesDockSettingForTests();
    expect(houseChargesDockHidden()).toBe(true);
  });

  it("still announces a deal that has not been opened", () => {
    const input = toggle();
    input.checked = false;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    syncHouseChargesBubble({ houseCharges: unopened, activePanel: null }, 3_000, false, () => {});
    expect(root()?.querySelector(".hcb-speech")).not.toBeNull();
  });
});
