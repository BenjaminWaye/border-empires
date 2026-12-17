class_name FlowAudio
extends Node
## Music and effects, as the web client plays them (client-audio.ts,
## client-war-music-signal.ts, client-location-theme.ts): a calm playlist
## that gives way to tension and combat tracks, a short theme when a town,
## dock, wonder or battle tile is opened, the AFC drop roar and the city
## fanfare. Files are the web client's own, converted by
## tools/convert-audio.sh into res://audio. Muted when the player says so,
## and always in --snap test runs.

const DIR := "res://audio/"
const CALM := ["aether-forger-frontier", "aetherium-frontier"]
const TENSION := ["march", "front"]
const COMBAT := ["battle-v1", "battle-v2"]
const LOCATION := {"town": "town", "dock": "dock", "wonder": "wonder", "battle": "battle-tile"}
const FADE_S := 0.9
const RESUME_DELAY_S := 0.6
const AFC_DROP_GAIN := 0.32
const FANFARE_GAIN := 0.6
const FANFARE_MAX_S := 9.5
const WAR_HOLD_S := 120.0
const TIERS := ["SETTLEMENT", "TOWN", "CITY", "GREAT_CITY", "METROPOLIS"]

var flow: FlowGame
var session: LiveSession
var mode := "calm"
var _music := AudioStreamPlayer.new()
var _theme := AudioStreamPlayer.new()
var _drop := AudioStreamPlayer.new()
var _fanfare := AudioStreamPlayer.new()
var _calm_index := 0
var _ducked := false
var _fade: Tween
var _war_until := 0.0
var _clock := 0.0
var _selected := -1
var _tiers := {}
var _paused := false


func setup(owner_flow: FlowGame) -> void:
	flow = owner_flow
	session = flow.session
	for player: AudioStreamPlayer in [_music, _theme, _drop, _fanfare]:
		add_child(player)
	_music.finished.connect(_next_track)
	_theme.finished.connect(_theme_ended)
	session.raw.connect(_on_raw)
	session.tiles_changed.connect(_on_tiles)
	for index: int in session.own_towns:
		_tiers[index] = _tier(index)
	apply_settings()
	if not FlowStore.muted():
		_play(_entry_track())


static func linear(muted: bool, volume: float, gain := 1.0) -> float:
	return 0.0 if muted else clampf(volume, 0.0, 1.0) * gain


func _target() -> float:
	return linear(FlowStore.muted(), FlowStore.volume())


func _set_gain(player: AudioStreamPlayer, value: float) -> void:
	player.volume_db = linear_to_db(maxf(value, 0.0001))


## Called by Settings after a change.
func apply_settings() -> void:
	if not _ducked:
		_set_gain(_music, _target())
	_set_gain(_theme, _target())
	_set_gain(_drop, _target() * AFC_DROP_GAIN)
	_set_gain(_fanfare, _target() * FANFARE_GAIN)
	if FlowStore.muted():
		for player: AudioStreamPlayer in [_music, _theme, _drop, _fanfare]:
			player.stream_paused = true
	else:
		for player: AudioStreamPlayer in [_music, _theme]:
			player.stream_paused = false
		if not _music.playing and not _ducked:
			_play(_entry_track())


func _stream(name: String) -> AudioStream:
	var path := DIR + name + ".mp3"
	return load(path) if ResourceLoader.exists(path) else null


func _play(name: String) -> void:
	var stream := _stream(name)
	if stream == null:
		return
	_music.stream = stream
	_music.play()


func _entry_track() -> String:
	if mode == "tension":
		return TENSION.pick_random()
	if mode == "combat":
		return COMBAT.pick_random()
	_calm_index = 0
	return CALM[0]


func _next_track() -> void:
	if FlowStore.muted() or _ducked:
		return
	if mode == "calm":
		_calm_index = (_calm_index + 1) % CALM.size()
		_play(CALM[_calm_index])
	else:
		_play((TENSION if mode == "tension" else COMBAT).pick_random())


func _fade_music(to: float, seconds: float, then := Callable()) -> void:
	if _fade != null:
		_fade.kill()
	_fade = create_tween()
	_fade.tween_method(func(value: float) -> void: _set_gain(_music, value), db_to_linear(_music.volume_db), to, seconds)
	if then.is_valid():
		_fade.tween_callback(then)


## "combat" beats "tension" beats "calm" (updateMusicForGameState).
static func mode_for(combat: bool, tension: bool) -> String:
	return "combat" if combat else ("tension" if tension else "calm")


func set_mode(next: String) -> void:
	if next == mode:
		return
	mode = next
	if FlowStore.muted():
		return
	if _ducked:
		_music.stop()
		return
	_fade_music(0.0, FADE_S, func() -> void:
		_play(_entry_track())
		_fade_music(_target(), FADE_S))


## A tile's own theme; calm music steps aside for it, war music plays on.
func play_location(kind: String) -> void:
	var stream := _stream(String(LOCATION.get(kind, "")))
	if stream == null or FlowStore.muted():
		return
	if mode == "calm":
		_ducked = true
		_fade_music(0.0, FADE_S, func() -> void: _music.stream_paused = true)
	_theme.stream = stream
	_set_gain(_theme, _target())
	_theme.play()


func _theme_ended() -> void:
	if not _ducked:
		return
	await get_tree().create_timer(RESUME_DELAY_S).timeout
	_ducked = false
	_music.stream_paused = false
	if not _music.playing:
		_play(_entry_track())
	_set_gain(_music, 0.0)
	_fade_music(_target(), FADE_S * 2.0)


func play_afc_drop() -> void:
	_one_shot(_drop, "afc-drop-rocket", AFC_DROP_GAIN)


func play_city_fanfare() -> void:
	_one_shot(_fanfare, "city-fanfare", FANFARE_GAIN)
	get_tree().create_timer(FANFARE_MAX_S).timeout.connect(_fanfare.stop)


func _one_shot(player: AudioStreamPlayer, name: String, gain: float) -> void:
	var stream := _stream(name)
	if stream == null or FlowStore.muted():
		return
	player.stream = stream
	player.stream_paused = false
	_set_gain(player, _target() * gain)
	player.play()


func _on_raw(type: String, body: Dictionary) -> void:
	match type:
		# The AFC-drop rocket plays when the drop itself starts (afc_join_drop.gd), as on the web.
		"COMBAT_START", "ATTACK_ALERT":
			_war_until = Time.get_ticks_msec() / 1000.0 + WAR_HOLD_S


func _tier(index: int) -> int:
	var town: Variant = session.tile(index).get("town")
	return TIERS.find(String(town.get("populationTier", ""))) if town is Dictionary else -1


## A town of ours reaching a higher tier gets the fanfare.
func _on_tiles(indices: PackedInt32Array) -> void:
	for index in indices:
		if not session.own_towns.has(index):
			_tiers.erase(index)
			continue
		var now := _tier(index)
		if _tiers.has(index) and now > int(_tiers[index]) and int(_tiers[index]) >= 0:
			play_city_fanfare()
		_tiers[index] = now


## What theme a tile has, if any (locationThemeForTile).
func theme_for(index: int) -> String:
	var state := session.tile(index)
	if state.is_empty():
		return ""
	for id: String in session.actions:
		if int(session.actions[id].get("target", -1)) == index and String(session.actions[id].get("type", "")) != "EXPAND":
			return "battle"
	if state.has("naturalWonder") or state.has("wonder"):
		return "wonder"
	if state.has("dockId"):
		return "dock"
	if (state.has("town") or state.has("townName")) and String(state.get("ownerId", "")) == session.self_id:
		return "town"
	return ""


func _process(delta: float) -> void:
	_clock += delta
	if _clock < 0.25:
		return
	_clock = 0.0
	var now := Time.get_ticks_msec() / 1000.0
	var fighting := false
	for id: String in session.actions:
		if String(session.actions[id].get("type", "")) != "EXPAND":
			fighting = true
	if fighting:
		_war_until = now + WAR_HOLD_S
	set_mode(mode_for(now < _war_until, not session.own_musters.is_empty()))
	var selected := int(flow.host.get("selected"))
	if selected != _selected:
		_selected = selected
		if selected >= 0:
			var kind := theme_for(selected)
			if kind != "":
				play_location(kind)


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_PAUSED or what == NOTIFICATION_APPLICATION_FOCUS_OUT and OS.has_feature("mobile"):
		_paused = true
		for player: AudioStreamPlayer in [_music, _theme, _drop, _fanfare]:
			player.stream_paused = true
	elif (what == NOTIFICATION_APPLICATION_RESUMED or what == NOTIFICATION_APPLICATION_FOCUS_IN) and _paused:
		_paused = false
		if not FlowStore.muted():
			_music.stream_paused = _ducked
			_theme.stream_paused = false
