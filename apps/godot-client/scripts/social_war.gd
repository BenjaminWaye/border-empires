class_name SocialWar
extends RefCounted
## Who we are at war with, as the web client's client-war-status.ts reads it:
## a live fight with a House (our attack on them, theirs on us, or a muster
## flag of either side fighting the other's tile), held for two minutes after
## the last sign so the stance does not flicker. Allies and truce partners are
## never at war. The web client also counts a hostile flag standing within
## reach of our border; that reach scan is not ported.

const HOLD_MS := 120000.0

var state: SocialState
var _until := {}


func _init(social: SocialState) -> void:
	state = social
	state.session.raw.connect(_on_raw)
	state.session.tiles_changed.connect(_on_tiles)


func _on_raw(type: String, body: Dictionary) -> void:
	match type:
		"COMBAT_START", "COMBAT_RESULT", "COMBAT_RESOLVED":
			_mark(String(body.get("defenderOwnerId", "")))
			_mark(String(body.get("attackerOwnerId", body.get("attackerId", ""))))
		"ATTACK_ALERT":
			_mark(String(body.get("attackerId", body.get("attackerOwnerId", ""))))


func _mark(id: String) -> void:
	if id != "" and id != state.session.self_id and not id.begins_with("barbarian"):
		_until[id] = state.session.now_ms() + HOLD_MS
		state.touched()


func _friendly(id: String) -> bool:
	return id in state.allies() or not state.truce_with(id).is_empty()


func _on_tiles(indices: PackedInt32Array) -> void:
	var session := state.session
	for index: int in indices:
		var tile: Dictionary = session.tiles.get(index, {})
		var muster: Variant = tile.get("muster")
		if not (muster is Dictionary) or muster.get("fightX") == null or muster.get("fightY") == null:
			continue
		var fight: Dictionary = session.tiles.get(session.world.index_of(int(muster["fightX"]), int(muster["fightY"])), {})
		var flag_owner := String(muster.get("ownerId", tile.get("ownerId", "")))
		var fight_owner := String(fight.get("ownerId", ""))
		if flag_owner == session.self_id and fight_owner != "":
			_mark(fight_owner)
		elif fight_owner == session.self_id:
			_mark(flag_owner)


func opponents() -> Array:
	var now := state.session.now_ms()
	var out: Array = []
	for id: String in _until.keys():
		if float(_until[id]) <= now:
			_until.erase(id)
		elif not _friendly(id):
			out.append(id)
	return out
