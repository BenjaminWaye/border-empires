class_name TileActionBuilds
extends RefCounted
## The Build ▸ rows of our own tile, taken from the shared build list
## (BuildCatalog.rows_for_tile) so the bar and the Build sidebar never
## disagree: one Fortify row with its tiers, the same cost lines and reasons.
## Each catalog row becomes a TileActions row {id "build:<STRUCTURE>", label,
## detail (the cost line), description, disabled, reason, group "build"}.
## Locked rows (waiting on research) stay in the list, as the web's Build tab
## shows them, but never lead the bar.

const SIEGE_TIERS := ["SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"]
const FORT_LINE := ["PALISADE", "FORT", "TITANIUM_BASTION", "THUNDER_BASTION"]

var base: TileActions


func setup(actions: TileActions) -> void:
	base = actions


func rows(index: int, state: Dictionary, _standing: Array) -> Array:
	var out: Array = []
	var frontier := String(state.get("ownershipState", "")) == "FRONTIER"
	for entry: Dictionary in BuildCatalog.rows_for_tile(base.session, index):
		var structure := String(entry.get("structure", ""))
		var id := "build:" + structure if structure != "" else String(entry["id"])
		var locked := String(entry.get("tech_id", "")) != ""
		var off := bool(entry.get("disabled", false))
		var reason := String(entry.get("reason", ""))
		if off and reason == "":
			reason = "Requires research" if locked else "Unavailable"
		var row := {"id": id, "label": String(entry.get("label", "")), "detail": String(entry.get("cost", "")), "description": String(entry.get("detail", "")), "group": "build", "disabled": off, "reason": reason if off else ""}
		if locked:
			row["locked"] = true
		if String(entry.get("category", "")) == "resource":
			row["resource_build"] = true
		# isFrontierRelayBeacon: a build on frontier garrisons the tile first.
		if frontier and not structure in SIEGE_TIERS:
			row["frontier_chain"] = true
		out.append(row)
	return out


## handleBuildAction: a Relay Beacon opens placement (reach preview +
## Confirm) first; on our FRONTIER anything but the siege ladder garrisons
## first through the server's continuation (CLAIM_CONTINUATION_SET).
func run(index: int, type: String) -> void:
	var session := base.session
	if type in ["RELAY_BEACON", "HYDROWORKS"] and base.more != null:  # HYDROWORKS: range square + Confirm first (triggerBuildForStructureType)
		base.more.orders.select.place.begin(type, index)
		return
	var state := session.tile(index)
	if String(state.get("ownershipState", "")) == "FRONTIER" and not type in SIEGE_TIERS:
		var fields := {"x": index % base.world.width, "y": index / base.world.width, "structureType": "FORT" if type in FORT_LINE.slice(1) else type}
		if type in FORT_LINE.slice(1):
			fields["tier"] = type
		session.send("CLAIM_CONTINUATION_SET", fields)
		if base.more != null:
			base.more.orders.select.hud.toast("Garrisoning (%d, %d) — garrison + build %s." % [fields["x"], fields["y"], base.structure_name(type)], "", "info")
		return
	if type in FORT_LINE.slice(1):
		session.tile_command("BUILD_FORT", index, {"tier": type})
	elif type in SIEGE_TIERS:
		session.tile_command("BUILD_SIEGE_BATTERY", index, {"tier": type})
	elif type == "OBSERVATORY":
		session.tile_command("BUILD_OBSERVATORY", index)
	else:
		session.tile_command("BUILD_ECONOMIC_STRUCTURE", index, {"structureType": type})
