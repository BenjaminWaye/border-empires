class_name LiveSession
extends Node
## A player's session on a real game server: logs in, keeps the player's
## figures, and writes the tiles the server shows us into Territory.

signal joined
signal lost(reason: String)
signal player_changed
signal rejected(text: String)
## Tiles the server showed for the first time; the storm clears over them.
signal explored_more

const CHUNK_SIZE := 64

var client := LiveClient.new()
var init := {}
var self_id := ""
var player := {}
var world: WorldData
var territory: Territory
## Tile index of our first town: where the camera starts.
var home := -1
## Tile index → true for every tile the server has shown us unfogged.
var explored := {}
var _seq := 1
var _subscribed := Vector3i(-1, -1, -1)
var _pending: Array = []


func start(url: String, token: String) -> void:
	add_child(client)
	client.message.connect(_on_message)
	client.closed.connect(func(reason: String) -> void: lost.emit(reason))
	var error := client.connect_to(url, token)
	if error != OK:
		lost.emit("could not open %s" % url)


## The world's seed and map style, from the login message.
func season() -> Dictionary:
	return init.get("config", {}).get("season", {})


func self_empire() -> int:
	return int(territory.ids.get(self_id, 1)) if territory != null else 1


## Hands over the world once it is loaded; tiles received so far are applied.
func bind(world_data: WorldData, territory_state: Territory) -> void:
	world = world_data
	territory = territory_state
	_apply(init.get("initialState", {}).get("tiles", []), true)
	for batch: Array in _pending:
		_apply(batch[0], batch[1])
	_pending.clear()


## Asks for the map round a point; the server sends the chunks we may see.
func watch(focus: Vector3, radius := 1) -> void:
	var want := Vector3i(int(floor(focus.x / CHUNK_SIZE)), int(floor(focus.z / CHUNK_SIZE)), radius)
	if want == _subscribed or not client.is_open():
		return
	_subscribed = want
	client.send({"type": "SUBSCRIBE_CHUNKS", "cx": want.x, "cy": want.y, "radius": radius})


## Claims a neutral tile from one of ours beside it. The server decides.
func expand(from: Vector2i, to: Vector2i) -> void:
	_command({"type": "EXPAND", "fromX": from.x, "fromY": from.y, "toX": to.x, "toY": to.y})


func _command(body: Dictionary) -> void:
	body["clientSeq"] = _seq
	body["commandId"] = "godot-%d-%d" % [Time.get_ticks_msec(), _seq]
	_seq += 1
	client.send(body)


func _on_message(type: String, body: Dictionary) -> void:
	match type:
		"INIT":
			init = body
			player = body.get("player", {})
			self_id = String(player.get("id", ""))
			_seq = maxi(1, int(body.get("recovery", {}).get("nextClientSeq", 1)))
			joined.emit()
		"PLAYER_UPDATE":
			player.merge(body, true)
			player_changed.emit()
		"TILE_DELTA":
			_take(body.get("tiles", [body.get("tile", body)]), false)
		"TILE_DELTA_BATCH":
			_take(body.get("tiles", []), false)
		"CHUNK_FULL":
			_take(body.get("tilesMaskedByFog", []), true)
		"CHUNK_BATCH":
			for chunk: Dictionary in body.get("chunks", []):
				_take(chunk.get("tilesMaskedByFog", []), true)
		"ERROR":
			rejected.emit(String(body.get("message", body.get("code", "rejected"))))


func _take(tiles: Array, full: bool) -> void:
	if territory == null:
		_pending.append([tiles, full])
	else:
		_apply(tiles, full)


## `full` tiles state everything the server will tell us about a tile, so a
## missing owner means neutral; a delta only changes the fields it carries.
func _apply(tiles: Array, full: bool) -> void:
	var grew := false
	for tile: Variant in tiles:
		if not (tile is Dictionary) or not tile.has("x") or not tile.has("y"):
			continue
		var x := int(tile["x"])
		var y := int(tile["y"])
		if not world.in_bounds(x, y) or bool(tile.get("fogged", false)):
			continue
		var index := world.index_of(x, y)
		if not explored.has(index):
			explored[index] = true
			grew = true
		if tile.has("ownerId") or full:
			var owner: Variant = tile.get("ownerId")
			var empire := int(territory.ids.get(owner, 0)) if owner is String else 0
			territory.set_owner(index, empire)
			if owner is String and owner == self_id and home < 0 and tile.has("townName"):
				home = index
				territory.capitals[empire] = index
	territory.flush()
	if grew:
		explored_more.emit()
