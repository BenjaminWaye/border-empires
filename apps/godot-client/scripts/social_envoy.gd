class_name SocialEnvoy
extends Node
## First contact (client-ai-envoy-contact.ts): notes every House whose land
## comes into view, records the ones already in sight at the first load
## (AI_ENVOY_SEED), then asks the server for each new House's card one at a
## time (AI_ENVOY_REQUEST) and queues the cards it answers with.

const MAX_ASKED := 256
const REQUEST_TIMEOUT := 20.0
const SEED_DELAY := 4.0
## Cards per session from Houses that saw us first (AI_ENVOY_MAX_UNPLACED_CARDS); the rest come next time.
const MAX_UNPLACED_CARDS := 3

var state: SocialState
## House id -> tile index where it was first seen.
var seen_owners := {}
## Cards waiting to be shown, oldest first (the AI_ENVOY payloads).
var cards: Array = []
var _asked := {}
var _queue: Array = []
var _seeded := false
var _seed_sent := false
var _waiting := ""
var _unplaced_cards := 0
var _clock := 0.0
var _since_join := 0.0


func _ready() -> void:
	state.session.tiles_changed.connect(_on_tiles)
	state.session.raw.connect(_on_raw)
	for index: int in state.session.tiles:
		_note(index, true)
	_note_seen_by(state.session.houses_saw_us.get("houseIds"))


func _on_tiles(indices: PackedInt32Array) -> void:
	for index: int in indices:
		_note(index, not _seed_sent)


func _note(index: int, _initial: bool) -> void:
	var owner := String(state.session.tiles[index].get("ownerId", "")) if state.session.tiles.has(index) else ""
	if owner == "" or owner == state.session.self_id or owner.begins_with("barbarian") or seen_owners.has(owner):
		return
	seen_owners[owner] = index
	if owner in state.allies() or _asked.has(owner) or _asked.size() >= MAX_ASKED:
		return
	_asked[owner] = true
	_queue.append(owner)


## Houses that have seen our land (noteSeenByHouses): asked about with no tile, so their card never says where.
func _note_seen_by(ids: Variant) -> void:
	for id: Variant in ids if ids is Array else []:
		var owner := String(id)
		if owner == "" or owner == state.session.self_id or owner.begins_with("barbarian") or owner in state.allies() or _asked.has(owner) or _asked.size() >= MAX_ASKED:
			continue
		_asked[owner] = true
		_queue.append(owner)


func _process(delta: float) -> void:
	var session := state.session
	if session.init.is_empty() or session.world == null:
		return
	_since_join += delta
	if _since_join > SEED_DELAY and state.test_act.begins_with("envoy-replay:"):  # test help: shows a card the server sent earlier, saved as JSON
		var saved: Variant = JSON.parse_string(FileAccess.get_file_as_string(state.test_act.trim_prefix("envoy-replay:")))
		state.test_act = ""
		if saved is Dictionary:
			_on_raw("AI_ENVOY", saved)
	if not _seed_sent:
		if _since_join < SEED_DELAY or not state.supports("AI_ENVOY_SEED"):
			return
		_seed_sent = true
		# test help: --act=envoy seeds nothing, so the Houses already in view send their cards
		var seeded: Array = [] if state.test_act == "envoy" else seen_owners.keys().slice(0, MAX_ASKED)
		session.send("AI_ENVOY_SEED", {"targetPlayerIds": seeded})
		return
	if not _seeded:
		return
	if _waiting != "":
		_clock += delta
		if _clock < REQUEST_TIMEOUT:
			return
		_waiting = ""
	if _queue.is_empty() or not state.supports("AI_ENVOY_REQUEST"):
		return
	_waiting = _next_house()
	if _waiting == "":
		return
	_clock = 0.0
	var index := int(seen_owners.get(_waiting, -1))
	if index < 0:  # it saw us first: no place to name
		session.send("AI_ENVOY_REQUEST", {"targetPlayerId": _waiting})
		return
	session.send("AI_ENVOY_REQUEST", {"targetPlayerId": _waiting, "x": index % session.world.width, "y": index / session.world.width})


## The next House to ask about; past the limit, only ones whose land we have seen.
func _next_house() -> String:
	for i in _queue.size():
		if seen_owners.has(_queue[i]) or _unplaced_cards < MAX_UNPLACED_CARDS:
			return String(_queue.pop_at(i))
	return ""


func _on_raw(type: String, body: Dictionary) -> void:
	match type:
		"COMBAT_START":
			if MarchTally.is_strike(body.get("commandId")):
				_fight_until = maxf(_fight_until, float(body.get("resolvesAt", 0)))
		"HOUSES_SAW_YOU":
			_note_seen_by(body.get("houseIds"))
		"AI_ENVOY_SEED_DONE":
			_seeded = true
		"AI_ENVOY_NONE":
			if String(body.get("targetPlayerId", "")) == _waiting:
				_waiting = ""
		"AI_ENVOY":
			var id := String(body.get("targetPlayerId", ""))
			if id == _waiting:
				_waiting = ""
			for card: Dictionary in cards:
				if String(card.get("targetPlayerId", "")) == id:
					return
			if not (body.get("anchor") is Dictionary):
				_unplaced_cards += 1
			cards.append(body)
			state.met[id] = true
			state.touched()


## Quiet time after one envoy before the next (AI_ENVOY_GAP_MS).
const GAP_MS := 120000
var _quiet_until := 0


## A card over a fight hid how it ended: it waits for the player's own strikes, this long at most (AI_ENVOY_FIGHT_HOLD_MS).
const FIGHT_HOLD_MS := 180000
## The word on how it ended has the map to itself this long (FIGHT_RESULT_READ_MS).
const RESULT_READ_MS := 6000.0
var _fight_until := 0.0
var _holding := false
var _held_since := 0
var _on_show := ""
## The flight report is read before an envoy opens (fast playtest run 13, pt-explorer).
var report_up := func() -> bool: return FullscreenCards.current != null and FullscreenCards.report_up(FullscreenCards.current.game)


func current() -> Dictionary:
	if cards.is_empty() or Time.get_ticks_msec() < _quiet_until:
		return {}
	var id := String(cards[0].get("targetPlayerId", ""))
	if _on_show != id and (_held_by_fight() or report_up.call()):
		return {}
	_on_show = id
	_holding = false
	return cards[0]


func _held_by_fight() -> bool:
	if state.session.now_ms() >= _fight_until + RESULT_READ_MS:
		return false
	if not _holding:
		_holding = true
		_held_since = Time.get_ticks_msec()
	return Time.get_ticks_msec() - _held_since < FIGHT_HOLD_MS


## Closes the card on show with the player's answer and brings up the next.
## `demanded`: false when a demanding House asked for nothing, so refusing is free (asksNothing).
func answer(reply: String, demanded := true) -> void:
	if cards.is_empty():
		return
	var card: Dictionary = cards.pop_front()
	_quiet_until = Time.get_ticks_msec() + GAP_MS
	_on_show = ""
	var fields := {"targetPlayerId": String(card.get("targetPlayerId", "")), "answer": reply}
	if not demanded:
		fields["demanded"] = false
	state.session.send("AI_ENVOY_ANSWER", fields)
	state.touched()
