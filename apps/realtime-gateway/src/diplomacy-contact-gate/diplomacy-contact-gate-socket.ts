// The diplomacy socket handler's wiring of the deals-need-contact gate:
// combat is remembered for AI pairs only, a missing profile reader means no
// stored met set, and guests are left to the guest lock.
import type { ClientMessage } from "@border-empires/shared";
import type { AiDiplomacyMemory } from "../ai-diplomacy-memory/ai-diplomacy-memory.js";
import { createDiplomacyContactGate, type DiplomacyContactGateDeps, type DiplomacyContactRefusal } from "./diplomacy-contact-gate.js";

export type SocketContactGateDeps = Pick<DiplomacyContactGateDeps, "resolvePlayerById" | "resolvePlayerByName" | "socialSnapshot" | "recordGatewayEvent"> & {
  profileOf: DiplomacyContactGateDeps["profileOf"] | undefined;
  currentSeason: () => Promise<{ seasonId?: string }>;
  isAi: (playerId: string) => boolean;
  memory: Pick<AiDiplomacyMemory, "view">;
};

export const createSocketContactGate = (deps: SocketContactGateDeps) => {
  const gate = createDiplomacyContactGate({
    resolvePlayerById: deps.resolvePlayerById,
    resolvePlayerByName: deps.resolvePlayerByName,
    socialSnapshot: deps.socialSnapshot,
    profileOf: deps.profileOf ?? (async () => undefined),
    currentSeasonId: async () => (await deps.currentSeason()).seasonId,
    foughtWith: (a, b) => (deps.isAi(b) ? deps.memory.view(b, a) : deps.isAi(a) ? deps.memory.view(a, b) : undefined)?.lastCombatAt !== undefined,
    ...(deps.recordGatewayEvent ? { recordGatewayEvent: deps.recordGatewayEvent } : {})
  });
  return (message: ClientMessage, playerId: string, isGuest: boolean): Promise<DiplomacyContactRefusal | undefined> =>
    isGuest ? Promise.resolve(undefined) : gate(message, playerId);
};
