class_name OrdersMarchResults
extends Node
## Announces how each march ended and any lost AFC (client-march-summary/,
## client-afc-lost-alert.ts). A march's strikes are tallied per flag; when a
## tile update takes the flag out of MARCH its totals are said once: a win as
## a map marker and a Chronicle line, a march that stopped short, lost ground
## or lost its flag on the warn card too. A lost AFC takes the error card,
## which a march never covers.

const MAX_TRACKED := 256

var session: LiveSession
var state: OrdersState
## mark(index, label) pins the map marker; card(text, title, tone) shows the alert card.
var _mark: Callable
var _card: Callable
## Strike commandId -> flag tile, from the strike's start message.
var _strike_flags := {}
## Flag tile -> MarchTally.
var _tallies := {}
## Flag tile -> {aim, stopped, reached, owner} for our marching flags, as of the last update.
var _marching := {}
## Our AFC tiles as of the last update.
var _afcs := {}
## Only a tile delta ends a march or loses an AFC; a map snapshot just resets what is known.
var _live := false
var _error_until := 0


func setup(live: LiveSession, orders_state: OrdersState, mark: Callable, card: Callable) -> void:
	session = live
	state = orders_state
	_mark = mark
	_card = card
	for index: int in state.own_flags():
		_note_flag(index)
	for index: int in session.own_afcs:
		_note_afc(index)
	session.raw.connect(_on_raw)
	session.tiles_changed.connect(_on_tiles)


func _point(index: int) -> Vector2i:
	return Vector2i(index % session.world.width, index / session.world.width)


func _own_muster(index: int) -> Dictionary:
	var muster: Dictionary = state.flags.get(index, {})
	return muster if String(muster.get("ownerId", "")) == session.self_id else {}


func _is_marching(index: int) -> bool:
	return String(_own_muster(index).get("mode", "")) == "MARCH"


static func _stamp(muster: Dictionary, key: String) -> float:
	var value: Variant = muster.get(key)
	return float(value.get("at", 0)) if value is Dictionary else -1.0


func _note_flag(index: int) -> void:
	if not _is_marching(index):
		_marching.erase(index)
		return
	var muster := _own_muster(index)
	_marching[index] = {"aim": MarchTally.march_target(muster), "stopped": _stamp(muster, "marchStopped"), "reached": _stamp(muster, "awaitingOrders"), "owner": String(session.tile(index).get("ownerId", ""))}


func _holds_afc(index: int) -> bool:
	var tile := session.tile(index)
	var afc: Variant = tile.get("afc")
	return String(tile.get("ownerId", "")) == session.self_id and afc is Dictionary and String(afc.get("ownerId", "")) == session.self_id


func _note_afc(index: int) -> void:
	if _holds_afc(index):
		_afcs[index] = true
	else:
		_afcs.erase(index)


func _on_raw(type: String, body: Dictionary) -> void:
	_live = type in ["TILE_DELTA", "TILE_DELTA_BATCH"]
	if type in ["ACTION_ACCEPTED", "COMBAT_START"] and MarchTally.is_strike(body.get("commandId")):
		var flag := state.index_of(body.get("musterOrigin"))
		if flag >= 0:
			_strike_flags[String(body["commandId"])] = flag
			while _strike_flags.size() > MAX_TRACKED:
				_strike_flags.erase(_strike_flags.keys()[0])
	elif type == "COMBAT_RESULT" and MarchTally.is_strike(body.get("commandId")):
		_record(body)


## marchFlagForStrike: the flag its start named, else the launch tile when a
## flag of ours stands there (a step with no travel), else our only marching
## flag; -1 when none is sure.
func _flag_for(body: Dictionary) -> int:
	var id := String(body["commandId"])
	if _strike_flags.has(id):
		var named: int = _strike_flags[id]
		_strike_flags.erase(id)
		return named
	var origin := state.index_of(body.get("origin"))
	if not _own_muster(origin).is_empty():
		return origin
	var marching := state.own_flags().filter(_is_marching)
	return int(marching[0]) if marching.size() == 1 else -1


func _record(body: Dictionary) -> void:
	var flag := _flag_for(body)
	# Its flag stopped marching (or never was): never credit another flag's march.
	if flag < 0 or not _is_marching(flag):
		return
	var aim := MarchTally.march_target(_own_muster(flag))
	var tally: MarchTally = _tallies.get(flag)
	if tally == null or tally.target != aim:
		tally = MarchTally.new()
		tally.target = aim
		_tallies[flag] = tally
	tally.add(body, session.self_id, _point(flag), session.tile(state.index_of(body.get("target"))))


## marchEndFor: how the march recorded in `before` stands now.
func _end_of(index: int, before: Dictionary, tally: MarchTally) -> String:
	if tally != null and tally.flag_lost:
		return "flag_lost"
	if String(session.tile(index).get("ownerId", "")) != String(before["owner"]):
		return "flag_lost"
	var muster := _own_muster(index)
	if muster.is_empty():
		return "ended"
	if _is_marching(index):
		return "marching"
	# endMarch keeps old stamps on the flag, so only a new one ends this march.
	var stopped := _stamp(muster, "marchStopped")
	var reached := _stamp(muster, "awaitingOrders")
	var is_stopped: bool = stopped >= 0.0 and stopped != float(before["stopped"])
	var is_reached: bool = reached >= 0.0 and reached != float(before["reached"])
	if is_stopped and (not is_reached or stopped >= reached):
		return "stopped"
	return "reached" if is_reached else "ended"


func _on_tiles(indices: PackedInt32Array) -> void:
	var bad: Array = []
	var lost: Array = []
	for index: int in indices:
		if _marching.has(index):
			var said := _close_march(index)
			if bool(said.get("bad", false)):
				bad.append(said)
		_note_flag(index)
		if _afcs.has(index) and not _holds_afc(index):
			lost.append(index)
		_note_afc(index)
	if not _live:
		return
	# Marches first: a lost AFC's error card must be the one left showing.
	if not bad.is_empty() and Time.get_ticks_msec() >= _error_until:
		var title := String(bad[0]["title"])
		_card.call(String(bad[0]["detail"]), "%s (+%d more)" % [title, bad.size() - 1] if bad.size() > 1 else title, "warn")
	if not lost.is_empty():
		_announce_afcs(lost)


## Says how one march ended; {} while it still marches or has nothing to say.
func _close_march(index: int) -> Dictionary:
	var before: Dictionary = _marching[index]
	var tally: MarchTally = _tallies.get(index)
	var end := _end_of(index, before, tally)
	if end == "marching":
		# Re-aimed: the old march is over, and the player just gave the order.
		if MarchTally.march_target(_own_muster(index)) != Vector2i(before["aim"]):
			_tallies.erase(index)
		return {}
	_tallies.erase(index)
	if not _live or (end == "ended" and (tally == null or not tally.saw_strikes())):
		return {}
	var said := (tally if tally != null else MarchTally.new()).summary(_point(index), before["aim"], end)
	var focus: Vector2i = said["focus"]
	var at := session.world.index_of(focus.x, focus.y)
	_log("%s · %s" % [said["title"], said["detail"]], at)
	_mark.call(at, String(said["label"]))
	return said


func _announce_afcs(lost: Array) -> void:
	var title := MarchTally.lost_afc_title(lost.map(_point))
	var detail := MarchTally.AFC_REPLACEMENT if _afcs.is_empty() and _holds_land() else ""
	_log("%s. %s" % [title, detail] if detail != "" else title + ".", int(lost[0]))
	_error_until = Time.get_ticks_msec() + HudToast.SHOWN_MS
	_card.call(detail, title, "error")


func _holds_land() -> bool:
	for index: int in session.tiles:
		if String(session.tiles[index].get("ownerId", "")) == session.self_id:
			return true
	return false


## A Chronicle line without the toast.
func _log(text: String, index: int) -> void:
	session.chronicle.push_front({"text": text, "kind": "combat", "at": session.now_ms(), "tile": index})
	if session.chronicle.size() > 200:
		session.chronicle.resize(200)
