class_name OrdersMarchEta
extends RefCounted
## When a march already on its way lands its strike, for the flag's status
## line (client-march-eta.ts).

## The route search floods the map around the target.
const ROUTE_KEPT_MS := 5000.0

var _session: LiveSession
var _world: WorldData
## Flag tile -> [read at, target tile, route]; swept when it is read anew.
var _kept := {}


func _init(session: LiveSession, world: WorldData) -> void:
	_session = session
	_world = world


## " Strikes in ~3m.", or "" for no march, no way there, or a pool that can't
## fill the flag yet.
func note(index: int, muster: Dictionary, bridges: Array) -> String:
	if String(muster.get("mode", "")) != "MARCH" or not muster.has("targetX") or not muster.has("targetY") or muster.get("routeBlockedBy") is Dictionary:
		return ""
	var target := posmod(int(muster["targetY"]), _world.height) * _world.width + posmod(int(muster["targetX"]), _world.width)
	var short := 0.0
	if String(_session.tile(target).get("ownershipState", "")) == "SETTLED":
		short = float(muster.get("commitManpower", 0)) - float(muster.get("amount", 0))
	var fill := fill_minutes(short, float(muster.get("ratePerMin", 0)), float(_session.player.get("manpower", 0)))
	if fill < 0.0:
		return ""
	var route := _route(index, target, bridges)
	return "" if route.is_empty() else " Strikes in ~%s." % MarchNotes.duration_text(int(ceil(MarchNotes.strike_minutes(fill, route))))


## musterFillEtaMs, in minutes; -1 when the pool can't cover it or nothing flows.
static func fill_minutes(short: float, rate: float, pool: float) -> float:
	if short <= 0.0:
		return 0.0
	return -1.0 if rate <= 0.0 or pool < short else short / rate


func _route(index: int, target: int, bridges: Array) -> Array:
	var now := float(Time.get_ticks_msec())
	var known: Array = _kept.get(index, [])
	if not known.is_empty() and int(known[1]) == target and now - float(known[0]) <= ROUTE_KEPT_MS:
		return known[2]
	for other: int in _kept.keys():
		if now - float(_kept[other][0]) > ROUTE_KEPT_MS * 2.0:
			_kept.erase(other)
	var point := func(at: int) -> Vector2i: return Vector2i(at % _world.width, at / _world.width)
	var way := OrdersMarchRoute.path_to(_session, _world, bridges, index, target).map(point)
	var owner_at := func(x: int, y: int) -> String: return String(_session.tile(y * _world.width + x).get("ownerId", ""))
	var route := MarchNotes.travel(point.call(index), way, _session.self_id, owner_at, Vector2i(_world.width, _world.height))
	_kept[index] = [now, target, route]
	return route
