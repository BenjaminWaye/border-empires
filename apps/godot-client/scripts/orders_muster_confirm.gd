class_name OrdersMusterGate
extends Node
## When "Stage Muster" is offered and what it asks first, as the web client
## does it:
## - client-muster-unlock/: mustering stays off a tile's menu until, this
##   season, a tile we can see belongs to anyone but us (a rival House or the
##   Insurgents). The unlock is kept on the server's hint state
##   (SET_HINT_STATE musterUnlockedSeasonId), read back from INIT and
##   HINT_STATE_SET through SocialState.
## - client-muster-stage-confirm/: the first flag an account raises asks
##   "Stage Muster?" first; after that the row acts at once. Like the web's
##   localStorage, remembered on this device only (FlowStore).

var orders: Orders
var session: LiveSession
var _unlocked_season := ""


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session
	session.tiles_changed.connect(_on_tiles)


func _season() -> String:
	return String(session.season().get("seasonId", ""))


## True once this season's first enemy contact has happened.
func unlocked() -> bool:
	var season := _season()
	if season == "":
		return false
	if _unlocked_season == season:
		return true
	if String(SocialState.of(session).hints.get("musterUnlockedSeasonId", "")) == season:
		_unlocked_season = season
		return true
	return false


func _on_tiles(indices: PackedInt32Array) -> void:
	if unlocked() or _season() == "":
		return
	for index: int in indices:
		var owner := String(session.tile(index).get("ownerId", ""))
		if owner != "" and owner != session.self_id:
			_unlock()
			return


func _unlock() -> void:
	_unlocked_season = _season()
	SocialState.of(session).hints["musterUnlockedSeasonId"] = _unlocked_season
	session.send("SET_HINT_STATE", {"musterUnlockedSeasonId": _unlocked_season})


func _explained_key() -> String:
	return "stage_explained:" + session.self_id


## "Stage Muster": the first time, the confirm card; after that at once.
func stage(tile: int) -> void:
	if bool(FlowStore.read("muster", _explained_key(), false)):
		session.tile_command("SET_MUSTER", tile, {"mode": "HOLD"})
		return
	# The break-pact card the web shows (sheetId "stage-muster"), as the T6
	# card the selection helper already built.
	var cap := orders.state.flag_cap(0)
	orders.select.confirm.show_card("Stage Muster?", "Raises a muster flag on %s." % orders.state.at(tile), [
		"Moves up to %d manpower from your pool onto this tile over time." % cap,
		"Disband Flag returns it to your pool.",
		"Tap the flag, then Attack… or Orders to fight with it.",
	], "Stage Muster", func() -> void:
		FlowStore.write("muster", _explained_key(), true)
		session.tile_command("SET_MUSTER", tile, {"mode": "HOLD"}))
