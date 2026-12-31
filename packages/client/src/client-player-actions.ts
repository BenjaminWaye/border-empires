import { DEVELOPMENT_PROCESS_LIMIT, OUT_OF_REACH_LABEL, TRICKLE_RESOURCE_KEYS } from "@border-empires/shared";
import { refineryRejectionMessage } from "./client-refineries/refinery-commands.js";
import type { ClientState } from "./client-state/client-state.js";
import type { RealtimeSocket } from "./client-socket-types.js";
import { promptForTrickleResource, type TrickleOption } from "./client-trickle-pick-modal.js";
import type { ActiveTruceView, FeedSeverity, FeedType } from "./client-types.js";
import { readyAfcUpgradeCount } from "./client-afc-upgrade-ready/client-afc-upgrade-ready.js";
import { explainCombatLockRejection } from "./client-muster-siege/client-muster-siege.js";
import { showCaptureAlert } from "./client-alerts/client-alerts.js";
import { recordClientDebugEvent } from "./client-debug/client-debug.js";
import { markTechCommissionPending, pendingTechCommissionId } from "./client-tech-commission/client-tech-commission.js";
import { pacedSocketSend } from "./client-command-pacer/client-command-pacer.js";
import { blockedAttackFillNote, type BlockedFillState } from "./client-muster-blocked-fill/client-muster-blocked-fill.js";

/** State the LOCKED / MUSTER_UNDER_SIEGE explanation reads to name the blocked tile and its countdown. */
export type CombatLockExplainContext = {
  state: Pick<ClientState, "incomingAttacksByTile" | "tiles" | "me" | "actionCurrent">;
  wrap: (x: number, y: number) => { x: number; y: number };
};

export type PlayerActionDeps = {
  state: ClientState;
  techPickEl: HTMLSelectElement;
  ws: RealtimeSocket;
  wsUrl: string;
  setAuthStatus: (message: string, tone?: "normal" | "error") => void;
  syncAuthOverlay: () => void;
  pushFeed: (message: string, type: FeedType, severity?: FeedSeverity) => void;
  renderHud: () => void;
  sendGameMessage: (payload: unknown, message?: string) => boolean;
};

export const breakAllianceFromUi = (target: string, deps: PlayerActionDeps): void => {
  const trimmed = target.trim();
  if (!trimmed) return;
  deps.sendGameMessage({ type: "ALLIANCE_BREAK", targetPlayerId: trimmed }, "Finish sign-in before breaking alliances.");
};

export const breakTruceFromUi = (targetPlayerId: string, deps: PlayerActionDeps): void => {
  const trimmed = targetPlayerId.trim();
  if (!trimmed) return;
  deps.sendGameMessage({ type: "TRUCE_BREAK", targetPlayerId: trimmed }, "Finish sign-in before breaking truces.");
};

export const activeTruceWithPlayerFromState = (state: ClientState, playerId?: string | null): ActiveTruceView | undefined =>
  playerId ? state.activeTruces.find((truce) => truce.otherPlayerId === playerId && truce.endsAt > Date.now()) : undefined;

export const currentTechPickIdFromUi = (state: ClientState, techPickEl: HTMLSelectElement): string => {
  const byState = state.techUiSelectedId?.trim();
  if (byState) return byState;
  const byDesktop = techPickEl.value?.trim();
  if (byDesktop) return byDesktop;
  return "";
};

export const chooseTechFromUi = (techIdRaw: string | undefined, deps: PlayerActionDeps): void => {
  const websocketOpenReadyState = typeof WebSocket !== "undefined" ? WebSocket.OPEN : 1;
  const techId = (techIdRaw ?? "").trim() || currentTechPickIdFromUi(deps.state, deps.techPickEl);
  if (!techId) {
    console.error("[tech] choose blocked: empty tech id", {
      stateTechUiSelectedId: deps.state.techUiSelectedId,
      desktopValue: deps.techPickEl.value,
      choices: deps.state.techChoices
    });
    deps.pushFeed("No Manifest selected.", "tech", "warn");
    return;
  }
  // The new HUD shows no activity feed, so a refused commission also raises an alert: a feed line alone was a dead tap.
  const refuse = (detail: string, severity: "warn" | "error" = "warn", title = "Manifest not commissioned"): void => {
    recordClientDebugEvent("warn", "tech", "commission-refused", { techId, detail });
    deps.pushFeed(detail, "tech", severity);
    showCaptureAlert(deps.state, title, detail, severity);
    deps.renderHud();
  };
  if (deps.ws.readyState !== websocketOpenReadyState) {
    console.error("[tech] choose blocked: websocket not open", { techId, readyState: deps.ws.readyState, wsUrl: deps.wsUrl });
    refuse("Cannot commission while disconnected.", "error");
    return;
  }
  if (!deps.state.authSessionReady) {
    deps.setAuthStatus("Finish sign-in before choosing a Manifest.", "error");
    deps.syncAuthOverlay();
    return;
  }
  if (pendingTechCommissionId(deps.state, Date.now())) {
    // A double tap lands here while the first commission is on its way: it was sent, so don't say otherwise.
    refuse("Your Manifest order is on its way...", "warn", "Already commissioning");
    return;
  }
  const tech = deps.state.techCatalog.find((item) => item.id === techId);
  if (!tech) {
    refuse("That Manifest is no longer available.");
    return;
  }
  deps.state.techUiSelectedId = techId;
  markTechCommissionPending(deps.state, techId, Date.now());
  console.info("[tech] sending CHOOSE_TECH", { techId });
  pacedSocketSend(deps.ws, { type: "CHOOSE_TECH", techId });
  deps.renderHud();
};

const sendDomainCommand = (
  deps: PlayerActionDeps,
  domain: { id: string; name: string },
  chosenTrickleResource: string | undefined
): void => {
  deps.state.domainUiSelectedId = domain.id;
  deps.state.pendingDomainUnlockId = domain.id;
  const payload: { type: "CHOOSE_DOMAIN"; domainId: string; chosenTrickleResource?: string } = {
    type: "CHOOSE_DOMAIN",
    domainId: domain.id
  };
  if (chosenTrickleResource) payload.chosenTrickleResource = chosenTrickleResource;
  pacedSocketSend(deps.ws, payload);
  const trickleSuffix = chosenTrickleResource ? ` (${chosenTrickleResource} trickle)` : "";
  deps.pushFeed(`Choosing domain: ${domain.name}${trickleSuffix}.`, "tech", "info");
  deps.renderHud();
};

const offeredTrickleOptions = (effects: Record<string, unknown> | undefined): TrickleOption[] => {
  const grant = effects?.chosenResourceSlotGrant;
  if (typeof grant !== "number" || !Number.isFinite(grant) || grant <= 0) return [];
  return TRICKLE_RESOURCE_KEYS.map((resource) => ({ resource, slotCount: grant }));
};

export const chooseDomainFromUi = (domainIdRaw: string | undefined, deps: PlayerActionDeps): void => {
  const websocketOpenReadyState = typeof WebSocket !== "undefined" ? WebSocket.OPEN : 1;
  const domainId = (domainIdRaw ?? "").trim() || deps.state.domainUiSelectedId?.trim() || deps.state.domainChoices[0] || "";
  if (!domainId) {
    deps.pushFeed("No domain selected.", "tech", "warn");
    return;
  }
  if (deps.ws.readyState !== websocketOpenReadyState) {
    deps.pushFeed("Cannot choose a domain while disconnected.", "tech", "error");
    return;
  }
  if (!deps.state.authSessionReady) {
    deps.setAuthStatus("Finish sign-in before choosing a domain.", "error");
    deps.syncAuthOverlay();
    return;
  }
  if (deps.state.pendingDomainUnlockId) {
    return;
  }
  const domain = deps.state.domainCatalog.find((item) => item.id === domainId);
  if (!domain) {
    deps.pushFeed("That domain is no longer available.", "tech", "warn");
    return;
  }
  if (deps.state.domainIds.includes(domainId)) {
    deps.pushFeed(`${domain.name} is already chosen.`, "tech", "warn");
    return;
  }
  if (!deps.state.domainChoices.includes(domainId)) {
    deps.pushFeed("That domain tier is not available right now.", "tech", "warn");
    return;
  }
  if (readyAfcUpgradeCount({ ...deps.state, domainChoices: [domainId] }) === 0) {
    deps.pushFeed("Domain requirements are not met yet.", "tech", "warn");
    return;
  }
  // Some domains (e.g. Clockwork Stipend) require a sub-choice — the player
  // picks one resource that will grant a free logistics slot. The catalog
  // effect carries the slot grant; if present the server will reject the
  // command unless `chosenTrickleResource` is included in the payload, so
  // we have to collect it here before sending.
  const offered = offeredTrickleOptions(domain.effects);
  if (offered.length === 0) {
    sendDomainCommand(deps, domain, undefined);
    return;
  }

  // Stack-proof the modal: rapid double-click of the same confirm button
  // would otherwise see pendingDomainUnlockId still falsy (sendDomainCommand
  // only sets it after the modal resolves) and open a second modal on top
  // of the first. Setting the guard here blocks the second call at the
  // pendingDomainUnlockId check above. Cleared on cancel/disconnect; the
  // duplicate set inside sendDomainCommand is intentional for the no-modal
  // path and a harmless no-op here.
  deps.state.pendingDomainUnlockId = domainId;
  deps.renderHud();

  const defaultResource = offered[0]?.resource;
  void promptForTrickleResource({
    domainName: domain.name,
    offered,
    ...(defaultResource ? { defaultResource } : {})
  }).then((picked) => {
    if (!picked) {
      deps.state.pendingDomainUnlockId = "";
      deps.pushFeed("Domain pick cancelled — no resource selected.", "tech", "warn");
      deps.renderHud();
      return;
    }
    // Recheck the socket — the user may have been disconnected while the
    // modal was open. (No need to recheck pendingDomainUnlockId here, since
    // we set it ourselves above.)
    if (deps.ws.readyState !== websocketOpenReadyState) {
      deps.state.pendingDomainUnlockId = "";
      deps.pushFeed("Cannot choose a domain while disconnected.", "tech", "error");
      deps.renderHud();
      return;
    }
    sendDomainCommand(deps, domain, picked);
  });
};

export const explainActionFailureFromServer = (
  code: string,
  message: string,
  opts?: { cooldownRemainingMs?: number; formatCooldownShort?: (ms: number) => string; combatLock?: CombatLockExplainContext; musterFill?: BlockedFillState }
): string => {
  if (opts?.combatLock) {
    const { state, wrap } = opts.combatLock;
    const target = state.actionCurrent;
    const lockText = explainCombatLockRejection(state, { code, message, targetX: target?.x, targetY: target?.y, nowMs: Date.now() }, wrap);
    if (lockText) return lockText;
  }
  const refinery = refineryRejectionMessage(code, message);
  if (refinery) return refinery;
  if (code === "MUSTER_LIMIT") {
    const cap = /max (\d+) muster tiles/.exec(message)?.[1];
    return cap ? `You can have up to ${cap} muster flags. Move or remove an existing flag first.` : "You have reached your muster flag limit.";
  }
  // The gateway already words these for players; "Error DIPLOMACY_SETTLEMENT_FAILED: …" was shown raw.
  if (code === "DIPLOMACY_SETTLEMENT_FAILED") return `Couldn't accept the offer. ${message || "The deal fell through."}`;
  if (code === "DIPLOMACY_OFFER_WITHDRAWN" || code === "RESOURCE_TERMS_CONFIRMATION_REQUIRED" || code === "OFFER_SETTLING" || code === "DIPLOMACY_NOT_MET") return message;
  // Resource trade refusals are worded by the gateway too ("Astrid already has 16/16 active supply agreements…").
  if (code === "RESOURCE_TRADE_FAILED") return message || "The resource trade didn't go through.";
  if (code === "TRUCE_BONDED") return "You are bound by fealty with that House; no truce is needed.";
  if (code === "TRUCE_LOCKED_OUT") return "A House in this deal recently broke a truce. New truces are locked for 24 hours after a break.";
  // Only reached once a throttled command was re-sent and refused repeatedly (client-command-pacer).
  if (code === "COMMAND_RATE_LIMITED") return "Too many orders at once. That one didn't go through; try it again in a moment.";
  if (code === "OUT_OF_REACH") return `${OUT_OF_REACH_LABEL}. A Relay Beacon extends it.`;
  if (code === "INSUFFICIENT_GOLD") return `Action blocked: ${message}.`;
  if (code === "SETTLE_INVALID") return `Cannot garrison: ${message}.`;
  if (code === "FORT_BUILD_INVALID") return `Cannot build fort: ${message}.`;
  if (code === "OBSERVATORY_BUILD_INVALID") return `Cannot build Aether Tower: ${message}.`;
  if (code === "SIEGE_BATTERY_BUILD_INVALID") return `Cannot build Siege Battery: ${message}.`;
  if (code === "ECONOMIC_STRUCTURE_BUILD_INVALID") return `Cannot build structure: ${message}.`;
  if (code === "STRUCTURE_REMOVE_INVALID") return `Cannot remove structure: ${message}.`;
  if (code === "REVEAL_EMPIRE_INVALID") return `Cannot reveal empire: ${message}.`;
  if (code === "REVEAL_EMPIRE_STATS_INVALID") return `Cannot reveal empire stats: ${message}.`;
  if (code === "SIPHON_INVALID") return `Cannot siphon tile: ${message}.`;
  if (code === "RETORT_RECAST_INVALID") return `Cannot recast resource: ${message}.`;
  if (code === "PURGE_SIPHON_INVALID") return `Cannot purge siphon: ${message}.`;
  if (code === "CANCEL_SIPHON_INVALID") return `Cannot cancel siphon: ${message}.`;
  if (code === "AETHER_WALL_INVALID") return `Cannot cast Aether Wall: ${message}.`;
  if (code === "AETHER_BRIDGE_INVALID") return `Cannot cast Aether Bridge: ${message}.`;
  if (code === "CREATE_MOUNTAIN_INVALID") return `Cannot create mountain: ${message}.`;
  if (code === "REMOVE_MOUNTAIN_INVALID") return `Cannot remove mountain: ${message}.`;
  if (code === "ATTACK_TARGET_INVALID") return "Action blocked: target must be enemy-controlled land.";
  if (code === "NOT_ADJACENT") return "Action blocked: target must border your territory or a linked dock.";
  if (code === "NOT_OWNER") return "Action blocked: you need to launch from one of your own tiles.";
  if (code === "ATTACK_COOLDOWN") {
    const remainingMs = Math.max(0, opts?.cooldownRemainingMs ?? 0);
    if (remainingMs <= 0) return "Action blocked: that origin tile is still on attack cooldown.";
    const remainingLabel = opts?.formatCooldownShort ? opts.formatCooldownShort(remainingMs) : `${Math.ceil(remainingMs / 1000)}s`;
    return `Action blocked: that origin tile is still on attack cooldown for ${remainingLabel}.`;
  }
  if (code === "DOCK_COOLDOWN") {
    const remainingMs = Math.max(0, opts?.cooldownRemainingMs ?? 0);
    if (remainingMs <= 0) return "Action blocked: that dock crossing endpoint is still on cooldown.";
    const remainingLabel = opts?.formatCooldownShort ? opts.formatCooldownShort(remainingMs) : `${Math.ceil(remainingMs / 1000)}s`;
    return `Action blocked: that dock crossing endpoint is still on cooldown for ${remainingLabel}.`;
  }
  if (code === "INSUFFICIENT_MANPOWER") return `Action blocked: ${message}.`;
  // The server's own sentence: "Needs 6–8 regiments for (71, 70), defended. 1 here — call more or lower the effort."
  if (code === "INSUFFICIENT_REGIMENTS") return message;
  // Any of your flags within 10 tiles of the launch tile funds an attack
  // (resolveMusterSource), so "on this tile" sent players hunting for a
  // flag on the wrong tile. The server's message carries the amount needed
  // (the floor, or the chosen Extra/Double effort).
  if (code === "INSUFFICIENT_MUSTER") {
    const needed = /need (\d+)/.exec(message)?.[1];
    // Playtest Run 7: say when the flag will have it, not just that it doesn't (client-muster-blocked-fill.ts).
    const fill = needed && opts?.musterFill ? blockedAttackFillNote(opts.musterFill, Number(needed)) : "";
    return `Attack blocked: ${needed ? `needs ${needed}` : "not enough"} manpower mustered on a flag within 10 tiles.${fill ? ` ${fill}.` : ""}`;
  }
  if (code === "MUSTER_DISABLED") return "Mustering is not enabled on this server.";
  if (code === "MUSTER_MARCH_TOO_FAR") return message;
  if (code === "MUSTER_INVALID") return "Action blocked: you can only stage muster on your own land tiles.";
  if (code === "LOCKED") return "Action blocked: the tile is already in combat.";
  if (code === "MUSTER_UNDER_SIEGE") return "Action blocked: this muster is under siege until the battle on its tile ends.";
  if (code === "BARRIER") return "Action blocked: only land tiles can be claimed or attacked.";
  if (code === "AETHER_WALL_BLOCKED") return "Action blocked: that border is sealed by an Aether Wall.";
  if (code === "SHIELDED") return "Action blocked: a new House's first town and AFC can't be taken for its first 48 hours.";
  if (code === "ALLY_TARGET") return "Action blocked: you cannot attack a House bound to you by fealty or truce.";
  if (code === "TRUCE_TARGET") return "Cannot offer truce: target not found.";
  if (code === "TRUCE_EXISTS") return `Cannot offer truce: ${message}.`;
  if (code === "TRUCE_EXTENSION_CAP") return `Cannot extend truce: ${message}.`;
  if (code === "TRUCE_INVALID") return `Cannot offer truce: ${message}.`;
  if (code === "TRUCE_REQUEST_PENDING") return "Cannot offer truce: a truce offer is already pending.";
  if (code === "TRUCE_REQUEST_INVALID") return `Cannot update truce request: ${message}.`;
  if (code === "TRUCE_BREAK_INVALID") return `Cannot break truce: ${message}.`;
  if (code === "ALLIANCE_TARGET") return "Cannot send alliance request: target not found.";
  if (code === "ALLIANCE_EXISTS") return `Cannot send alliance request: ${message}.`;
  if (code === "ALLIANCE_REQUEST_PENDING") return `Cannot send alliance request: ${message}.`;
  if (code === "ALLIANCE_REQUEST_INVALID") return `Cannot update alliance request: ${message}.`;
  if (code === "ALLIANCE_BREAK_INVALID") return `Cannot break alliance: ${message}.`;
  if (code === "EXPAND_TARGET_OWNED") return "Frontier claim failed: that tile is already owned.";
  if (code === "DOMAIN_INVALID") return `Domain pick failed: ${message}.`;
  if (code === "TECH_INVALID") return `Research failed: ${message}.`;
  if (message.includes("development slots are busy")) {
    return `Cannot start development: ${message}. You can run up to ${DEVELOPMENT_PROCESS_LIMIT} at once.`;
  }
  // Never the raw code ("Error OUT_OF_REACH: ..." reached players, 2026-11 playtest): the sim's message, sentence-cased.
  const plain = message.trim().replace(/[.。]\s*$/, "");
  return plain && plain !== "unknown failure" ? `${plain.charAt(0).toUpperCase()}${plain.slice(1)}.` : "That didn't go through.";
};
