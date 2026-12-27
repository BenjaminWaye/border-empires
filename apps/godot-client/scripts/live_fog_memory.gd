class_name LiveFogMemory
extends RefCounted
## What stood on explored land out of sight, as the server last saw us see it
## (the login message's `rememberedTiles`, client-remembered-tiles.ts).

const CONTENT := ["resource", "town", "townName", "dockId", "fort", "observatory", "siegeBattery", "economicStructure", "waystation", "afc", "naturalWonder"]


## A login message's tiles are all we see now: everything else we know goes
## under fog as we last saw it, and the server's memories fill in the rest.
## What we froze ourselves wins over the server's copy, which may be older.
static func take_login(session: LiveSession, init: Dictionary) -> void:
	var world := session.world
	var now: Array = HudScreenBase.as_array(HudScreenBase.as_dict(init.get("initialState")).get("tiles"))
	var seen := {}
	for entry: Variant in now:
		if entry is Dictionary and entry.has("x") and entry.has("y"):
			seen[world.index_of(int(entry["x"]), int(entry["y"]))] = true
	var gone := PackedInt32Array()
	for index: int in session.tiles:
		var state: Dictionary = session.tiles[index]
		if not seen.has(index) and not state.is_empty() and not bool(state.get("fogged", false)):
			state["visibilityState"] = "FOG"
			state["fogged"] = true
			gone.append(index)
	var remembered: Array = []
	for entry: Variant in HudScreenBase.as_array(HudScreenBase.as_dict(init.get("player")).get("rememberedTiles")):
		if not (entry is Dictionary) or not entry.has("x") or not entry.has("y"):
			continue
		var index := world.index_of(int(entry["x"]), int(entry["y"]))
		var state := session.tile(index)
		if not seen.has(index) and not CONTENT.any(func(key: String) -> bool: return state.has(key)):
			remembered.append(entry)
	session._apply(remembered, true)
	session._apply(now, true)
	if not gone.is_empty():
		session.tiles_changed.emit(gone)
