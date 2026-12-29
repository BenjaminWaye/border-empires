class_name OrdersMarchResults
extends Node
## Announces how each march ended and any lost AFC (client-march-summary/,
## client-afc-lost-alert.ts). A march's strikes are tallied per flag; when a
## tile update takes the flag out of MARCH its totals are said once: a win as
## a map marker and a Chronicle line, a march that stopped short, lost ground
## or lost its flag on the warn card too. A lost AFC takes the error card,
## which a march never covers. Results and tile updates come on two sockets
## with no order between them, so a march that ends while a strike of its own
## is due but unreported waits up to HOLD_MS for that result
## (client-march-held-end.ts).

const MAX_TRACKED := 256
## A strike due this soon counts as due; one this long overdue was dropped by the server.
const DUE_SOON_MS := 2000.0
const OVERDUE_MS := 10000.0
const HOLD_MS := 3000

var session: LiveSession
var state: OrdersState
## mark(index, label) pins the map marker; card(text, title, tone) shows the alert card.
var _mark: Callable
var _card: Callable
## Strike commandId -> {flag, launch, due, before, claimed} from its start message: the
## flag it named (-1 for a step with no travel, whose launch tile is the flag),
## when its result is due, what stood on its target, and whether an ended march
## is waiting for it (or gave up on it), so no later march may count it.
var _strikes := {}
## Ended marches waiting for results: {index, before, tally, end, waiting, until}.
var _held: Array[Dictionary] = []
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
		_strikes[String(body["commandId"])] = {
			"flag": state.index_of(body.get("musterOrigin")), "launch": state.index_of(body.get("origin")),
			"due": float(body.get("resolvesAt", 0)), "before": _prize(state.index_of(body.get("target"))), "claimed": false,
		}
		while _strikes.size() > MAX_TRACKED:
			_strikes.erase(_strikes.keys()[0])
	elif type == "COMBAT_RESULT" and MarchTally.is_strike(body.get("commandId")):
		_record(body)
	elif type == "FRONTIER_RESULT" and MarchTally.is_strike(body.get("commandId")):
		# A step that claimed open ground gets this and no COMBAT_RESULT, and only when it lands.
		_record(body.merged({"attackerWon": true}))


## What a strike on `index` could take, as it stands now.
func _prize(index: int) -> Dictionary:
	var tile := session.tile(index)
	return {"ownerId": String(tile.get("ownerId", "")), "town": tile.get("town"), "afc": tile.get("afc"), "tile": tile.duplicate()}


## marchFlagForStrike: the flag its start named, else its launch tile (a step
## with no travel launches from the flag). With no start seen, the launch tile
## when a flag of ours stands there, else our only marching flag; -1 when none is sure.
func _flag_for(body: Dictionary, start: Dictionary) -> int:
	if not start.is_empty():
		return int(start["flag"]) if int(start["flag"]) >= 0 else int(start["launch"])
	var origin := state.index_of(body.get("origin"))
	if not _own_muster(origin).is_empty():
		return origin
	var marching := state.own_flags().filter(_is_marching)
	return int(marching[0]) if marching.size() == 1 else -1


func _record(body: Dictionary) -> void:
	var id := String(body["commandId"])
	var start: Dictionary = _strikes.get(id, {})
	_strikes.erase(id)
	# The capture's tile update can beat this result: the target then already reads as ours, its town no prize.
	var before := _prize(state.index_of(body.get("target")))
	if start.has("before") and before["ownerId"] == session.self_id:
		before = start["before"]
	var won := OrdersBattle.won_label(body, before["tile"]) if bool(body.get("attackerWon", false)) and String(body.get("defenderOwnerId", "")) != "" else ""
	var prize := won if OrdersBattle.is_prize(won) else ""
	for held: Dictionary in _held:
		if held["waiting"].has(id):
			(held["tally"] as MarchTally).add(body, session.self_id, _point(held["index"]), before, prize)
			held["waiting"].erase(id)
			return
	# Its march was reported without it: too late to count, and not the flag's next march's.
	if bool(start.get("claimed", false)):
		return
	var flag := _flag_for(body, start)
	# Its flag stopped marching (or never was): never credit another flag's march.
	if flag < 0 or not _is_marching(flag):
		return
	var aim := MarchTally.march_target(_own_muster(flag))
	var tally: MarchTally = _tallies.get(flag)
	if tally == null or tally.target != aim:
		tally = MarchTally.new()
		tally.target = aim
		_tallies[flag] = tally
	tally.add(body, session.self_id, _point(flag), before, prize)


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
	_warn(bad)
	if not lost.is_empty():
		_announce_afcs(lost)


## One card for however many marches went badly; never over a lost AFC's.
func _warn(bad: Array) -> void:
	if bad.is_empty() or Time.get_ticks_msec() < _error_until:
		return
	var title := String(bad[0]["title"])
	_card.call(String(bad[0]["detail"]), "%s (+%d more)" % [title, bad.size() - 1] if bad.size() > 1 else title, "warn")


## Announces the held marches whose results are in, or have run out of time.
## Runs a frame after the result, so the strike's own toast never covers it.
func _process(_delta: float) -> void:
	if _held.is_empty():
		return
	var ready := _held.filter(func(held: Dictionary) -> bool: return held["waiting"].is_empty() or Time.get_ticks_msec() >= int(held["until"]))
	var bad: Array = []
	for held: Dictionary in ready:
		_held.erase(held)
		var tally: MarchTally = held["tally"]
		var said := _report(held["index"], held["before"], tally, "flag_lost" if tally.flag_lost else String(held["end"]))
		if bool(said.get("bad", false)):
			bad.append(said)
	_warn(bad)


## Claims, for a march that just ended, its flag's strikes that are due but have no result yet; each once.
func _claim_awaited(index: int) -> Array:
	var now := session.now_ms()
	var awaited := _strikes.keys().filter(func(id: String) -> bool:
		var start: Dictionary = _strikes[id]
		var flag: int = start["flag"] if int(start["flag"]) >= 0 else int(start["launch"])
		return not start["claimed"] and flag == index and float(start["due"]) <= now + DUE_SOON_MS and float(start["due"]) >= now - OVERDUE_MS)
	for id: String in awaited:
		_strikes[id]["claimed"] = true
	return awaited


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
	if not _live:
		return {}
	var awaited := _claim_awaited(index)
	if not awaited.is_empty():
		_held.append({"index": index, "before": before, "tally": tally if tally != null else MarchTally.new(), "end": end, "waiting": awaited, "until": Time.get_ticks_msec() + HOLD_MS})
		return {}
	return _report(index, before, tally, end)


## The Chronicle line and marker of an ended march; {} when it has nothing to say.
func _report(index: int, before: Dictionary, tally: MarchTally, end: String) -> Dictionary:
	if end == "ended" and (tally == null or not tally.saw_strikes()):
		return {}
	var sums: MarchTally = tally if tally != null else MarchTally.new()
	var garrison := sums.garrisonable(func(spot: Vector2i) -> bool:
		var state := session.tile(session.world.index_of(spot.x, spot.y))
		return not TileActionCosts.ignores_reach(state) and TileActionCosts.rival_reach_reason(session, state) != "")
	var said := sums.summary(_point(index), before["aim"], end, garrison)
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
