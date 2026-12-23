import {
  cosmeticDefinition,
  isFreeCosmetic,
  sanitizeCosmeticSelection,
  type CosmeticId,
  type CosmeticSlot,
  type PlayerCosmeticSelection
} from "@border-empires/shared";

// Which cosmetics an account owns and which one it shows per slot
// (docs/gdd.md §8). The account key is the gateway player id: it is the same
// in every Sector Contest on this server.
//
// The store is per server database. A hosted sector runs on its own server,
// so the hosted-sector payment work must call `grant` on each server an
// account plays on (or replace this store with a central one).

/** Hard bound on the accounts showing a paid look, loaded into memory at boot. */
export const MAX_LOADED_COSMETIC_SELECTIONS = 5_000;
/**
 * Separate hard bound on accounts that show only free cosmetics (House
 * crests). Any account can pick a crest, so crests get their own set and can
 * never push a paid look out of `MAX_LOADED_COSMETIC_SELECTIONS`.
 */
export const MAX_LOADED_FREE_COSMETIC_SELECTIONS = 20_000;

/** "paid": the look includes at least one cosmetic that is not free. */
export type ShownLookKind = "paid" | "freeOnly";

export const shownLookKind = (selection: PlayerCosmeticSelection): ShownLookKind =>
  Object.values(selection).some((id) => typeof id === "string" && !isFreeCosmetic(id)) ? "paid" : "freeOnly";

export type CosmeticGrantResult = { newlyGranted: boolean };

/** One stored grant: the cosmetic and the reference it was granted under. */
export type CosmeticGrantRecord = { cosmeticId: CosmeticId; grantRef: string };

export interface AccountCosmeticsStore {
  listOwned(playerId: string): Promise<CosmeticId[]>;
  /** Every stored grant of the account with its reference (waystation drops count theirs by prefix). */
  listGrants(playerId: string): Promise<CosmeticGrantRecord[]>;
  /**
   * Gives an account a cosmetic for good. `grantRef` records why (for example
   * "admin" or a payment id) and is never shown to players. Idempotent.
   */
  grant(playerId: string, cosmeticId: CosmeticId, grantRef: string): Promise<CosmeticGrantResult>;
  /**
   * Takes a cosmetic back (a refund) and stops the account showing it. With
   * `grantRef`, only if it was granted under that reference: a cosmetic the
   * account already owned before a purchase is not taken by that purchase's refund.
   */
  revoke(playerId: string, cosmeticId: CosmeticId, grantRef?: string): Promise<{ revoked: boolean }>;
  getSelection(playerId: string): Promise<PlayerCosmeticSelection>;
  /** `null` returns the slot to the default look. Does not check ownership. */
  setSelection(playerId: string, slot: CosmeticSlot, cosmeticId: CosmeticId | null): Promise<PlayerCosmeticSelection>;
  /** Accounts with a non-default look of the given kind, at most `limit` accounts. */
  listSelections(limit: number, kind: ShownLookKind): Promise<{ selections: Array<[string, PlayerCosmeticSelection]>; truncated: boolean }>;
  counts(): Promise<{ owned: number; selected: number }>;
  /** The contest (season id) this account last changed `slot` in, for once-per-contest slots (the crest). */
  slotChangedSeasonId(playerId: string, slot: CosmeticSlot): Promise<string | undefined>;
  recordSlotChange(playerId: string, slot: CosmeticSlot, seasonId: string): Promise<void>;
}

export class InMemoryAccountCosmeticsStore implements AccountCosmeticsStore {
  /** player -> cosmetic -> grant reference. */
  private readonly ownedByPlayerId = new Map<string, Map<CosmeticId, string>>();
  /** player -> cosmetic -> further grant references, oldest first (see grant). */
  private readonly extraGrantsByPlayerId = new Map<string, Map<CosmeticId, string[]>>();
  private readonly selectionByPlayerId = new Map<string, PlayerCosmeticSelection>();
  private readonly slotChangeSeason = new Map<string, string>();

  async listOwned(playerId: string): Promise<CosmeticId[]> {
    return [...(this.ownedByPlayerId.get(playerId)?.keys() ?? [])];
  }

  async listGrants(playerId: string): Promise<CosmeticGrantRecord[]> {
    return [...(this.ownedByPlayerId.get(playerId)?.entries() ?? [])].map(([cosmeticId, grantRef]) => ({ cosmeticId, grantRef }));
  }

  async grant(playerId: string, cosmeticId: CosmeticId, grantRef: string): Promise<CosmeticGrantResult> {
    const owned = this.ownedByPlayerId.get(playerId) ?? new Map<CosmeticId, string>();
    this.ownedByPlayerId.set(playerId, owned);
    const current = owned.get(cosmeticId);
    if (current !== undefined) {
      // Owned already (a set that includes a look bought alone): remember this grant too, so refunding one keeps it.
      const extras = this.extraGrantsFor(playerId);
      const refs = extras.get(cosmeticId) ?? [];
      if (current !== grantRef && !refs.includes(grantRef)) extras.set(cosmeticId, [...refs, grantRef]);
      return { newlyGranted: false };
    }
    owned.set(cosmeticId, grantRef);
    return { newlyGranted: true };
  }

  async revoke(playerId: string, cosmeticId: CosmeticId, grantRef?: string): Promise<{ revoked: boolean }> {
    if (isFreeCosmetic(cosmeticId)) return { revoked: false };
    const owned = this.ownedByPlayerId.get(playerId);
    const extras = this.extraGrantsFor(playerId);
    const refs = extras.get(cosmeticId) ?? [];
    if (grantRef === undefined) extras.delete(cosmeticId);
    else {
      if (refs.includes(grantRef)) extras.set(cosmeticId, refs.filter((ref) => ref !== grantRef));
      if (owned?.get(cosmeticId) !== grantRef) return { revoked: false };
      const [next, ...rest] = refs.filter((ref) => ref !== grantRef);
      if (next !== undefined) {
        owned.set(cosmeticId, next);
        extras.set(cosmeticId, rest);
        return { revoked: false };
      }
    }
    const revoked = owned?.delete(cosmeticId) ?? false;
    const slot = cosmeticDefinition(cosmeticId)?.slot;
    if (slot && this.selectionByPlayerId.get(playerId)?.[slot] === cosmeticId) await this.setSelection(playerId, slot, null);
    return { revoked };
  }

  private extraGrantsFor(playerId: string): Map<CosmeticId, string[]> {
    const extras = this.extraGrantsByPlayerId.get(playerId) ?? new Map<CosmeticId, string[]>();
    this.extraGrantsByPlayerId.set(playerId, extras);
    return extras;
  }

  async getSelection(playerId: string): Promise<PlayerCosmeticSelection> {
    return { ...(this.selectionByPlayerId.get(playerId) ?? {}) };
  }

  async setSelection(playerId: string, slot: CosmeticSlot, cosmeticId: CosmeticId | null): Promise<PlayerCosmeticSelection> {
    const next: Record<string, string> = { ...(this.selectionByPlayerId.get(playerId) ?? {}) };
    if (cosmeticId === null) delete next[slot];
    else next[slot] = cosmeticId;
    const selection = sanitizeCosmeticSelection(next);
    if (Object.keys(selection).length === 0) this.selectionByPlayerId.delete(playerId);
    else this.selectionByPlayerId.set(playerId, selection);
    return { ...selection };
  }

  async listSelections(limit: number, kind: ShownLookKind): Promise<{ selections: Array<[string, PlayerCosmeticSelection]>; truncated: boolean }> {
    const all = [...this.selectionByPlayerId.entries()].filter(([, selection]) => shownLookKind(selection) === kind);
    return { selections: all.slice(0, limit).map(([id, selection]) => [id, { ...selection }]), truncated: all.length > limit };
  }

  async counts(): Promise<{ owned: number; selected: number }> {
    let owned = 0;
    for (const set of this.ownedByPlayerId.values()) owned += set.size;
    let selected = 0;
    for (const selection of this.selectionByPlayerId.values()) selected += Object.keys(selection).length;
    return { owned, selected };
  }

  async slotChangedSeasonId(playerId: string, slot: CosmeticSlot): Promise<string | undefined> {
    return this.slotChangeSeason.get(`${playerId}\u0000${slot}`);
  }

  async recordSlotChange(playerId: string, slot: CosmeticSlot, seasonId: string): Promise<void> {
    this.slotChangeSeason.set(`${playerId}\u0000${slot}`, seasonId);
  }
}
