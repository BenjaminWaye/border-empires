import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

import { InMemoryAccountCosmeticsStore, type AccountCosmeticsStore } from "./account-cosmetics-store.js";
import { SqliteAccountCosmeticsStore } from "./sqlite-account-cosmetics-store.js";

// Vitest can't resolve `node:sqlite` statically; same createRequire
// workaround as sqlite-sector-waitlist-store.test.ts.
type Database = ConstructorParameters<typeof SqliteAccountCosmeticsStore>[0];
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as { DatabaseSync: new (path: string) => Database };

const stores: Array<[string, () => AccountCosmeticsStore]> = [
  ["in-memory", () => new InMemoryAccountCosmeticsStore()],
  ["sqlite", () => {
    const store = new SqliteAccountCosmeticsStore(new DatabaseSync(":memory:"), () => 1_000);
    store.applySchema();
    store.applySchema(); // safe to run on every boot
    return store;
  }]
];

describe.each(stores)("%s account cosmetics store", (_name, create) => {
  it("revokes by grant reference only what that grant gave, and keeps it shown otherwise", async () => {
    const store = create();
    await store.grant("p1", "flag-high-noble", "admin");
    await store.setSelection("p1", "musterFlag", "flag-high-noble");
    // A later purchase does not replace the earlier grant, so its refund takes nothing back.
    await store.grant("p1", "flag-high-noble", "order-1");
    await store.grant("p1", "ancillaries-lancet-guard", "order-1");
    expect(await store.revoke("p1", "flag-high-noble", "order-1")).toEqual({ revoked: false });
    expect(await store.revoke("p1", "ancillaries-lancet-guard", "order-1")).toEqual({ revoked: true });
    expect(await store.listOwned("p1")).toEqual(["flag-high-noble"]);
    expect((await store.getSelection("p1")).musterFlag).toBe("flag-high-noble");
  });

  // Regression (PR #3332 review): Void plate is sold alone and inside the Void
  // Legion set. Refunding the solo order took it away although the paid set
  // still covered it, because a second grant of an owned cosmetic was dropped.
  it("keeps a cosmetic two orders granted when only one of them is refunded", async () => {
    const store = create();
    await store.grant("p1", "ancillaries-void-plate", "order-solo");
    await store.setSelection("p1", "ancillaries", "ancillaries-void-plate");
    expect(await store.grant("p1", "ancillaries-void-plate", "order-set")).toEqual({ newlyGranted: false });
    expect(await store.revoke("p1", "ancillaries-void-plate", "order-solo")).toEqual({ revoked: false });
    expect(await store.listOwned("p1")).toEqual(["ancillaries-void-plate"]);
    expect((await store.getSelection("p1")).ancillaries).toBe("ancillaries-void-plate");
    expect(await store.revoke("p1", "ancillaries-void-plate", "order-set")).toEqual({ revoked: true });
    expect(await store.listOwned("p1")).toEqual([]);
    expect((await store.getSelection("p1")).ancillaries).toBeUndefined();
  });

  it("forgets every grant when revoked without a reference", async () => {
    const store = create();
    await store.grant("p1", "ancillaries-void-plate", "order-solo");
    await store.grant("p1", "ancillaries-void-plate", "order-set");
    expect(await store.revoke("p1", "ancillaries-void-plate")).toEqual({ revoked: true });
    expect(await store.listOwned("p1")).toEqual([]);
    await store.grant("p1", "ancillaries-void-plate", "order-new");
    expect(await store.revoke("p1", "ancillaries-void-plate", "order-new")).toEqual({ revoked: true });
  });

  it("lists each grant with the reference it was granted under, per account", async () => {
    const store = create();
    expect(await store.listGrants("p1")).toEqual([]);
    await store.grant("p1", "flag-high-noble", "admin");
    await store.grant("p1", "flag-aether-circuit", "waystation:s1:3,4");
    await store.grant("p1", "flag-aether-circuit", "waystation:s1:9,9"); // already owned: keeps the first reference
    await store.grant("p2", "ancillaries-void-plate", "waystation:s1:5,5");
    const grants = await store.listGrants("p1");
    expect(grants).toHaveLength(2);
    expect(grants).toEqual(expect.arrayContaining([
      { cosmeticId: "flag-high-noble", grantRef: "admin" },
      { cosmeticId: "flag-aether-circuit", grantRef: "waystation:s1:3,4" }
    ]));
    await store.revoke("p1", "flag-high-noble");
    expect(await store.listGrants("p1")).toEqual([{ cosmeticId: "flag-aether-circuit", grantRef: "waystation:s1:3,4" }]);
  });

  it("remembers the contest each slot last changed in, per account", async () => {
    const store = create();
    expect(await store.slotChangedSeasonId("p1", "crest")).toBeUndefined();
    await store.recordSlotChange("p1", "crest", "s1");
    await store.recordSlotChange("p1", "crest", "s2");
    expect(await store.slotChangedSeasonId("p1", "crest")).toBe("s2");
    expect(await store.slotChangedSeasonId("p2", "crest")).toBeUndefined();
    expect(await store.slotChangedSeasonId("p1", "musterFlag")).toBeUndefined();
  });

  it("starts with nothing owned and the default look", async () => {
    const store = create();
    expect(await store.listOwned("p1")).toEqual([]);
    expect(await store.getSelection("p1")).toEqual({});
    expect(await store.listSelections(10, "paid")).toEqual({ selections: [], truncated: false });
    expect(await store.counts()).toEqual({ owned: 0, selected: 0 });
  });

  it("grants once per account and cosmetic", async () => {
    const store = create();
    expect(await store.grant("p1", "flag-high-noble", "admin")).toEqual({ newlyGranted: true });
    expect(await store.grant("p1", "flag-high-noble", "admin")).toEqual({ newlyGranted: false });
    expect(await store.listOwned("p1")).toEqual(["flag-high-noble"]);
    expect(await store.listOwned("p2")).toEqual([]);
  });

  it("stores the chosen cosmetic for a slot and clears it with null", async () => {
    const store = create();
    expect(await store.setSelection("p1", "musterFlag", "flag-high-noble")).toEqual({ musterFlag: "flag-high-noble" });
    expect(await store.setSelection("p1", "musterFlag", "flag-high-noble")).toEqual({ musterFlag: "flag-high-noble" });
    expect(await store.counts()).toEqual({ owned: 0, selected: 1 });
    expect(await store.setSelection("p1", "musterFlag", null)).toEqual({});
    expect(await store.getSelection("p1")).toEqual({});
    expect(await store.counts()).toEqual({ owned: 0, selected: 0 });
  });

  it("revoking removes ownership and stops the account showing it", async () => {
    const store = create();
    await store.grant("p1", "flag-high-noble", "admin");
    await store.setSelection("p1", "musterFlag", "flag-high-noble");
    expect(await store.revoke("p1", "flag-high-noble")).toEqual({ revoked: true });
    expect(await store.revoke("p1", "flag-high-noble")).toEqual({ revoked: false });
    expect(await store.listOwned("p1")).toEqual([]);
    expect(await store.getSelection("p1")).toEqual({});
  });

  it("lists accounts with a non-default look, up to the limit", async () => {
    const store = create();
    await store.setSelection("p1", "musterFlag", "flag-high-noble");
    await store.setSelection("p2", "musterFlag", "flag-high-noble");
    await store.setSelection("p3", "musterFlag", "flag-high-noble");
    await store.setSelection("p3", "musterFlag", null);
    const all = await store.listSelections(10, "paid");
    expect(all.truncated).toBe(false);
    expect(new Map(all.selections)).toEqual(new Map([
      ["p1", { musterFlag: "flag-high-noble" }],
      ["p2", { musterFlag: "flag-high-noble" }]
    ]));
    const capped = await store.listSelections(1, "paid");
    expect(capped.truncated).toBe(true);
    expect(capped.selections).toHaveLength(1);
  });

  it("lists crest-only accounts apart from accounts with a paid look, so crests never fill the paid list", async () => {
    const store = create();
    await store.setSelection("a-crest", "crest", "crest-anchor");
    await store.setSelection("b-crest", "crest", "crest-key");
    await store.setSelection("z-paid", "musterFlag", "flag-high-noble");
    await store.setSelection("z-paid", "crest", "crest-stag");
    expect(await store.listSelections(1, "paid")).toEqual({ selections: [["z-paid", { musterFlag: "flag-high-noble", crest: "crest-stag" }]], truncated: false });
    const crests = await store.listSelections(1, "freeOnly");
    expect(crests.truncated).toBe(true);
    expect(crests.selections).toEqual([["a-crest", { crest: "crest-anchor" }]]);
  });

  it("revoking a free crest leaves it shown", async () => {
    const store = create();
    await store.setSelection("p1", "crest", "crest-anchor");
    expect(await store.revoke("p1", "crest-anchor")).toEqual({ revoked: false });
    expect(await store.getSelection("p1")).toEqual({ crest: "crest-anchor" });
  });
});

describe("sqlite account cosmetics store across a restart", () => {
  it("keeps a House crest beside the other slots when the database is reopened", async () => {
    const db = new DatabaseSync(":memory:");
    const first = new SqliteAccountCosmeticsStore(db, () => 1_000);
    first.applySchema();
    await first.setSelection("p1", "crest", "crest-lighthouse");
    await first.setSelection("p1", "musterFlag", "flag-high-noble");
    const reopened = new SqliteAccountCosmeticsStore(db, () => 2_000);
    reopened.applySchema();
    expect(await reopened.getSelection("p1")).toEqual({ musterFlag: "flag-high-noble", crest: "crest-lighthouse" });
    expect((await reopened.listSelections(10, "paid")).selections).toEqual([["p1", { musterFlag: "flag-high-noble", crest: "crest-lighthouse" }]]);
  });
});
