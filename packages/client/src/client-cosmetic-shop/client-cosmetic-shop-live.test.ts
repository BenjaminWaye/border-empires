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

describe("the shop's live pictures", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("draws the flag and the guard, the aether-age looks' two pairs and the Void Legion set's two pictures, in the House colour on the pitch", async () => {
    const { shop, mounted } = mountShop();
    await shop.open();
    expect(mounted.map((m) => m.kind).sort()).toEqual(["flag", "guard", "look-flags", "look-guards", "set-diorama", "set-flags"]);
    expect(mounted.every((m) => m.color === "#2e86c1" && !m.disposed)).toBe(true);
  });

  it("stops them when the page moves on or closes", async () => {
    const { shop, mounted } = mountShop();
    await shop.open();
    document.querySelector<HTMLElement>("[data-shop-claim]")?.click();
    // The confirm step has no pictures: all are stopped, none started.
    expect(mounted).toHaveLength(6);
    expect(mounted.every((m) => m.disposed)).toBe(true);
    document.querySelector<HTMLElement>("[data-shop-back]")?.click();
    expect(mounted).toHaveLength(12);
    document.querySelector<HTMLElement>("[data-shop-close]")?.click();
    expect(mounted.every((m) => m.disposed)).toBe(true);
  });
});
