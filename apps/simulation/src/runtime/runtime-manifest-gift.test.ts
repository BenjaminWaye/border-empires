import { describe, expect, it } from "vitest";
import { SimulationRuntime } from "./runtime.js";
import { buildPlayer } from "./runtime.test-helpers.js";
import { applyProgressionUpdateToRecoveredPlayer } from "../event-recovery/event-recovery-progression-helpers.js";
import type { RecoveredPlayerState } from "../event-recovery/event-recovery-player-state.js";
import { chooseAiTechChoiceForPlayer } from "../tech-domain-bridge/ai-progression-choice.js";
import { buildTechUpdatePayload } from "../tech-domain-bridge/tech-domain-bridge.js";
import { goldCostForTechResearch } from "../tech-wonder-gold-discount.js";

type Payload = { manifestsGifted: number; techCatalog: Array<{ requirements: { gold: number } }> };

// Owner decision 2026-12-30 (fast playtest run 15, pt-predator): a waystation's free Manifest took the first commission
// from 10 to 40 Coin before the player had bought anything.
describe("a Manifest from a waystation leaves the next price alone", () => {
  const gifted = () => buildPlayer("p1", { techIds: new Set(["agriculture", "trade"]), manifestsGifted: 1 });

  it("charges, shows and lets an AI House plan on the same price", () => {
    const player = gifted();
    expect(goldCostForTechResearch(player, {})).toBe(40);
    expect((buildTechUpdatePayload(player, []) as unknown as Payload).techCatalog[0]?.requirements.gold).toBe(40);
    const ai = chooseAiTechChoiceForPlayer({ id: "p1", points: 40, techIds: [...player.techIds], manifestsGifted: 1 }, []);
    expect(ai?.affordable).toBe(true);
  });

  // Six-player playtest 2026-12-31 (pt-techtree): the price at login read 100 Coin and the Manifest took 70. Logging in reads
  // its own export, which left the gift out; and the Calculating Engine's discount, which said the full price until a purchase.
  it("is priced as charged at login too", () => {
    const player = gifted();
    const runtime = new SimulationRuntime({ initialPlayers: new Map([["p1", player]]) });
    const live = () => runtime.exportVisibleStateForPlayer("p1").players.find((entry) => entry.id === "p1");
    expect(live()?.manifestsGifted).toBe(1);
    player.wonderTechGoldDiscount = 0.1; // derived from owned wonders at boot, so set after it
    expect(live()?.wonderTechGoldDiscount).toBe(0.1);
  });

  it("is remembered over a save, and over a replay of the event that gave it", () => {
    const runtime = new SimulationRuntime({ initialPlayers: new Map([["p1", gifted()]]) });
    const saved = runtime.exportState();
    expect(saved.players.find((player) => player.id === "p1")?.manifestsGifted).toBe(1);
    const restored = new SimulationRuntime({ initialState: JSON.parse(JSON.stringify(saved)) });
    expect(restored.exportState().players.find((player) => player.id === "p1")?.manifestsGifted).toBe(1);
    const recovered = { id: "p1" } as RecoveredPlayerState;
    applyProgressionUpdateToRecoveredPlayer(recovered, JSON.stringify(buildTechUpdatePayload(gifted(), [])));
    expect(recovered.manifestsGifted).toBe(1);
  });
});
