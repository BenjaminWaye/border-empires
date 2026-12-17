class_name TileHeaderStatus
extends RefCounted
## The tile bar's header chip (client-tile-menu-status.ts
## tileMenuHeaderStatusForTile, ownTileHeaderStatus): {text, tone, help}
## or {} when the tile has nothing to flag. Tone is "neutral" or "warning".

const CAPTURE_RECOVERY_WINDOW_MS := 11 * 60000.0
const ENCIRCLEMENT_DECAY_MS := 60000.0
const INSIDE_REACH_HELP := "Can't garrison inside another empire's reach."
const BEYOND_REACH_HELP := "Reach: 3 tiles from garrisoned towns (more with Dominion), 5 from Relay Beacons, over land only; mountains and sea stop it. Outside it: claim only, no garrison or build, lost if cut off. Tap \"Relay Beacon toward here\" to extend it."


## formatHeaderCountdown: "MM:SS", or "HH:MM:SS" past an hour.
static func countdown(ms: float) -> String:
	var total := maxi(0, int(ceil(ms / 1000.0)))
	var hours := total / 3600
	if hours > 0:
		return "%02d:%02d:%02d" % [hours, (total % 3600) / 60, total % 60]
	return "%02d:%02d" % [(total % 3600) / 60, total % 60]


## captureRecoveryRemainingMsForTile.
static func _recovery_ms(state: Dictionary, now: float) -> float:
	var town: Variant = state.get("town")
	if town is Dictionary and float(town.get("captureShockUntil", 0)) > now:
		return float(town["captureShockUntil"]) - now
	var until := -1.0
	for key: String in ["economicStructure", "fort"]:
		var overlay: Variant = state.get(key)
		if overlay is Dictionary and overlay.get("disabledUntil") != null:
			until = float(overlay["disabledUntil"])
			break
	var history: Variant = state.get("history")
	var captured: Variant = history.get("lastCapturedAt") if history is Dictionary else null
	if until <= now or captured == null or float(captured) > until or until - float(captured) > CAPTURE_RECOVERY_WINDOW_MS:
		return -1.0
	return until - now


static func for_tile(session: LiveSession, world: WorldData, territory: Territory, index: int) -> Dictionary:
	var state := session.tile(index)
	var now := session.now_ms()
	var mine := String(state.get("ownerId", "")) == session.self_id
	var frontier := String(state.get("ownershipState", "")) == "FRONTIER"
	if bool(state.get("fogged", false)):
		return {"text": "Fogged — showing last known data", "tone": "neutral", "help": ""}
	var decay := float(state.get("frontierDecayAt", 0)) - now
	if frontier and String(state.get("frontierDecayKind", "")) == "ENCIRCLEMENT" and decay > 0 and decay <= ENCIRCLEMENT_DECAY_MS:
		return {"text": "Cut off from supply — disappears in %ds" % maxi(1, int(ceil(decay / 1000.0))), "tone": "warning", "help": ""}
	var blocked := mine and not TileActionCosts.in_reach(session, world, index) and not TileActionCosts.ignores_reach(state)
	if frontier and float(state.get("captureHoldUntil", 0)) > now:
		var note := "Extend your reach here before you can garrison it." if blocked else "Garrison it to keep it defended."
		return {"text": "Holding captured ground %s" % countdown(float(state["captureHoldUntil"]) - now), "tone": "neutral",
			"help": "Your troops defend this tile until the timer ends. %s" % note if mine else "Its new owner's troops are holding this tile after taking it, so attacking it is a real fight until the timer ends."}
	var recovery := _recovery_ms(state, now)
	if recovery >= 0.0:
		return {"text": "Recently captured %s" % countdown(recovery), "tone": "warning", "help": ""}
	if mine and frontier and blocked:
		var owners := ReachDisk.rival_owners(session, world, index)
		if owners.is_empty() and String(state.get("reachOwnerId", "")) == "":
			return {"text": "Beyond your reach", "tone": "warning", "help": BEYOND_REACH_HELP}
		var names := PackedStringArray()
		for owner: String in owners:
			var name := territory.empire_name(territory.empire_for(owner))
			names.append(name if name != "" else owner.left(8))
		var text := "Inside Enemy Reach" if names.is_empty() or names.size() > 2 else "Inside %s Reach" % " and ".join(names)
		return {"text": text, "tone": "warning", "help": INSIDE_REACH_HELP}
	return {}
