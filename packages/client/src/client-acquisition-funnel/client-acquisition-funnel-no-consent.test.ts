// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

import { KNOWN_PLAYER_STORAGE_KEY, VISITOR_ID_STORAGE_KEY, startClientAcquisitionFunnel } from "./client-acquisition-funnel.js";

describe("client acquisition funnel where nobody is asked (native apps, staging)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("sends nothing and removes ids an earlier build stored", () => {
    const sendBeacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", { value: sendBeacon, configurable: true });
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response());
    window.localStorage.setItem(VISITOR_ID_STORAGE_KEY, "old");
    window.localStorage.setItem(KNOWN_PLAYER_STORAGE_KEY, "1");
    const button = document.createElement("button");
    startClientAcquisitionFunnel({ firebaseAuth: undefined, analytics: () => undefined, consent: undefined, wsUrl: "wss://gw.example/ws", methodButtons: [{ button, method: "password" }] });
    button.click();
    expect(sendBeacon).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(VISITOR_ID_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(KNOWN_PLAYER_STORAGE_KEY)).toBeNull();
  });
});
