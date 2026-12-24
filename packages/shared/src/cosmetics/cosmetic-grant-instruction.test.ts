import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  HOSTED_COSMETIC_GRANT_AUDIENCE,
  HOSTED_COSMETIC_GRANT_PATH,
  HOSTED_COSMETIC_OWNERSHIP_AUDIENCE,
  HOSTED_COSMETIC_OWNERSHIP_PATH,
  parseCosmeticGrantInstruction,
  parseCosmeticOwnershipAnswer,
  parseCosmeticOwnershipQuery
} from "./cosmetic-grant-instruction.js";

const caddyfile = readFileSync(fileURLToPath(new URL("../../../../deploy/Caddyfile", import.meta.url)), "utf8");

describe("cosmetic grant route", () => {
  it("is not under a path Caddy sends to the hosting service", () => {
    // Every `handle <prefix>*` that proxies to the hosting upstream.
    const hostingPrefixes = [...caddyfile.matchAll(/handle\s+(\S+)\*\s*\{\s*reverse_proxy\s+\{\$BE_HOSTING_UPSTREAM\}/g)].map((match) => match[1] ?? "");
    expect(hostingPrefixes).toContain("/hosting/");
    for (const prefix of hostingPrefixes) {
      expect(HOSTED_COSMETIC_GRANT_PATH.startsWith(prefix)).toBe(false);
      expect(HOSTED_COSMETIC_OWNERSHIP_PATH.startsWith(prefix)).toBe(false);
    }
  });

  it("parses a well-formed instruction and refuses others", () => {
    const instruction = { action: "grant", accountUid: "uid-1", productId: "count-standard", grantRef: "order-1" };
    expect(parseCosmeticGrantInstruction(instruction)).toEqual(instruction);
    expect(parseCosmeticGrantInstruction({ ...instruction, action: "gift" })).toBeUndefined();
    expect(parseCosmeticGrantInstruction({ ...instruction, grantRef: "" })).toBeUndefined();
  });

  it("keeps the ownership question apart from a grant, and parses only well-formed questions and answers", () => {
    expect(HOSTED_COSMETIC_OWNERSHIP_AUDIENCE).not.toBe(HOSTED_COSMETIC_GRANT_AUDIENCE);
    expect(parseCosmeticOwnershipQuery({ accountUid: "uid-1" })).toEqual({ accountUid: "uid-1" });
    expect(parseCosmeticOwnershipQuery({ accountUid: "" })).toBeUndefined();
    expect(parseCosmeticOwnershipQuery("uid-1")).toBeUndefined();
    expect(parseCosmeticOwnershipAnswer({ ok: true, owned: ["crest-nova"] })).toEqual(["crest-nova"]);
    expect(parseCosmeticOwnershipAnswer({ ok: true, owned: [] })).toEqual([]);
    expect(parseCosmeticOwnershipAnswer({ ok: false, owned: [] })).toBeUndefined();
    expect(parseCosmeticOwnershipAnswer({ ok: true, owned: [1] })).toBeUndefined();
    expect(parseCosmeticOwnershipAnswer({ ok: true })).toBeUndefined();
  });
});
