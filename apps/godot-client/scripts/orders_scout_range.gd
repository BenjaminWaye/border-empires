class_name OrdersScoutRange
extends RefCounted
## The per-leg range limit made visible while planning (client-scout-drone-range.ts):
## a leg is cast toward every tile round a square twice the range wide, and
## where a leg is cut at its 20 open tiles is a point on the edge. The map
## draws these tiles as a dotted ring. Cast again only when the plan's origins
## or the known map change.

const MAX_AFC_RINGS := 4

var plan: OrdersScoutPlan
var _key := ""
var _edge: Array[int] = []


func _init(owner_plan: OrdersScoutPlan) -> void:
	plan = owner_plan


## scoutRangeOrigins: the last stop as reached, else where the flying drone
## takes new stops on, else each active AFC; none when no stop can be added.
func origins(flight: Dictionary, now: float) -> Array[int]:
	var out: Array[int] = []
	if not plan.active or plan.stops.size() >= plan.capacity(flight, now):
		return out
	if not plan.stops.is_empty():
		var current := plan.preview(flight, now)
		if not current.is_empty() and not (current["route"]["stops"] as Array).is_empty():
			out.append(int(current["route"]["stops"][-1]))
			return out
	var afcs := plan.own_active_afcs()
	if afcs.is_empty():
		return out
	if not plan.flying(flight, now).is_empty():
		out.append(plan.plan_launch(afcs[0], flight, now))
		return out
	return afcs.slice(0, MAX_AFC_RINGS)


## scoutRangeEdge from `from`.
func cast(from: int) -> Array[int]:
	var radius := OrdersScoutPlan.MAX_LEG_TILES * 2
	var width := plan.world.width
	var fx := from % width
	var fy := from / width
	var edge := {}
	for d in range(-radius, radius):
		for offset: Vector2i in [Vector2i(d, -radius), Vector2i(radius, d), Vector2i(-d, radius), Vector2i(-radius, -d)]:
			var leg := plan.leg(from, plan.world.index_of(posmod(fx + offset.x, width), posmod(fy + offset.y, plan.world.height)))
			if bool(leg["clamped"]):
				edge[int(leg["end"])] = true
	var out: Array[int] = []
	out.assign(edge.keys())
	return out


## The ring's tiles for the plan open now.
func edge(flight: Dictionary, now: float) -> Array[int]:
	var from := origins(flight, now)
	if from.is_empty():
		return []
	var key := "%s|%d|%d" % [from, plan.session.tiles.size(), plan.session.reach.size()]
	if key != _key:
		_key = key
		_edge.clear()
		for origin in from:
			_edge.append_array(cast(origin))
	return _edge
