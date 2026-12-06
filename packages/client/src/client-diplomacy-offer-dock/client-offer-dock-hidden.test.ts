// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";

import { createHiddenOfferStore, OFFER_DOCK_HIDDEN_REFRESH_MS, OFFER_DOCK_HIDDEN_TTL_MS } from "./client-offer-dock-hidden.js";

const DAY = 24 * 60 * 60_000;

describe("hidden offer store", () => {
  beforeEach(() => window.localStorage.clear());

  // Review regression: fealty offers never expire, so a fixed 8-day clock from the hide brought a
  // still-pending one back over the map.
  it("keeps a still-pending offer hidden past the TTL while the dock keeps listing it", () => {
    const store = createHiddenOfferStore();
    store.hide("me", "fealty-1", 0);
    for (let now = DAY; now <= 20 * DAY; now += DAY) expect(store.has("me", "fealty-1", now)).toBe(true);
    expect(createHiddenOfferStore().has("me", "fealty-1", 20 * DAY + OFFER_DOCK_HIDDEN_REFRESH_MS)).toBe(true);
  });

  it("forgets an offer once it has gone unlisted for the TTL", () => {
    const store = createHiddenOfferStore();
    store.hide("me", "t1", 0);
    expect(createHiddenOfferStore().has("me", "t1", OFFER_DOCK_HIDDEN_TTL_MS)).toBe(false);
  });

  // Review regression: each tab wrote its own in-memory set back, erasing the other tab's hides.
  it("merges hides from two tabs instead of overwriting them", () => {
    const tabA = createHiddenOfferStore();
    const tabB = createHiddenOfferStore();
    expect(tabA.has("me", "x", 0)).toBe(false);
    tabB.hide("me", "x", 0);
    tabA.hide("me", "y", 1);
    const reloaded = createHiddenOfferStore();
    expect(reloaded.has("me", "x", 2)).toBe(true);
    expect(reloaded.has("me", "y", 2)).toBe(true);
  });

  it("keeps players apart", () => {
    const store = createHiddenOfferStore();
    store.hide("me", "t1", 0);
    expect(store.has("other", "t1", 1)).toBe(false);
    expect(store.has("me", "t1", 1)).toBe(true);
  });
});
