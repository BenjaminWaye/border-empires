class_name LiveTileBooks
extends RefCounted
## Keeps LiveSession's tile indexes up to date as each tile changes, so
## screens, the tracker and the tile panel never scan every tile.

## Resources the tracker's FOOD rows look for (OrdersTrackerRows.FOOD_YIELD).
const FOOD_RESOURCES := ["FARM", "FISH"]


static func take(session: LiveSession, index: int, state: Dictionary, mine: bool) -> void:
	_index(session.own_afcs, index, mine and state.has("afc"))
	_index(session.own_towns, index, mine and (state.has("town") or state.has("townName")))
	_index(session.own_musters, index, mine and state.has("muster"))
	var built: Variant = state.get("economicStructure")
	var type := String(built.get("type", "")) if built is Dictionary else ""
	_index(session.own_structures, index, mine and built is Dictionary and built.get("status", "") == "active", type)
	# Relay Beacons in any state count toward the next beacon's price.
	_index(session.own_beacons, index, mine and type == "RELAY_BEACON")
	_index(session.food_tiles, index, String(state.get("resource", "")) in FOOD_RESOURCES)
	_index(session.afc_tiles, index, state.get("afc") is Dictionary)
	_index(session.own_works, index, mine and built is Dictionary, type)
	_index(session.town_tiles, index, state.has("town"))
	_index(session.waystation_tiles, index, state.get("waystation") is Dictionary)
	# Every known Aether Tower and prospect-clue tile (the ambient map layers).
	_index(session.observatory_tiles, index, state.get("observatory") is Dictionary)
	_index(session.prospect_tiles, index, state.has("prospectSignature"))


static func _index(book: Dictionary, index: int, present: bool, value: Variant = true) -> void:
	if present:
		book[index] = value
	else:
		book.erase(index)
