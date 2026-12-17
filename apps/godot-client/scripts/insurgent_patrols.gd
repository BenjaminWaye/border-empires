class_name InsurgentPatrols
extends Node3D
## The two soldiers patrolling every Insurgent camp (client-map-3d-planetary-
## defense-overlay.ts with client-map-3d-planetary-defense-patrol.ts): the
## Planetary Defense sentry model walks (PistolWalk) between pseudo-random
## waypoints inside its camp tile and pauses (PistolIdle). A soldier's pose is
## a pure function of (tile, soldier, time), as on the web, so every client
## shows the same walk. An outpost's soldiers keep to its yard, off the
## pillbox; a camp in a captured town or dock patrols the default disc.
## Kept cheap: at most MAX_TILES camps (the nearest to the camera), camps are
## rescanned once a second, and only the visible slots animate.

const MODEL := "res://models/popup-marine-planetary-defense-24bone.glb"
const MAX_TILES := 32  # MAX_RENDERED_TILES
const SOLDIERS_PER_TILE := 2
const PATROL_RADIUS := 0.26
const PATROL_WALK_MS := 2600.0
const PATROL_CYCLE_MS := 4200
const MODEL_SCALE := 3.5  # MARINE_MODEL_SCALE
## OUTPOST_PATROL_YARD: [minX, maxX, minZ, maxZ] from the tile centre.
const YARD := [-0.22, 0.16, 0.21, 0.28]
const MASK := 0xFFFFFFFF

## PLANETARY_DEFENSE_ARMOR_COLOR, multiplying the model's baked vertex paint (createMarineMaterial).
const ARMOR := Color("#5c636b")

var game: LiveGame
var _scene: PackedScene
var _armor := StandardMaterial3D.new()
## Slot: {index, yard, soldiers: [{root, player, walking}]}
var _slots: Array = []
var _scan := 1.0


func _init(live: LiveGame) -> void:
	game = live
	name = "InsurgentPatrols"
	if ResourceLoader.exists(MODEL):
		_scene = load(MODEL)
	_armor.albedo_color = ARMOR
	_armor.vertex_color_use_as_albedo = true
	_armor.roughness = 0.4
	_armor.metallic = 0.4


## Math.imul: the low 32 bits of a product.
static func _imul(a: int, b: int) -> int:
	return ((a & MASK) * (b & MASK)) & MASK


static func hash32(a: int, b: int, c: int) -> int:
	var h := (2166136261 ^ _imul(a, 374761393)) & MASK
	h = _imul(h ^ (b & MASK), 668265263)
	h = _imul(h ^ (c & MASK), 2246822519)
	h ^= h >> 15
	h = _imul(h, 3266489917)
	h ^= h >> 16
	return h & MASK


static func _unit(h: int) -> float:
	return float(h % 10007) / 10007.0


static func _waypoint(wx: int, wy: int, soldier: int, leg: int, yard: bool) -> Vector2:
	var h := hash32(wx * 31 + soldier, wy, leg)
	if yard:
		return Vector2(YARD[0] + _unit(h) * (YARD[1] - YARD[0]), YARD[2] + _unit(h >> 7) * (YARD[3] - YARD[2]))
	var angle := _unit(h) * TAU
	var radius := PATROL_RADIUS * sqrt(0.25 + 0.75 * _unit(h >> 7))
	return Vector2(sin(angle) * radius, cos(angle) * radius)


## patrolPoseAt: [offset (x, z) from the tile centre, yaw, walking].
static func pose_at(wx: int, wy: int, soldier: int, now_ms: float, yard: bool) -> Array:
	var phase := hash32(wx, wy, soldier + 101) % PATROL_CYCLE_MS
	var shifted := now_ms + phase
	var leg := int(floor(shifted / PATROL_CYCLE_MS))
	var into := shifted - leg * PATROL_CYCLE_MS
	var from := _waypoint(wx, wy, soldier, leg, yard)
	var to := _waypoint(wx, wy, soldier, leg + 1, yard)
	var yaw := atan2(to.x - from.x, to.y - from.y)
	if into >= PATROL_WALK_MS:
		return [to, yaw, false]
	var t := -(cos(PI * into / PATROL_WALK_MS) - 1.0) / 2.0
	return [from.lerp(to, t), yaw, true]


func _process(delta: float) -> void:
	if _scene == null or game.session == null or game.world == null:
		return
	_scan += delta
	if _scan >= 1.0:
		_scan = 0.0
		_rescan()
	var now := Time.get_unix_time_from_system() * 1000.0
	var width := game.world.width
	for slot: Dictionary in _slots:
		var index: int = slot["index"]
		var wx := index % width
		var wy := index / width
		for i in slot["soldiers"].size():
			var soldier: Dictionary = slot["soldiers"][i]
			var root: Node3D = soldier["root"]
			var pose := pose_at(wx, wy, i, now, slot["yard"])
			var at: Vector2 = pose[0]
			var x := wx + 0.5 + at.x
			var z := wy + 0.5 + at.y
			root.position = Vector3(x, maxf(game.world.height_at(x, z), 0.0), z)
			root.rotation.y = pose[1]
			if bool(pose[2]) != bool(soldier["walking"]):
				soldier["walking"] = pose[2]
				_play(soldier, pose[2])


func _play(soldier: Dictionary, walking: bool) -> void:
	var player: AnimationPlayer = soldier["player"]
	if player != null:
		var clip := "PistolWalk" if walking else "PistolIdle"
		if player.has_animation(clip):
			player.get_animation(clip).loop_mode = Animation.LOOP_LINEAR
		player.play("PistolWalk" if walking else "PistolIdle", 0.25)


## The camps (Insurgents' SETTLED tiles) nearest the camera, at most MAX_TILES.
func _rescan() -> void:
	var width := game.world.width
	var focus: Vector3 = game.host.rig.focus if game.host != null and game.host.rig != null else Vector3.ZERO
	var camps: Array = []
	for index: int in game.session.tiles:
		var tile: Dictionary = game.session.tiles[index]
		if String(tile.get("ownershipState", "")) == "SETTLED" and String(tile.get("ownerId", "")).begins_with("barbarian"):
			camps.append([Vector2(index % width + 0.5 - focus.x, index / width + 0.5 - focus.z).length_squared(), index])
	camps.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
	var wanted := {}
	for entry: Array in camps.slice(0, MAX_TILES):
		var tile: Dictionary = game.session.tiles[entry[1]]
		# planetaryDefenseCampKind: a town or dock camp is a banner (default disc), else an outpost (its yard).
		wanted[entry[1]] = not (tile.has("town") or tile.has("townType") or String(tile.get("dockId", "")) != "")
	var kept: Array = []
	for slot: Dictionary in _slots:
		if wanted.has(slot["index"]):
			slot["yard"] = wanted[slot["index"]]
			wanted.erase(slot["index"])
			kept.append(slot)
		else:
			for soldier: Dictionary in slot["soldiers"]:
				(soldier["root"] as Node).queue_free()
	_slots = kept
	for index: int in wanted:
		var soldiers: Array = []
		for i in SOLDIERS_PER_TILE:
			var root := _scene.instantiate() as Node3D
			root.scale = Vector3.ONE * MODEL_SCALE
			for mesh: Node in root.find_children("*", "MeshInstance3D", true, false):
				(mesh as MeshInstance3D).material_override = _armor
			add_child(root)
			var soldier := {"root": root, "player": root.find_child("AnimationPlayer", true, false) as AnimationPlayer, "walking": false}
			_play(soldier, false)
			soldiers.append(soldier)
		_slots.append({"index": index, "yard": wanted[index], "soldiers": soldiers})
