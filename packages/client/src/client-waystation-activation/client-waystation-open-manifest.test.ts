import { describe, expect, it, vi } from "vitest";
import { eventLogDepsFromClientState } from "./client-waystation-activation-catchup.js";

describe("Open on a waystation's Manifest", () => {
  // It set the selected tech but no panel, so the card closed and nothing opened (2026-12-29).
  it("opens the Manifest panel on that tech", () => {
    const state = { activePanel: null, techUiSelectedId: "", techDetailOpen: false, domainDetailOpen: true, techCatalog: [] } as unknown as Parameters<typeof eventLogDepsFromClientState>[0];
    const renderHud = vi.fn();
    eventLogDepsFromClientState(state, () => {}, renderHud).onViewTech("custody");
    expect(state).toMatchObject({ activePanel: "tech", techUiSelectedId: "custody", techDetailOpen: true, domainDetailOpen: false });
    expect(renderHud).toHaveBeenCalledOnce();
  });
});
