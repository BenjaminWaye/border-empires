// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";

import type { ShopApi } from "./client-cosmetic-shop-api.js";
import { mountCosmeticShopPanel, type ShopLivePreview } from "./client-cosmetic-shop-panel.js";

const api = {
  load: async () => ({ ok: true as const, salesOpen: true, orders: [] }),
  buy: async () => ({ ok: false as const, code: "x", message: "x" })
} as unknown as ShopApi;

const mountShop = (owned: string[] = []) => {
  const mounted: { kind: ShopLivePreview; color: string; disposed: boolean }[] = [];
  const shop = mountCosmeticShopPanel({
    api,
    ownedCosmetics: () => owned,
    houseName: () => "Brassmoor",
    houseColor: () => "#2e86c1",
    mountLivePreview: (kind, _slot, color) => {
      const entry = { kind, color, disposed: false };
      mounted.push(entry);
      return { dispose: () => { entry.disposed = true; } };
    },
    openLooks: () => undefined,
    navigate: () => undefined,
    pageIsLocal: true,
    whenAuthReady: async () => undefined
  });
  return { shop, mounted };
};

const press = (selector: string): void => document.querySelector<HTMLElement>(selector)?.click();

describe("the shop's live pictures", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("runs none on the shelves, so opening the Court opens no WebGL context", async () => {
    const { shop, mounted } = mountShop();
    await shop.open();
    expect(document.querySelectorAll(".shop-card").length).toBeGreaterThan(0);
    expect(mounted).toEqual([]);
  });

  it("draws a product's own live pictures on its page, in the House colour, and stops them on the way back or on close", async () => {
    const { shop, mounted } = mountShop();
    await shop.open();
    press('[data-shop-open="set-void-legion"]');
    expect(mounted.map((m) => m.kind)).toEqual(["set-diorama", "set-flags"]);
    expect(mounted.every((m) => m.color === "#2e86c1" && !m.disposed)).toBe(true);
    press("[data-shop-back]");
    expect(mounted.every((m) => m.disposed)).toBe(true);
    press('[data-shop-open="flag-warp-chevron"]');
    expect(mounted.at(-1)?.kind).toBe("look-flag-warp-chevron");
    press("[data-shop-close]");
    expect(mounted.every((m) => m.disposed)).toBe(true);
  });

  it("draws one picture for a single look, and none for a crest", async () => {
    const { shop, mounted } = mountShop();
    await shop.open(undefined, "ancillaries-void-plate");
    expect(mounted.map((m) => m.kind)).toEqual(["look-ancillaries-void-plate"]);
    await shop.open(undefined, "crest-phoenix");
    expect(mounted.filter((m) => !m.disposed)).toEqual([]);
  });
});
