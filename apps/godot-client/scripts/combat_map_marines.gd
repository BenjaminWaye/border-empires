class_name CombatMapMarines
extends Node3D
## Pop-up marine squads (client-map-3d-capture-overlays.ts syncBattleOverlayFx,
## client-map-3d-popup-marine/, client-map-3d-capture-hold-garrison.ts,
## client-battle-overlay.ts registerActiveBattleFromTileDelta):
## - a resolved fight: every TILE_DELTA tile carrying `combatJson` starts a
##   battle on that tile, attacker's squad against the defender's, seven a
##   side, staged by CombatMapMarinePose from the server's outcome;
## - a fight still counting down (an attack on us, or our own attack in
##   flight, on defended ground): the squads line up and trade fire until it
##   resolves;
## - a captured tile in its capture hold: the capturing squad's survivors
##   stand on it, facing the way they came in.
## Soldiers are the web's marine models (titan = standard, heavy = titanium
## gear, Planetary Defense armour for Insurgents), tinted with the owner's
## colour, pooled per model; at most 16 fights and 16 garrisons, nearest the
## camera first. Still poses (no walk cycle) when motion is reduced.

const MAX_FIGHTS := 16
const MAX_GARRISONS := 16
const PD_ARMOR := Color("5c636b")
const NEIGHBOURS := [Vector2i(0, -1), Vector2i(1, 0), Vector2i(0, 1), Vector2i(-1, 0), Vector2i(1, 1), Vector2i(-1, 1), Vector2i(1, -1), Vector2i(-1, -1)]

var layer: CombatMapLayer
## target tile -> {seed, origin, attacker, defender, won, start, clash, end, gear: [a, d]}
var battles := {}
## target tile -> first seen (ticks ms)
var _skirmish_seen := {}
## owner id -> model key
var _gear := {}
## tile -> [hold until, facing]
var _facing := {}
var squads := CombatMapSquadPool.new()


func setup(owner_layer: CombatMapLayer) -> void:
	layer = owner_layer
	add_child(squads)
	layer.session.raw.connect(_on_raw)


static func model_for(gear: Variant, owner: String) -> String:
	return CombatMapSquadPool.model_for(gear, owner)


func _on_raw(type: String, body: Dictionary) -> void:
	if type != "TILE_DELTA" and type != "TILE_DELTA_BATCH":
		return
	var world := layer.world
	for entry: Variant in body.get("updates", body.get("tiles", [])):
		if not (entry is Dictionary) or not (entry.get("combatJson") is String) or String(entry["combatJson"]) == "":
			continue
		var combat: Variant = JSON.parse_string(entry["combatJson"])
		if not (combat is Dictionary) or not combat.has("originX") or not world.in_bounds(int(entry.get("x", -1)), int(entry.get("y", -1))):
			continue
		var x := int(entry["x"])
		var y := int(entry["y"])
		var target := world.index_of(x, y)
		var now := float(Time.get_ticks_msec())
		var attacker := String(combat.get("attackerOwnerId", ""))
		var defender := String(combat.get("defenderOwnerId", ""))
		var gears := [model_for(combat.get("attackerGear"), attacker), model_for(combat.get("defenderGear"), defender)]
		_gear[attacker] = gears[0]
		_gear[defender] = gears[1]
		battles[target] = {
			"seed": x * 92821 + y, "origin": posmod(int(combat["originY"]), world.height) * world.width + posmod(int(combat["originX"]), world.width),
			"attacker": attacker, "defender": defender, "won": bool(combat.get("attackerWon", false)),
			"start": now - CombatMapMarinePose.APPROACH_MS, "clash": now,
			"end": now + CombatMapMarinePose.CLASH_MS + CombatMapMarinePose.ROUT_MS, "gear": gears,
		}


func _process(_delta: float) -> void:
	var now := float(Time.get_ticks_msec())
	var epoch := layer.session.now_ms()
	for target: int in battles.keys():
		if now >= float(battles[target]["end"]):
			battles.erase(target)
	var fights := _fights(now, epoch)
	squads.still = not layer.animate()
	squads.begin()
	var focus := layer.focus()
	fights.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return _distance(a["target"], focus) < _distance(b["target"], focus))
	for fight: Dictionary in fights.slice(0, MAX_FIGHTS):
		_draw_fight(fight, now)
	var garrisons := _garrisons(epoch)
	garrisons.sort_custom(func(a: Array, b: Array) -> bool: return _distance(a[0], focus) < _distance(b[0], focus))
	for garrison: Array in garrisons.slice(0, MAX_GARRISONS):
		_draw_garrison(garrison, epoch)
	squads.end()


func _distance(index: int, focus: Vector3) -> float:
	var at := layer.ground(index)
	return Vector2(at.x - focus.x, at.z - focus.z).length_squared()


## Resolved battles, then fights still counting down on defended ground.
func _fights(now: float, epoch: float) -> Array:
	var out: Array = []
	for target: int in battles:
		var fight: Dictionary = battles[target].duplicate()
		fight["target"] = target
		if _skirmish_seen.has(target):
			fight["start"] = minf(float(fight["start"]), float(_skirmish_seen[target]))
		out.append(fight)
	var state := layer.orders.state
	var pending := {}
	for target: int in state.incoming:
		var from := int(state.incoming[target].get("from", -1))
		if from >= 0 and float(state.incoming[target]["resolvesAt"]) > epoch:
			pending[target] = [from, String(layer.session.tile(from).get("ownerId", "")), layer.session.self_id]
	for id: String in state.captures:
		var capture: Dictionary = state.captures[id]
		if String(capture.get("type", "")) == "ATTACK" and int(capture["origin"]) >= 0 and int(capture["target"]) >= 0:
			pending[int(capture["target"])] = [int(capture["origin"]), layer.session.self_id, String(layer.session.tile(int(capture["target"])).get("ownerId", ""))]
	for target: int in _skirmish_seen.keys():
		if not pending.has(target) and not battles.has(target):
			_skirmish_seen.erase(target)
	for target: int in pending:
		if battles.has(target) or not _defended(layer.session.tile(target), epoch):
			continue
		if not _skirmish_seen.has(target):
			_skirmish_seen[target] = now
		var side: Array = pending[target]
		out.append({
			"target": target, "seed": (target % layer.world.width) * 92821 + target / layer.world.width, "origin": side[0],
			"attacker": side[1], "defender": side[2], "start": float(_skirmish_seen[target]), "clash": INF,
			"gear": [_gear.get(side[1], model_for(null, side[1])), _gear.get(side[2], model_for(null, side[2]))],
		})
	return out


## frontierAttackIsUndefended: open frontier has no garrison to fight.
static func _defended(tile: Dictionary, epoch: float) -> bool:
	return String(tile.get("ownershipState", "")) == "SETTLED" or float(tile.get("captureHoldUntil", 0)) > epoch or tile.get("fort") is Dictionary


func _draw_fight(fight: Dictionary, now: float) -> void:
	var target: int = fight["target"]
	var origin: int = fight["origin"]
	var world := layer.world
	var u := WorldWrap.delta(Vector2(origin % world.width, origin / world.width), Vector2(target % world.width, target / world.width), Vector2(world.width, world.height))
	u = u.normalized() if u.length() > 0.0001 else Vector2(0, 1)
	var centre := layer.ground(target)
	for side in 2:
		var owner := String(fight["attacker" if side == 0 else "defender"])
		var model: String = fight["gear"][side]
		var color := PD_ARMOR if model == "planetaryDefense" else layer.color_of(owner)
		for i in CombatMapMarinePose.MARINES_PER_SIDE:
			_place(model, color, centre, CombatMapMarinePose.battle(fight, side, i, now, u))


## Held tiles: [tile, hold ends (epoch ms), owner, facing].
func _garrisons(epoch: float) -> Array:
	var out: Array = []
	for index: int in layer.scarred:
		var tile: Dictionary = layer.session.tiles.get(index, {})
		var owner := String(tile.get("ownerId", ""))
		var until := float(tile.get("captureHoldUntil", 0))
		if owner == "" or until <= epoch or String(tile.get("ownershipState", "")) != "FRONTIER" or battles.has(index) or bool(tile.get("fogged", false)):
			continue
		var cached: Array = _facing.get(index, [])
		if cached.is_empty() or float(cached[0]) != until:
			cached = [until, _pick_facing(index, owner)]
			_facing[index] = cached
		out.append([index, until, owner, cached[1]])
	for index: int in _facing.keys():
		if float(_facing[index][0]) <= epoch:
			_facing.erase(index)
	return out


## The way the capturing squad came in: from a neighbour its owner holds
## (cardinals first), else facing south.
func _pick_facing(index: int, owner: String) -> Vector2:
	var world := layer.world
	var x := index % world.width
	var y := index / world.width
	for step: Vector2i in NEIGHBOURS:
		var near := posmod(y + step.y, world.height) * world.width + posmod(x + step.x, world.width)
		if String(layer.session.tile(near).get("ownerId", "")) == owner:
			return -Vector2(step).normalized()
	return Vector2(0, 1)


func _draw_garrison(entry: Array, epoch: float) -> void:
	var index: int = entry[0]
	var owner: String = entry[2]
	var model: String = _gear.get(owner, model_for(null, owner))
	var color := PD_ARMOR if model == "planetaryDefense" else layer.color_of(owner)
	var seed := (index % layer.world.width) * 92821 + index / layer.world.width
	var centre := layer.ground(index)
	for i in CombatMapMarinePose.MARINES_PER_SIDE:
		_place(model, color, centre, CombatMapMarinePose.garrison(seed, i, epoch, float(entry[1]), entry[3]))


func _place(model: String, color: Color, centre: Vector3, pose: Dictionary) -> void:
	var at: Vector2 = pose["at"]
	var x := centre.x + at.x
	var z := centre.z + at.y
	squads.place(model, color, Vector3(x, maxf(layer.world.height_at(x, z), 0.0), z), float(pose["yaw"]), float(pose["scale"]), String(pose["stance"]), float(pose["fall"]), float(pose["flash"]))
