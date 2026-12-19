// Who is offered the way to the Court (the web shop) on their own profile and
// contest roster row: signed in, not a guest (a guest's empire is not saved
// to an account yet), not a Count already, and only on web builds with the
// shop (never in the apps, gdd.md §8).
import { Capacitor } from "@capacitor/core";
import { PAID_CREST_COSMETIC_IDS, accountTitleFor, type CrestCosmeticId } from "@border-empires/shared";

import type { ClientState } from "../client-state/client-state.js";
import { webShopEnabled } from "./client-cosmetic-shop-panel.js";

export type TitleClaimState = Pick<ClientState, "ownedCosmetics" | "authSessionReady" | "authIsGuest">;

export const isCount = (state: Pick<ClientState, "ownedCosmetics">): boolean => accountTitleFor(state.ownedCosmetics) === "Count";

export const titleClaimOpen = (state: TitleClaimState, shopEnabled: boolean = webShopEnabled(Capacitor.isNativePlatform())): boolean =>
  shopEnabled && state.authSessionReady && !state.authIsGuest && !isCount(state);

/** Whether this account can buy from the shop at all: the same gate as the title, without "not a Count". */
export const shopOpenTo = (state: TitleClaimState, shopEnabled: boolean = webShopEnabled(Capacitor.isNativePlatform())): boolean =>
  shopEnabled && state.authSessionReady && !state.authIsGuest;

/** Paid crests to offer in the crest picker: those the account does not own, where it can buy. */
export const crestsForSale = (state: TitleClaimState, shopEnabled: boolean = webShopEnabled(Capacitor.isNativePlatform())): CrestCosmeticId[] =>
  shopOpenTo(state, shopEnabled) ? PAID_CREST_COSMETIC_IDS.filter((id) => !state.ownedCosmetics.includes(id)) : [];
