class_name CombatMapTransit
extends Node3D
## Companies marching to the front (client-map-3d-muster-transit-overlay.ts,
## client-map-3d-muster-transit-sync.ts, client-map-3d-muster-boat-overlay.ts,
## client-insurgent-march.ts):
## - a muster flag's attack or claim fired with a travel delay (COMBAT_START /
##   ACTION_ACCEPTED carrying `transitEndsAt` and `musterOrigin`): seven
##   soldiers in column walk tile by tile (king moves) from the flag to the
##   launch tile, first seen -> transitEndsAt, every hop an equal share,
##   eased in and out; where the walk would cross water the company sails in
##   a troop boat instead;
## - an Insurgent march (INSURGENT_MARCH): the route the server timed and sent
##   (walk legs and a dock crossing), in Planetary Defense armour.
## Only the leg under way is drawn; the troops are aboard while the boat sails.

const FORMATION := [Vector2(0, 0), Vector2(-0.14, -0.09), Vector2(-0.14, 0.09), Vector2(-0.28, -0.16), Vector2(-0.28, 0), Vector2(-0.28, 0.16), Vector2(-0.42, 0)]
const PHASE_STEP := 0.31
const MAX_TRANSITS := 10
const MAX_WALK_STEPS := 32
const PD_ARMOR := Color("5c636b")

var layer: CombatMapLayer
var squads := CombatMapSquadPool.new()
var boats := CombatMapBoats.new()
## id -> {legs: [{kind, points: [Vector2i] | from/to}], leg_ms: [..], start, end, owner, model}
var marches := {}


func setup(owner_layer: CombatMapLayer) -> void:
	layer = owner_layer
	add_child(squads)
	add_child(boats)
	layer.session.raw.connect(_on_raw)


func _on_raw(type: String, body: Dictionary) -> void:
	var now := layer.session.now_ms()
	match type:
		"COMBAT_START", "ACTION_ACCEPTED":
			var muster: Variant = body.get("musterOrigin")
			var origin: Variant = body.get("origin")
			var ends := float(body.get("transitEndsAt", 0))
			if muster is Dictionary and origin is Dictionary and ends > now:
				var from := Vector2i(int(muster.get("x", 0)), int(muster.get("y", 0)))
				var to := Vector2i(int(origin.get("x", 0)), int(origin.get("y", 0)))
				if from != to:
					marches["m:" + String(body.get("commandId", str(to)))] = {"legs": _route(from, to), "start": now, "end": ends, "owner": layer.session.self_id, "model": ""}
		"INSURGENT_MARCH":
			var march := _insurgent(body, now)
			if not march.is_empty():
				marches["i:" + String(body.get("commandId", ""))] = march


## recordInsurgentMarch: the server's legs and their times; none when the
## company sets out from the camp tile itself.
func _insurgent(body: Dictionary, now: float) -> Dictionary:
	for key: String in ["campX", "campY", "fromX", "fromY", "transitEndsAt", "marchMs"]:
		if not (body.get(key) is float or body.get(key) is int):
			return {}
	var camp := Vector2i(int(body["campX"]), int(body["campY"]))
	var from := Vector2i(int(body["fromX"]), int(body["fromY"]))
	var ends := float(body["transitEndsAt"])
	if camp == from or ends <= now:
		return {}
	var legs: Array = []
	var raw_legs: Variant = body.get("legs")
	var raw_ms: Variant = body.get("legMs")
	if raw_legs is Array and raw_ms is Array and raw_legs.size() == raw_ms.size():
		for i in raw_legs.size():
			var leg: Variant = raw_legs[i]
			if leg is Dictionary and leg.get("kind") == "WALK" and leg.get("points") is Array:
				var points: Array[Vector2i] = []
				for p: Variant in leg["points"]:
					points.append(Vector2i(int(p[0]), int(p[1])))
				legs.append({"kind": "WALK", "points": points, "ms": float(raw_ms[i])})
			elif leg is Dictionary and leg.get("kind") == "SAIL":
				legs.append({"kind": "SAIL", "points": [Vector2i(int(leg["from"][0]), int(leg["from"][1])), Vector2i(int(leg["to"][0]), int(leg["to"][1]))], "ms": float(raw_ms[i])})
	if legs.is_empty():
		legs = _route(camp, from)
	var march_ms := float(body["marchMs"])
	return {"legs": legs, "start": ends - maxf(0.0, march_ms), "end": ends, "owner": "barbarian", "model": "planetaryDefense"}


## tileWalkPath, or one sail across when the walk would cross water.
func _route(from: Vector2i, to: Vector2i) -> Array:
	var size := Vector2i(layer.world.width, layer.world.height)
	var d := Vector2i(WorldWrap.delta(Vector2(from), Vector2(to), Vector2(size)))
	var points: Array[Vector2i] = [from]
	var at := from
	var wet := false
	for step in MAX_WALK_STEPS:
		if at == from + d:
			break
		at += Vector2i(signi(from.x + d.x - at.x), signi(from.y + d.y - at.y))
		points.append(at)
		var index := posmod(at.y, size.y) * size.x + posmod(at.x, size.x)
		var terrain := layer.world.terrain[index]
		wet = wet or terrain == WorldData.TERRAIN_SEA or terrain == WorldData.TERRAIN_COASTAL_SEA
	if at != from + d:
		points = [from, from + d]
	return [{"kind": "SAIL" if wet else "WALK", "points": points, "ms": 1.0}]


func _process(_delta: float) -> void:
	var now := layer.session.now_ms()
	squads.still = not layer.animate()
	squads.begin()
	boats.begin()
	var drawn := 0
	for id: String in marches.keys():
		var march: Dictionary = marches[id]
		if now >= float(march["end"]):
			marches.erase(id)
			continue
		if drawn >= MAX_TRANSITS or now < float(march["start"]):
			continue
		drawn += 1
		_draw(march, now)
	squads.end()
	boats.end()


## activeTransitLeg: the leg under way, its points and its share of the time.
func _draw(march: Dictionary, now: float) -> void:
	var legs: Array = march["legs"]
	var total_ms := 0.0
	for leg: Dictionary in legs:
		total_ms += float(leg["ms"])
	var span := float(march["end"]) - float(march["start"])
	var scale := span / maxf(total_ms, 1.0)
	var at := float(march["start"])
	for leg: Dictionary in legs:
		var leg_end := at + float(leg["ms"]) * scale
		if now < leg_end:
			var t := clampf((now - at) / maxf(leg_end - at, 1.0), 0.0, 1.0)
			var path := _scene_path(leg["points"])
			var owner: String = march["owner"]
			var color := PD_ARMOR if march["model"] == "planetaryDefense" else layer.color_of(owner)
			if leg["kind"] == "SAIL":
				boats.sail(path, t, color)
			else:
				_walk(path, t, color, march["model"] if march["model"] != "" else CombatMapSquadPool.model_for(null, owner))
			return
		at = leg_end


## Tile points to scene points near the camera, unwrapped hop by hop.
func _scene_path(points: Array) -> Array[Vector3]:
	var out: Array[Vector3] = []
	var size := Vector2(layer.world.width, layer.world.height)
	var first: Vector2i = points[0]
	var start := layer.ground(posmod(first.y, layer.world.height) * layer.world.width + posmod(first.x, layer.world.width))
	var flat := Vector2(start.x, start.z)
	var previous := Vector2(first)
	out.append(start)
	for i in range(1, points.size()):
		var point := Vector2(points[i] as Vector2i)
		flat += WorldWrap.delta(previous, point, size)
		previous = point
		out.append(Vector3(flat.x, maxf(layer.world.height_at(flat.x, flat.y), 0.0), flat.y))
	return out


## pointAtHop over an eased hop position; each member trails the lead along
## the current hop, offset across it.
func _walk(path: Array[Vector3], t: float, color: Color, model: String) -> void:
	var hops := path.size() - 1
	if hops < 1:
		return
	var eased := -(cos(PI * t) - 1.0) / 2.0
	var hop := eased * hops
	var seg := mini(int(floor(hop)), hops - 1)
	var dir := Vector2(path[seg + 1].x - path[seg].x, path[seg + 1].z - path[seg].z)
	var seg_len := maxf(dir.length(), 0.001)
	dir /= seg_len
	var perp := Vector2(-dir.y, dir.x)
	var yaw := atan2(dir.x, dir.y)
	var clock := Time.get_ticks_msec() / 1000.0
	for m in FORMATION.size():
		var member: Vector2 = FORMATION[m]
		var member_hop := clampf(maxf(float(seg), hop + member.x / seg_len), 0.0, float(hops))
		var s := mini(int(floor(member_hop)), hops - 1)
		var base := path[s].lerp(path[s + 1], member_hop - s)
		var x := base.x + perp.x * member.y
		var z := base.z + perp.y * member.y
		squads.place(model, color, Vector3(x, maxf(layer.world.height_at(x, z), 0.0), z), yaw, 1.0, "walk", 0.0, 0.0, clock + m * PHASE_STEP)
