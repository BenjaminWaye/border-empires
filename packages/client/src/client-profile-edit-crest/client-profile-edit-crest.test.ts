// @vitest-environment happy-dom
import { ClientMessageSchema, type CosmeticId, type CrestCosmeticId, type PlayerCosmeticSelection } from "@border-empires/shared";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { BreakPactSheetOptions } from "../client-break-pact-sheet/client-break-pact-sheet.js";
import { bindProfileEditModal, profileEditModalHtml } from "../client-hud/client-hud-profile-edit-overlay.js";
import { settleProfileEditOutcome } from "../client-profile-edit-outcome/client-profile-edit-outcome.js";
import { CREST_SAVE_NO_REPLY, crestEditorHtml, settleCrestSaveFromError, settleCrestSaveFromState } from "./client-profile-edit-crest.js";

// The House crest is chosen in the Edit Name, Colour & Crest dialog (owner,
// 2026-11-27) and saved with its Save button, closing only on the gateway's answer.

const makeState = (selection?: PlayerCosmeticSelection) => ({
  meName: "Harrow",
  me: "me",
  playerColors: new Map([["me", "#38b000"]]),
  playerNames: new Map<string, string>(),
  suggestedColors: ["#38b000", "#f59e0b"],
  playerCosmetics: new Map<string, PlayerCosmeticSelection>(selection ? [["me", selection]] : []),
  ownedCosmetics: [] as CosmeticId[],
  authSessionReady: true,
  authIsGuest: false
});

const mount = (state = makeState(), send = vi.fn((_payload: unknown, _message?: string) => true), wantedCrest?: CrestCosmeticId) => {
  const overlayEl = document.createElement("div");
  overlayEl.innerHTML = profileEditModalHtml(state);
  document.body.appendChild(overlayEl);
  const confirms: BreakPactSheetOptions[] = [];
  const onClose = vi.fn();
  bindProfileEditModal({
    state, overlayEl, sendGameMessage: send, pushFeed: vi.fn(), wantedCrest,
    updateFirebaseDisplayName: vi.fn().mockResolvedValue(undefined),
    setPendingDisplayNameChange: vi.fn(), setPendingColorChange: vi.fn(), onClose,
    showConfirm: (options) => { confirms.push(options); options.onConfirm(); return true; },
    hideConfirm: vi.fn()
  });
  const q = <T extends Element>(selector: string): T => overlayEl.querySelector<T>(selector) as T;
  const status = (): string => q<HTMLElement>("[data-profile-edit-status]").textContent ?? "";
  return { overlayEl, send, onClose, confirms, q, status };
};

const flush = async (): Promise<void> => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("crest in the Edit Name, Colour & Crest dialog", () => {
  it("previews the emblem in the chosen colour and crest", () => {
    const { q } = mount(makeState({ crest: "crest-cog" }));
    const preview = q<HTMLElement>("[data-profile-edit-preview]");
    expect(preview.querySelector("svg")).not.toBeNull();
    q<HTMLButtonElement>('[data-profile-edit-crest=""]').click();
    expect(preview.textContent).toBe("H");
    q<HTMLButtonElement>('[data-profile-edit-crest="crest-kraken"]').click();
    expect(preview.querySelector("svg")).not.toBeNull();
    expect(q('[data-profile-edit-crest="crest-kraken"]').getAttribute("aria-pressed")).toBe("true");
    const color = q<HTMLInputElement>("[data-profile-edit-color]");
    color.value = "#3b82f6";
    color.dispatchEvent(new Event("input"));
    expect(preview.querySelector('path[fill="#3b82f6"]')).not.toBeNull();
    // The picker's emblems follow the colour too.
    expect(q('[data-profile-edit-crest="crest-stag"] path[fill="#3b82f6"]')).not.toBeNull();
  });

  // Owner rule 2026-11-27: the crest also changes once per Sector Contest, so it is confirmed like the name and colour.
  it("confirms a crest-only change as once per contest, and closes on the server's answer", async () => {
    const { q, send, onClose, confirms, status } = mount();
    q<HTMLButtonElement>('[data-profile-edit-crest="crest-stag"]').click();
    q<HTMLButtonElement>("[data-profile-edit-save]").click();
    await flush();
    expect(confirms.map((c) => c.consequences)).toEqual([["Crest"]]);
    expect(send.mock.calls.map(([payload]) => payload)).toEqual([{ type: "SET_COSMETIC", slot: "crest", cosmeticId: "crest-stag" }]);
    expect(status()).toBe("Saving…");
    expect(onClose).not.toHaveBeenCalled();
    settleCrestSaveFromState({ type: "COSMETICS_STATE", owned: [], selected: { crest: "crest-stag" } });
    await flush();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("lists the crest on the once-per-contest confirmation when the name changes too, and saves both", async () => {
    const { q, send, confirms, onClose } = mount(makeState({ crest: "crest-cog" }));
    q<HTMLInputElement>("[data-profile-edit-name]").value = "Harrowgate";
    q<HTMLButtonElement>('[data-profile-edit-crest=""]').click();
    q<HTMLButtonElement>("[data-profile-edit-save]").click();
    await flush();
    expect(confirms[0]?.consequences).toEqual(["Name: Harrowgate", "Crest"]);
    // The crest goes once the server has confirmed the name (client-profile-edit-outcome.ts).
    expect(send.mock.calls.map(([payload]) => (payload as { type: string }).type)).toEqual(["SET_PROFILE"]);
    settleProfileEditOutcome({ ok: true });
    await flush();
    expect(send.mock.calls.map(([payload]) => (payload as { type: string }).type)).toEqual(["SET_PROFILE", "SET_COSMETIC"]);
    expect(send.mock.calls[1]?.[0]).toEqual({ type: "SET_COSMETIC", slot: "crest", cosmeticId: null });
    settleCrestSaveFromState({ type: "COSMETICS_STATE", owned: [], selected: {} });
    await flush();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("still saves the crest when the server refuses the name, and shows both outcomes", async () => {
    const { q, send, onClose, status } = mount(makeState({ crest: "crest-cog" }));
    q<HTMLInputElement>("[data-profile-edit-name]").value = "Harrowgate";
    q<HTMLButtonElement>('[data-profile-edit-crest="crest-stag"]').click();
    q<HTMLButtonElement>("[data-profile-edit-save]").click();
    await flush();
    settleProfileEditOutcome({ ok: false, reason: "Name taken" });
    await flush();
    expect(send.mock.calls.map(([payload]) => payload)).toEqual([
      expect.objectContaining({ type: "SET_PROFILE" }),
      { type: "SET_COSMETIC", slot: "crest", cosmeticId: "crest-stag" }
    ]);
    settleCrestSaveFromState({ type: "COSMETICS_STATE", owned: [], selected: { crest: "crest-stag" } });
    await flush();
    expect(status()).toBe("Name taken · Crest saved");
    expect(q<HTMLButtonElement>("[data-profile-edit-save]").disabled).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("says the crest was not saved either when the name is refused and the crest is too", async () => {
    const { q, status } = mount(makeState({ crest: "crest-cog" }));
    q<HTMLInputElement>("[data-profile-edit-name]").value = "Harrowgate";
    q<HTMLButtonElement>('[data-profile-edit-crest="crest-stag"]').click();
    q<HTMLButtonElement>("[data-profile-edit-save]").click();
    await flush();
    settleProfileEditOutcome({ ok: false, reason: "Name taken" });
    await flush();
    settleCrestSaveFromError("COSMETIC_RATE_LIMITED", "", "crest");
    await flush();
    expect(status()).toBe("Name taken · Wait a moment, then save again.");
  });

  it("shows the server's refusal and stays open", async () => {
    const { q, onClose, status } = mount();
    q<HTMLButtonElement>('[data-profile-edit-crest="crest-key"]').click();
    q<HTMLButtonElement>("[data-profile-edit-save]").click();
    await flush();
    settleCrestSaveFromError("COSMETIC_RATE_LIMITED", "", "crest");
    await flush();
    expect(status()).toBe("Wait a moment, then save again.");
    expect(q<HTMLButtonElement>("[data-profile-edit-save]").disabled).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  // Playtest 2026-12-28: Wear opened the dialog with the found crest not picked.
  it("opens on the crest asked for, ready to save", async () => {
    const { q, send, confirms } = mount({ ...makeState({ crest: "crest-cog" }), ownedCosmetics: ["crest-world-engine"] }, undefined, "crest-world-engine");
    expect(q('[data-profile-edit-crest="crest-world-engine"]').getAttribute("aria-pressed")).toBe("true");
    expect(q('[data-profile-edit-crest="crest-cog"]').getAttribute("aria-pressed")).toBe("false");
    expect(send).not.toHaveBeenCalled();
    q<HTMLButtonElement>("[data-profile-edit-save]").click();
    await flush();
    expect(confirms).toHaveLength(1);
    expect(send.mock.calls[0]?.[0]).toEqual({ type: "SET_COSMETIC", slot: "crest", cosmeticId: "crest-world-engine" });
  });

  it("keeps the current crest when the one asked for can't be picked", () => {
    const { q } = mount(makeState({ crest: "crest-cog" }), undefined, "crest-world-engine");
    expect(q('[data-profile-edit-crest="crest-cog"]').getAttribute("aria-pressed")).toBe("true");
  });

  // Same playtest: the gateway refused the message itself, and the dialog said nothing.
  it("says so at once when the gateway cannot read the crest it was sent", async () => {
    const { q, onClose, status } = mount();
    q<HTMLButtonElement>('[data-profile-edit-crest="crest-key"]').click();
    q<HTMLButtonElement>("[data-profile-edit-save]").click();
    await flush();
    settleCrestSaveFromError("BAD_MSG", '[{"code":"too_small","path":["x"]}]', undefined);
    await flush();
    expect(status()).toBe("Saving…"); // another message's refusal
    // The text the gateway sends: its schema error for the message (gateway-app.ts).
    const refused = ClientMessageSchema.safeParse({ type: "SET_COSMETIC", slot: "crest", cosmeticId: "x".repeat(25) });
    settleCrestSaveFromError("BAD_MSG", refused.error?.message ?? "", undefined);
    await flush();
    expect(status()).toBe("Crest not saved.");
    expect(q<HTMLButtonElement>("[data-profile-edit-save]").disabled).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  // The result line sat after the crests, under the pinned Save bar: off screen on a phone.
  it("shows the result beside Save, in the bar that stays on screen", () => {
    const { q } = mount();
    expect(q("[data-profile-edit-status]").closest(".profile-edit-actions")).toBe(q("[data-profile-edit-save]").closest(".profile-edit-actions"));
  });

  it("ignores other errors and says so when the server never answers", async () => {
    vi.useFakeTimers();
    const { q, onClose, status } = mount();
    q<HTMLButtonElement>('[data-profile-edit-crest="crest-key"]').click();
    q<HTMLButtonElement>("[data-profile-edit-save]").click();
    await flush();
    settleCrestSaveFromError("COLOR_TAKEN", "taken", undefined);
    // A cosmetics refusal for another slot (or naming no slot) is not the crest's.
    settleCrestSaveFromError("COSMETIC_NOT_OWNED", "Not owned", "musterFlag");
    settleCrestSaveFromError("COSMETIC_RATE_LIMITED", "", undefined);
    expect(status()).toBe("Saving…");
    await vi.advanceTimersByTimeAsync(15_000);
    expect(status()).toBe(CREST_SAVE_NO_REPLY);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("says Not sent when the crest cannot be sent", async () => {
    const { q, status, onClose } = mount(makeState(), vi.fn(() => false));
    q<HTMLButtonElement>('[data-profile-edit-crest="crest-key"]').click();
    q<HTMLButtonElement>("[data-profile-edit-save]").click();
    await flush();
    expect(status()).toBe("Not sent");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("reports No changes when nothing was changed", () => {
    const { q, status, send } = mount(makeState({ crest: "crest-cog" }));
    q<HTMLButtonElement>("[data-profile-edit-save]").click();
    expect(status()).toBe("No changes");
    expect(send).not.toHaveBeenCalled();
  });

  it("escapes the colour in the preview's style attribute", () => {
    const state = makeState();
    state.playerColors.set("me", '#fff" onmouseover="x');
    const host = document.createElement("div");
    host.innerHTML = crestEditorHtml(state);
    expect(host.querySelector("[data-profile-edit-preview]")?.getAttribute("onmouseover")).toBeNull();
  });
});
