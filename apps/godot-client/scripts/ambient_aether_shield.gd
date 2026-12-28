class_name AmbientAetherShield
extends Node3D
## M54 Aether Tower protection field (client-map-3d-aether-protection-
## overlay.ts, client-aether-tower-protection.ts, client-map-3d-aether-
## protection-edges.ts). While a tower tile is selected, or Siphon / Aether
## EMP / Aether Bridge targeting is armed, every tile shielded by its owner's
## towers (within OBSERVATORY_PROTECTION_RADIUS) glows: blue for yours and your
## allies', red for anyone else's, with a solid strip along the field's edge.
## Your own towers come from your tiles; others' from the server's
## AETHER_SHIELDS push once it arrives (it sees towers in fog), visible towers
## before that. Cost: rebuilt only while shown, when tiles or the push change
## and once a second (cooldowns run out); two MultiMesh draws.

const RADIUS := 20  # OBSERVATORY_PROTECTION_RADIUS = OBSERVATORY_RANGE
const FRIENDLY := Color("6ab4ff")
const ENEMY := Color("ff4d6d")
const GLOW_OPACITY := 0.3
const TINT_LIGHTEN := 0.25
const STRIP_WIDTH := 0.1
const EDGE_OPACITY := 0.95
const GLOW_RISE := 0.012
const EDGE_RISE := 0.013
const SHOWN_BY_TARGETING := ["siphon", "aether_emp", "aether_bridge"]
const REBUILD_MS := 1000

var game: LiveGame
var session: LiveSession
var world: WorldData
## AETHER_SHIELDS towers [{x, y, ownerId}], null until the first push.
var server_towers: Variant = null
var _glow: MultiMeshInstance3D
var _edges: MultiMeshInstance3D
var _dirty := true
var _shown := false
var _built_at := -100000


func setup(live: LiveGame) -> void:
	game = live
	session = live.session
	world = live.world
	name = "AmbientAetherShield"
	live.orders.targeting.shield = self
	var glow_mat := AmbientKit.material(Color.WHITE, GLOW_OPACITY, true, false, 2)
	glow_mat.vertex_color_use_as_albedo = true
	glow_mat.vertex_color_is_srgb = true
	_glow = AmbientKit.layer(self, AmbientKit.flat(Vector2.ONE), glow_mat, true)
	var edge_mat := AmbientKit.material(Color.WHITE, EDGE_OPACITY, false, true, 5)
	edge_mat.vertex_color_use_as_albedo = true
	edge_mat.vertex_color_is_srgb = true
	_edges = AmbientKit.layer(self, AmbientKit.flat(Vector2(1.0, STRIP_WIDTH)), edge_mat, true)
	session.tiles_changed.connect(func(_i: PackedInt32Array) -> void: _dirty = true)
	session.raw.connect(func(type: String, body: Dictionary) -> void:
		if type == "AETHER_SHIELDS" and body.get("towers") is Array:
			var towers: Array = []
			for tower: Variant in body["towers"]:
				if tower is Dictionary and String(tower.get("ownerId", "")) != "" and tower.has("x") and tower.has("y"):
					towers.append({"x": int(tower["x"]), "y": int(tower["y"]), "ownerId": String(tower["ownerId"])})
			server_towers = towers
			_dirty = true)


## isAetherProtectionFieldShown (the crystal tab of the tile menu has no Godot twin).
func shown() -> bool:
	var targeting: OrdersTargeting = game.orders.targeting
	if targeting.ability != "":
		return targeting.ability in SHOWN_BY_TARGETING
	var selected: int = game.host.selected
	if selected < 0:
		return false
	var state := session.tile(selected)
	return state.get("observatory") is Dictionary and not bool(state.get("fogged", false))


func _process(_delta: float) -> void:
	var now_shown := shown()
	if now_shown != _shown:
		_shown = now_shown
		_dirty = true
		visible = _shown
	if not _shown:
		return
	var now := Time.get_ticks_msec()
	if (_dirty and now - _built_at >= 200) or now - _built_at >= REBUILD_MS:
		_rebuild()


static func protecting(tower: Dictionary, now: float) -> bool:
	return float(tower.get("cooldownUntil", 0)) <= now and float(tower.get("suppressedUntil", 0)) <= now


## aetherProtectionField: owner -> [tower index, friendly].
func field() -> Dictionary:
	var now := session.now_ms()
	var me := session.self_id
	var allies: Array = session.social.get("allies", [])
	var dormant := {}
	for entry: Variant in session.player.get("dormantStructures", []):
		if entry is Dictionary:
			dormant[String(entry.get("key", ""))] = true
	var out := {}
	var add := func(index: int, owner: String) -> void:
		if not out.has(owner):
			out[owner] = []
		out[owner].append([index, owner == me or owner in allies])
	for index: int in session.observatory_tiles:
		var state := session.tile(index)
		var tower: Dictionary = state["observatory"]
		var owner := String(state.get("ownerId", ""))
		if String(tower.get("status", "")) != "active" or bool(state.get("fogged", false)) or owner == "" or String(tower.get("ownerId", owner)) != owner:
			continue
		if server_towers != null and owner != me:
			continue
		if not protecting(tower, now) or dormant.has("%d,%d:observatory" % [index % world.width, index / world.width]):
			continue
		add.call(index, owner)
	for tower: Dictionary in (server_towers if server_towers != null else []):
		var owner := String(tower["ownerId"])
		if owner == me:
			continue
		var index := AmbientKit.wrap_index(world, tower["x"], tower["y"])
		var seen := session.tile(index)
		if not seen.is_empty() and not bool(seen.get("fogged", false)):
			var seen_tower: Variant = seen.get("observatory")
			if not (String(seen.get("ownerId", "")) == owner and seen_tower is Dictionary and String(seen_tower.get("status", "")) == "active" and protecting(seen_tower, now)):
				continue
		add.call(index, owner)
	return out


## index -> [owner, friendly]: tiles held by a tower's owner within its radius.
func shielded(by_owner: Dictionary) -> Dictionary:
	var out := {}
	for owner: String in by_owner:
		for tower: Array in by_owner[owner]:
			var tx: int = tower[0] % world.width
			var ty: int = tower[0] / world.width
			for dy in range(-RADIUS, RADIUS + 1):
				for dx in range(-RADIUS, RADIUS + 1):
					var index := AmbientKit.wrap_index(world, tx + dx, ty + dy)
					if out.has(index):
						continue
					var state: Variant = session.tiles.get(index)
					if state is Dictionary and String(state.get("ownerId", "")) == owner:
						out[index] = [owner, tower[1]]
	return out


## Tiles where an enemy tower turns an Aether Bridge away (aetherBridgeLandingShielded): a truce lets it land.
func refuses_landing() -> Dictionary:
	var now := session.now_ms()
	var truced := {}
	for truce: Variant in session.social.get("activeTruces", []):
		if truce is Dictionary and float(truce.get("endsAt", 0)) > now:
			truced[String(truce.get("otherPlayerId", ""))] = true
	var tiles := shielded(field())
	for index: int in tiles.keys():
		if tiles[index][1] or truced.has(tiles[index][0]):
			tiles.erase(index)
	return tiles


func _rebuild() -> void:
	_dirty = false
	_built_at = Time.get_ticks_msec()
	var tiles := shielded(field())
	var glow := _glow.multimesh
	glow.instance_count = tiles.size()
	var strips: Array = []
	var i := 0
	for index: int in tiles:
		var x := index % world.width
		var y := index / world.width
		var color: Color = FRIENDLY if tiles[index][1] else ENEMY
		var ground := AmbientKit.corner_mean(world, x, y)
		glow.set_instance_transform(i, Transform3D(Basis(), Vector3(x + 0.5, ground + GLOW_RISE, y + 0.5)))
		glow.set_instance_color(i, color.lerp(Color.WHITE, TINT_LIGHTEN))
		i += 1
		# The outline runs where the neighbour is not shielded by the same owner.
		var half := 0.5 - STRIP_WIDTH / 2.0
		for side: Array in [[Vector2i(0, -1), Vector2(0, -half), false], [Vector2i(0, 1), Vector2(0, half), false], [Vector2i(-1, 0), Vector2(-half, 0), true], [Vector2i(1, 0), Vector2(half, 0), true]]:
			var step: Vector2i = side[0]
			var next: Variant = tiles.get(AmbientKit.wrap_index(world, x + step.x, y + step.y))
			if next is Array and next[0] == tiles[index][0]:
				continue
			var basis := Basis(Vector3.UP, PI / 2.0) if side[2] else Basis()
			strips.append([Transform3D(basis, Vector3(x + 0.5 + side[1].x, ground + EDGE_RISE, y + 0.5 + side[1].y)), color])
	var edges := _edges.multimesh
	edges.instance_count = strips.size()
	for s in strips.size():
		edges.set_instance_transform(s, strips[s][0])
		edges.set_instance_color(s, strips[s][1])
