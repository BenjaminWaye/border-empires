class_name AmbientExpandCrew
extends Node3D
## M26 expand crew (client-map-3d-expand-crew/, paths from
## client-expand-crew.ts): your own EXPAND sends two soldiers. They walk in
## from the tile the claim comes from (at most 1.6 s, 30% of the claim),
## patrol the tile while its claim plate (orders_map.gd) fills, and kneel to
## plant the claim for its last 0.9 s (at most 15%). The same skinned marine
## as the battles, tinted in your colour; heavy armour once you hold a
## Titanium Weapons Factory. A pose is a pure function of (claim, clock), so
## pooled soldiers can change slots freely. With motion off (reduced motion
## or a slow device: ScoutMotionGate) they stand still where they would
## arrive, kneeling at the end. Attacks on undefended frontier are not
## crewed here: their marching company is (as in the web's 3D map).

const STANDARD := "res://models/popup-marine-titan-24bone.glb"
const HEAVY := "res://models/popup-marine-heavy-24bone.glb"
const CREW_SIZE := 2
const MAX_CLAIMS := 12  # FRONTIER_CLAIM_PLATE_CAP
const WALK_MS := 1600.0
const WALK_MAX_SHARE := 0.3
const WALK_STAGGER_MS := 220.0
const KNEEL_MS := 900.0
const KNEEL_MAX_SHARE := 0.15
const SPAWN_JITTER := 0.18
const CLIP_PHASE_SPAN_S := 10.0
const MODEL_SCALE := 3.5  # MARINE_MODEL_SCALE
const CLIPS := {"walk": "PistolWalk", "stand": "PistolIdle", "kneel": "PistolKneelingIdle"}
const NEIGHBOUR_STEPS := [Vector2i(0, -1), Vector2i(1, 0), Vector2i(0, 1), Vector2i(-1, 0), Vector2i(-1, -1), Vector2i(1, -1), Vector2i(1, 1), Vector2i(-1, 1)]
const M := 0xFFFFFFFF

var game: LiveGame
var session: LiveSession
var world: WorldData
var gate := ScoutMotionGate.new()
## model path -> [{root, player, stance}]
var _pools := {}
var _material := StandardMaterial3D.new()


func setup(live: LiveGame) -> void:
	game = live
	session = live.session
	world = live.world
	name = "AmbientExpandCrew"
	_material.vertex_color_use_as_albedo = true
	_material.roughness = 0.4
	_material.metallic = 0.4


## wanderHash01 (client-ancillary-wander.ts).
static func wander_hash01(wx: int, wy: int, i: int, salt: int) -> float:
	var h := InsurgentPatrols._imul(wx, 374761393)
	h = InsurgentPatrols._imul((h + ((wy ^ 0x5bd1e995) & M)) & M, -1640531535)
	h = InsurgentPatrols._imul((h + i) & M, -549389765)
	h = InsurgentPatrols._imul((h + salt) & M, 1597334677)
	h = InsurgentPatrols._imul(h ^ (h >> 16), -2048144789)
	h = InsurgentPatrols._imul(h ^ (h >> 13), -1028477387)
	h = (h ^ (h >> 16)) & M
	return float(h) / 4294967295.0


## Your claims with a crew: {target, start, resolves, from (Vector2i or null)}.
func claims(now: float) -> Array:
	var out: Array = []
	var me := session.self_id
	for id: String in game.orders.state.captures:
		var capture: Dictionary = game.orders.state.captures[id]
		var target := int(capture["target"])
		if String(capture["type"]) != "EXPAND" or target < 0 or float(capture["resolvesAt"]) <= now:
			continue
		var tx := target % world.width
		var ty := target / world.width
		var from: Variant = null
		var origin := int(capture.get("origin", -1))
		if origin >= 0:
			var d := WorldWrap.delta(Vector2(tx, ty), Vector2(origin % world.width, origin / world.width), Vector2(world.width, world.height))
			if absf(d.x) <= 1.0 and absf(d.y) <= 1.0 and d != Vector2.ZERO:
				from = Vector2i(d)
		else:
			for step: Vector2i in NEIGHBOUR_STEPS:
				if String(session.tile(AmbientKit.wrap_index(world, tx + step.x, ty + step.y)).get("ownerId", "")) == me:
					from = step
					break
		out.append({"x": tx, "y": ty, "start": float(capture["startAt"]), "resolves": float(capture["resolvesAt"]), "from": from})
		if out.size() >= MAX_CLAIMS:
			break
	return out


static func _timeline(claim: Dictionary) -> Vector2:
	var total := maxf(1.0, claim["resolves"] - claim["start"])
	var walk := minf(WALK_MS, total * WALK_MAX_SHARE) if claim["from"] != null else 0.0
	var kneel := maxf(1.0, minf(KNEEL_MS, total * KNEEL_MAX_SHARE))
	return Vector2(claim["start"] + walk, claim["resolves"] - kneel)


static func _patrol(claim: Dictionary, i: int, at_ms: float) -> Array:
	var pose := InsurgentPatrols.pose_at(claim["x"], claim["y"], i, at_ms, false)
	return [Vector2(0.5, 0.5) + pose[0], pose[1], pose[2]]


## expandCrewFigurePose: [offset from the tile's corner, yaw, stance] or [].
static func figure_pose(claim: Dictionary, i: int, now: float, animate: bool) -> Array:
	if i >= CREW_SIZE or now >= claim["resolves"]:
		return []
	var times := _timeline(claim)
	if not animate:
		var arrival := _patrol(claim, i, times.x)
		return [arrival[0], arrival[1], "kneel" if now >= times.y else "stand"]
	if now >= times.y:
		var planted := _patrol(claim, i, maxf(times.x, times.y))
		return [planted[0], planted[1], "kneel"]
	if claim["from"] != null and now < times.x:
		var walk_ms: float = times.x - claim["start"]
		var delay := minf(i * WALK_STAGGER_MS, walk_ms * 0.4)
		var arrival: Vector2 = _patrol(claim, i, times.x)[0]
		var step: Vector2i = claim["from"]
		var from := Vector2(0.5 + step.x + (wander_hash01(claim["x"], claim["y"], i, 173) - 0.5) * 2.0 * SPAWN_JITTER,
			0.5 + step.y + (wander_hash01(claim["x"], claim["y"], i, 211) - 0.5) * 2.0 * SPAWN_JITTER)
		var raw: float = (now - claim["start"] - delay) / maxf(1.0, walk_ms - delay)
		var u := clampf(raw, 0.0, 1.0)
		u = u * u * (3.0 - 2.0 * u)
		return [from.lerp(arrival, u), atan2(arrival.x - from.x, arrival.y - from.y), "walk" if raw > 0.0 else "stand"]
	var patrol := _patrol(claim, i, now)
	return [patrol[0], patrol[1], "walk" if patrol[2] else "stand"]


func _model() -> String:
	return HEAVY if session.own_works.values().has("TITANIUM_WEAPONS_FACTORY") and ResourceLoader.exists(HEAVY) else STANDARD


func _soldier(model: String, slot: int) -> Dictionary:
	if not _pools.has(model):
		_pools[model] = []
	var pool: Array = _pools[model]
	while pool.size() <= slot:
		var scene: PackedScene = load(model)
		var root := scene.instantiate() as Node3D
		root.scale = Vector3.ONE * MODEL_SCALE
		for mesh: Node in root.find_children("*", "MeshInstance3D", true, false):
			(mesh as MeshInstance3D).material_override = _material
		root.visible = false
		add_child(root)
		pool.append({"root": root, "player": root.find_child("AnimationPlayer", true, false), "stance": "", "still": false})
	return pool[slot]


func _process(_delta: float) -> void:
	var now := session.now_ms()
	gate.record_frame(Time.get_ticks_msec())
	var found := claims(now) if not game.orders.state.captures.is_empty() else []
	if found.is_empty() and _pools.is_empty():
		return
	var animate := gate.should_animate()
	var model := _model() if not found.is_empty() else STANDARD
	if not ResourceLoader.exists(model):
		return
	_material.albedo_color = AmbientKit.owner_color(session, session.self_id)
	var used := 0
	for claim: Dictionary in found:
		for i in CREW_SIZE:
			var pose := figure_pose(claim, i, now, animate)
			if pose.is_empty():
				continue
			var soldier := _soldier(model, used)
			used += 1
			var root: Node3D = soldier["root"]
			var offset: Vector2 = pose[0]
			var x: float = claim["x"] + offset.x
			var z: float = claim["y"] + offset.y
			root.position = Vector3(x, AmbientKit.ground(world, x, z), z)
			root.rotation.y = pose[1]
			root.visible = true
			_pose(soldier, String(pose[2]), (now * 0.001 + wander_hash01(claim["x"], claim["y"], i, 307) * CLIP_PHASE_SPAN_S) if animate else 0.0, animate)
	for key: String in _pools:
		var pool: Array = _pools[key]
		for k in range(used if key == model else 0, pool.size()):
			(pool[k]["root"] as Node3D).visible = false
			pool[k]["stance"] = ""


## Starts a stance's clip at its clock-derived time (held on its first frame
## with motion off); an unchanged stance keeps playing.
func _pose(soldier: Dictionary, stance: String, clip_s: float, animate: bool) -> void:
	var player: AnimationPlayer = soldier["player"]
	if player == null or (soldier["stance"] == stance and soldier["still"] == not animate):
		return
	var clip: String = CLIPS[stance] if player.has_animation(CLIPS[stance]) else CLIPS["stand"]
	if not player.has_animation(clip):
		return
	var animation := player.get_animation(clip)
	animation.loop_mode = Animation.LOOP_LINEAR
	soldier["stance"] = stance
	soldier["still"] = not animate
	player.play(clip, 0.2)
	player.seek(fmod(clip_s, maxf(animation.length, 0.001)), true)
	if not animate:
		player.pause()
