import type { CosmeticId } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { profileCourtFields, profileCourtHtml } from "../client-hud-v2/client-hud-v2-profile-court.js";
import { renderSeasonLobbyPanelHtml } from "../client-season-lobby-panel.js";
import { crestsForSale, isCount, shopOpenTo, titleClaimOpen } from "./client-cosmetic-shop-entry.js";

const COUNT: CosmeticId[] = ["flag-high-noble", "ancillaries-lancet-guard"];
const player = { ownedCosmetics: [] as CosmeticId[], authSessionReady: true, authIsGuest: false };

describe("ways into the Court", () => {
  it("offers the title only to a signed-in, saved account on a web build with the shop, that is not a Count", () => {
    expect(titleClaimOpen(player, true)).toBe(true);
    expect(titleClaimOpen(player, false)).toBe(false);
    expect(titleClaimOpen({ ...player, authIsGuest: true }, true)).toBe(false);
    expect(titleClaimOpen({ ...player, authSessionReady: false }, true)).toBe(false);
    expect(titleClaimOpen({ ...player, ownedCosmetics: COUNT }, true)).toBe(false);
    expect(isCount({ ownedCosmetics: COUNT })).toBe(true);
    expect(isCount({ ownedCosmetics: ["flag-high-noble"] })).toBe(false);
  });

  it("puts Rise to Count on your own profile and the Count badge once you hold it, never on a rival's", () => {
    expect(profileCourtFields(player, true, true)).toEqual({ court: "claim" });
    expect(profileCourtFields(player, false, true)).toEqual({});
    expect(profileCourtFields(player, true, false)).toEqual({});
    // A Count sees the title even where the shop is off (the apps).
    expect(profileCourtFields({ ...player, ownedCosmetics: COUNT }, true, false)).toEqual({ court: "count" });
    expect(profileCourtHtml("claim")).toContain("data-cosmetic-shop-open");
    expect(profileCourtHtml("count")).not.toContain("data-cosmetic-shop-open");
  });

  it("puts Claim a title on your own untitled roster row only", () => {
    const roster = [{ playerId: "me", name: "Brassmoor" }, { playerId: "p2", name: "Fennimore" }, { playerId: "p3", name: "Ashgrove", title: "Count" }];
    const lobby = { seasonLobbyWaitingCount: 3, seasonLobbyMaxPlayers: 100, seasonLobbyRoster: roster };
    const offered = renderSeasonLobbyPanelHtml(lobby, true, true, "me");
    expect(offered.match(/data-cosmetic-shop-open/g)).toHaveLength(1);
    expect(offered).toMatch(/Brassmoor <button[^>]*data-cosmetic-shop-open/);
    expect(renderSeasonLobbyPanelHtml(lobby)).not.toContain("data-cosmetic-shop-open");
    // Already a Count: the title shows, no offer.
    expect(renderSeasonLobbyPanelHtml(lobby, true, true, "p3")).not.toContain("data-cosmetic-shop-open");
  });

  it("offers the paid crests an account does not own, only where it can buy", () => {
    expect(shopOpenTo({ ...player, ownedCosmetics: COUNT }, true)).toBe(true);
    const forSale = crestsForSale({ ...player, ownedCosmetics: ["crest-phoenix"] }, true);
    expect(forSale).toContain("crest-dragon");
    expect(forSale).not.toContain("crest-phoenix");
    expect(forSale).not.toContain("crest-cog");
    expect(crestsForSale(player, false)).toEqual([]);
    expect(crestsForSale({ ...player, authIsGuest: true }, true)).toEqual([]);
  });
});
