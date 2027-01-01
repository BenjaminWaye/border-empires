// What the battle screen reads off the attack sheet it covers (the sheet still owns every choice).
import type { BattleEffort, BattleFlagOrder, BattleFlagSpot, BattleFolds, BattleScope } from "./client-hud-v2-battle.js";

export const SHEET = ".effort-confirm-overlay";

/** The sheet's effort buttons, with the line under each. */
export const sheetEfforts = (root: ParentNode = document): BattleEffort[] =>
  Array.from(root.querySelectorAll<HTMLButtonElement>(`${SHEET} [data-effort-preset]`)).map((btn) => ({
    key: btn.dataset.effortPreset ?? "",
    label: btn.querySelector("span")?.textContent ?? btn.dataset.effortPreset ?? "",
    amount: Number(btn.dataset.effortAmount ?? 0),
    note: btn.querySelector("small")?.textContent ?? "",
    active: btn.classList.contains("is-active")
  }));

/** The sheet's This tile / All N connected switch (only there when the target has a connected region). */
export const sheetScopes = (root: ParentNode = document): BattleScope[] =>
  Array.from(root.querySelectorAll<HTMLButtonElement>(`${SHEET} [data-target-scope]`)).map((btn) => ({
    index: btn.dataset.targetScope ?? "",
    label: btn.querySelector(".effort-seg-name")?.textContent?.trim() ?? "",
    detail: btn.querySelector("small")?.textContent ?? "",
    active: btn.classList.contains("is-active")
  }));

/** The sheet's Flag distance switch (only there when the attack raises a new flag). */
export const sheetFlagSpots = (root: ParentNode = document): BattleFlagSpot[] =>
  Array.from(root.querySelectorAll<HTMLButtonElement>(`${SHEET} [data-flag-spot]`)).map((btn) => ({
    index: btn.dataset.flagSpot ?? "",
    label: btn.querySelector(".effort-seg-name")?.textContent?.trim() ?? "",
    detail: btn.querySelector("small")?.textContent ?? "",
    tone: btn.dataset.tone ?? "",
    hint: btn.title,
    active: btn.classList.contains("is-active")
  }));

/** The sheet's "Then the flag" row (only there when the attack raises a new flag). */
export const sheetFlagOrders = (root: ParentNode = document): BattleFlagOrder[] =>
  Array.from(root.querySelectorAll<HTMLButtonElement>(`${SHEET} [data-flag-order]`)).map((btn) => ({
    index: btn.dataset.flagOrder ?? "",
    label: btn.querySelector(".effort-seg-name")?.textContent?.trim() ?? "",
    hint: btn.title,
    active: btn.classList.contains("is-active")
  }));

/** The sheet's two folds: its small print and the new flag's choices. */
export const sheetFolds = (root: ParentNode = document): BattleFolds => {
  const details = root.querySelector<HTMLElement>(`${SHEET} [data-effort-details]:not([hidden])`);
  const flag = root.querySelector<HTMLDetailsElement>(`${SHEET} [data-effort-flag-fold]`);
  return {
    details: details ? { label: details.textContent ?? "Details", open: details.getAttribute("aria-expanded") === "true" } : undefined,
    flag: flag ? { label: flag.querySelector("summary")?.textContent ?? "New flag", open: flag.open } : undefined
  };
};
