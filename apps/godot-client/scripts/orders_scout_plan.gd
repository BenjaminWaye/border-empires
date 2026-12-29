class_name OrdersScoutPlan
extends RefCounted
## Planning a scout drone flight (client-scout-drone-plan.ts on the shared
## scout-drone-route.ts / scout-drone.ts rules). Tapping fog starts a plan;
## each further tap adds a stop, a tap on a stop takes it and the ones after
## it off. A leg crosses at most 20 open tiles: a farther stop is pulled back.
## Go sends EXPLORE with the stops as the route reaches them. Times are the
## session's server clock.
##
## The client's map classes every tile HOME or OPEN (rival land is open ground
## since 2026-12-05), so no leg is ever blocked here and the way home is the
## straight line (scoutDroneHomePath's clear case).

const MAX_CHARGES := 8
const REFILL_MS := 4 * 60 * 60_000.0
const MAX_STOPS := 8
const MAX_ROUTE_STOPS := MAX_STOPS * 2
const MAX_LEG_TILES := 20
const STEP_MS := 3000.0
const HOME_STEP_MS := 1000.0
const LEAD_LEG_TILES := MAX_LEG_TILES - 2

var session: LiveSession
var world: WorldData
var active := false
## Stops as tapped, tile indices.
var stops: Array[int] = []
var shake_at := -1e12
var bump_at := -1e12
## `--orders-do` only: an AFC to plan from when the account has none.
var test_afc := -1


func _init(live: LiveSession, world_data: WorldData) -> void:
	session = live
	world = world_data


# ---- charges (scout-drone-charges.ts) --------------------------------------

func _live_spends(now: float) -> Array:
	var charges: Dictionary = session.afc.charges
	var refill := float(charges.get("refillMs", REFILL_MS))
	var live: Array = (charges.get("usedAt", []) as Array).filter(func(at: Variant) -> bool: return now - float(at) < refill)
	live.sort()
	return live


func charges_max() -> int:
	return int(session.afc.charges.get("max", MAX_CHARGES))


## Charges ready now; all of them before the server has said.
func charges_ready(now: float) -> int:
	if session.afc.charges.is_empty():
		return MAX_CHARGES
	return maxi(0, charges_max() - _live_spends(now).size())


## When the next spent charge comes back, or -1 when all are ready.
func next_charge_at(now: float) -> float:
	var live := _live_spends(now)
	return -1.0 if live.is_empty() else float(live[0]) + float(session.afc.charges.get("refillMs", REFILL_MS))


## "ready/max" (scoutChargeCount).
func charge_count(now: float) -> String:
	return "%d/%d" % [charges_ready(now), charges_max()]


## With no charge ready, the wait for the next ("3h 58m"); "" while any is ready.
func refill_in(now: float) -> String:
	if charges_ready(now) > 0 or session.afc.charges.is_empty():
		return ""
	var next := next_charge_at(now)
	return "" if next < 0.0 else clock(next - now)


## scoutClock: "48s", "3m 27s", "12m", "1h 05m".
static func clock(ms: float) -> String:
	var total := maxi(1, int(ceil(ms / 1000.0)))
	if total < 60:
		return "%ds" % total
	var minutes := total / 60
	if minutes < 10:
		return "%dm %02ds" % [minutes, total % 60]
	var whole := int(ceil(total / 60.0))
	if whole < 60:
		return "%dm" % whole
	return "%dh %02dm" % [whole / 60, whole % 60]


# ---- the map as the drone sees it ------------------------------------------

func _wrap(v: int, size: int) -> int:
	return ((v % size) + size) % size


func _key(x: int, y: int) -> int:
	return _wrap(y, world.height) * world.width + _wrap(x, world.width)


func _allied(owner: String) -> bool:
	return owner == session.self_id or owner in session.social.get("allies", [])


## clientScoutWorld: own and allied land and our reach are HOME, the rest open.
func is_home_ground(index: int) -> bool:
	var owner := String(session.tile(index).get("ownerId", ""))
	if owner.begins_with("barbarian-"):
		return false
	if owner != "":
		return _allied(owner)
	return session.reach.has("%d,%d" % [index % world.width, index / world.width])


## Own or allied land only (isHome in the plan).
func is_home_land(index: int) -> bool:
	var owner := String(session.tile(index).get("ownerId", ""))
	return owner != "" and _allied(owner)


func distance(a: int, b: int) -> int:
	var dx := absi(_wrap(a % world.width - b % world.width + world.width / 2, world.width) - world.width / 2)
	var dy := absi(_wrap(a / world.width - b / world.width + world.height / 2, world.height) - world.height / 2)
	return maxi(dx, dy)


func _shortest(from: int, to: int, size: int) -> int:
	var raw := _wrap(to - from, size)
	return raw - size if raw > size / 2 else raw


## scoutDroneLine: tiles on the straight line, both ends included.
func line(from: int, to: int) -> Array[int]:
	var fx := from % world.width
	var fy := from / world.width
	var dx := _shortest(fx, to % world.width, world.width)
	var dy := _shortest(fy, to / world.width, world.height)
	var steps := maxi(absi(dx), absi(dy))
	var out: Array[int] = []
	for i in steps + 1:
		var t := 0.0 if steps == 0 else float(i) / steps
		out.append(_key(fx + int(round(dx * t)), fy + int(round(dy * t))))
	return out


# ---- AFCs and the route -----------------------------------------------------

func own_active_afcs() -> Array[int]:
	var out: Array[int] = []
	if test_afc >= 0:
		out.append(test_afc)
	for index: int in session.own_afcs:
		var afc: Variant = session.tile(index).get("afc")
		if afc is Dictionary and String(afc.get("status", "active")) == "active":
			out.append(index)
	return out


## The AFC the server launches from: the active one nearest the first stop.
func launch_afc(first: int) -> int:
	var best := -1
	var best_d := 1 << 30
	for index in own_active_afcs():
		var d := distance(index, first)
		if d < best_d:
			best_d = d
			best = index
	return best


func can_plan() -> bool:
	return not own_active_afcs().is_empty()


## The drone in the air now, or {}.
func flying(flight: Dictionary, now: float) -> Dictionary:
	return flight if not flight.is_empty() and float(flight.get("landsAt", 0)) > now else {}


## scoutDroneLeg: {tiles: [[index, stepMs]], end, clamped}.
func leg(from: int, to: int) -> Dictionary:
	var tiles: Array = []
	var prev := from
	var open := 0
	for tile in line(from, to).slice(1):
		var home := is_home_ground(tile)
		if not home and open >= MAX_LEG_TILES:
			return {"tiles": tiles, "end": prev, "clamped": true}
		if not home:
			open += 1
		tiles.append([tile, HOME_STEP_MS if home else STEP_MS])
		prev = tile
	return {"tiles": tiles, "end": prev, "clamped": false}


## planScoutDroneRoute: the legs, and the stops as the drone reaches them.
func route(launch: int, wanted: Array) -> Dictionary:
	var legs: Array = []
	var at := launch
	for stop: int in wanted.slice(0, MAX_STOPS):
		var next := leg(at, stop)
		legs.append(next)
		at = int(next["end"])
	return {"legs": legs, "stops": legs.map(func(item: Dictionary) -> int: return int(item["end"]))}


## Home from `from`: the straight line, each leg paced by the tile flown out of.
func _home_ms(from: int, launch: int) -> float:
	var path := line(from, launch)
	var total := 0.0
	for i in range(1, path.size()):
		total += HOME_STEP_MS if is_home_ground(path[i - 1]) else STEP_MS
	return total


func step_index_at(flight: Dictionary, now: float) -> int:
	var index := -1
	var steps: Array = flight.get("steps", [])
	for i in steps.size():
		if float(steps[i]["at"]) > now:
			break
		index = i
	return index


## Where the planned legs start: the AFC, or where the flying drone takes them on.
func plan_launch(first: int, flight: Dictionary, now: float) -> int:
	var air := flying(flight, now)
	if air.is_empty():
		return launch_afc(first)
	var steps: Array = air["steps"]
	var index := maxi(0, step_index_at(air, now))
	var turn := int(air["turnIndex"])
	var anchor: Dictionary = steps[turn] if index + 1 <= turn else steps[mini(index + 1, steps.size() - 1)]
	return _key(int(anchor["x"]), int(anchor["y"]))


## scoutPlanPreview: {launch, route, lands_at}; {} with no stop or no AFC.
func preview(flight: Dictionary, now: float) -> Dictionary:
	if stops.is_empty():
		return {}
	var launch := plan_launch(stops[0], flight, now)
	if launch < 0:
		return {}
	var planned := route(launch, stops)
	var air := flying(flight, now)
	var lands_at := -1.0
	if air.is_empty():
		var out := 0.0
		for item: Dictionary in planned["legs"]:
			for tile: Array in item["tiles"]:
				out += float(tile[1])
		if out > 0.0:
			var turn: int = planned["stops"][-1]
			lands_at = now + out + _home_ms(turn, launch)
	else:
		lands_at = _extended_lands_at(air, now, planned)
	return {"launch": launch, "route": planned, "lands_at": lands_at}


## extendScoutDroneFlight's landing time: from the tile it flies toward,
## through the stops it has yet to reach and the new ones, then home.
func _extended_lands_at(air: Dictionary, now: float, planned: Dictionary) -> float:
	var steps: Array = air["steps"]
	var resume_index := mini(maxi(0, step_index_at(air, now)) + 1, steps.size() - 1)
	var at := float(steps[resume_index]["at"])
	var resume := _key(int(steps[resume_index]["x"]), int(steps[resume_index]["y"]))
	var remaining: Array = []
	if resume_index <= int(air["turnIndex"]):
		remaining = _stops_ahead(air, resume_index)
	var full := route(resume, remaining + stops)
	var tiles := 0
	for item: Dictionary in full["legs"]:
		for tile: Array in item["tiles"]:
			at += float(tile[1])
			tiles += 1
	if tiles == 0 or (full["legs"] as Array).size() <= remaining.size():
		return -1.0
	var launch := _key(int(steps[0]["x"]), int(steps[0]["y"]))
	return at + _home_ms(int(full["stops"][-1]), launch)


## The flight's stops beyond outbound step `from_index`, in order.
func _stops_ahead(air: Dictionary, from_index: int) -> Array:
	var steps: Array = air["steps"]
	var out: Array = []
	var cursor := 0
	var waypoints: Array = air.get("waypoints", [{"x": air.get("targetX", 0), "y": air.get("targetY", 0)}])
	for stop: Dictionary in waypoints:
		var at := cursor
		while at <= int(air["turnIndex"]) and (int(steps[at]["x"]) != int(stop["x"]) or int(steps[at]["y"]) != int(stop["y"])):
			at += 1
		if at > int(air["turnIndex"]):
			continue
		cursor = at + 1
		if at > from_index:
			out.append(_key(int(stop["x"]), int(stop["y"])))
	return out


## How many stops the plan can hold: charges left, and room on the flying drone's route.
func capacity(flight: Dictionary, now: float) -> int:
	var air := flying(flight, now)
	var room := MAX_ROUTE_STOPS - (air.get("waypoints", [0]) as Array).size() if not air.is_empty() else MAX_STOPS
	return maxi(0, mini(room, charges_ready(now)))


## Fog a plan could start on: never explored, no tile data, off home land, an AFC to launch from.
func is_plan_fog(index: int) -> bool:
	return not session.explored.has(index) and not session.tiles.has(index) and not is_home_land(index) and can_plan()


## scoutPlanTapStarts: fog, and no drone in the air.
func tap_starts(index: int, flight: Dictionary, now: float) -> bool:
	return is_plan_fog(index) and flying(flight, now).is_empty()


## handleScoutPlanTap: true when the tap was spent on the plan.
func tap(index: int, flight: Dictionary, now: float) -> bool:
	if not active:
		if not tap_starts(index, flight, now):
			return false
		active = true
		stops.clear()
	var current := preview(flight, now)
	if not current.is_empty():
		var reached: Array = current["route"]["stops"]
		var hit := reached.find(index)
		if hit >= 0:
			stops = stops.slice(0, hit)
			return true
	if is_home_land(index):
		return true
	# The guide's flight to its camp lead is free, so it is laid even with no charge left.
	var still := flying(flight, now).is_empty()
	var camp := guide_lead("guideCampLead")
	if stops.is_empty() and camp >= 0 and _beside(camp, index) and still and launch_afc(camp) >= 0:
		stops = lead_route(launch_afc(camp), camp, MAX_STOPS)
		bump_at = now
		return true
	if stops.size() >= capacity(flight, now):
		shake_at = now
		return true
	var town := guide_lead("guideTownLead")
	if stops.is_empty() and town == index and still and launch_afc(town) >= 0:
		stops = lead_route(launch_afc(town), town, capacity(flight, now))
	else:
		stops.append(index)
	bump_at = now
	return true


## A finger that lands on or right beside the guide's camp mark means the mark.
func _beside(a: int, b: int) -> bool:
	return absi(_shortest(a % world.width, b % world.width, world.width)) <= 1 and absi(_shortest(a / world.width, b / world.width, world.height)) <= 1


## The guide's lead from PLAYER_UPDATE (`guideTownLead` / `guideCampLead`) as a tile, or -1.
func guide_lead(key: String) -> int:
	var lead: Variant = session.player.get(key)
	if not (lead is Dictionary) or not (lead.get("x") is float) or not (lead.get("y") is float):
		return -1
	return _key(int(lead["x"]), int(lead["y"]))


## scoutLeadRouteStops: the straight route to `lead` in legs a little under
## the range, ending on the lead, at most `cap` of them.
func lead_route(launch: int, lead: int, cap: int) -> Array[int]:
	var out: Array[int] = []
	var dx := _shortest(launch % world.width, lead % world.width, world.width)
	var dy := _shortest(launch / world.width, lead / world.width, world.height)
	var legs := maxi(1, int(ceil(maxi(absi(dx), absi(dy)) / float(LEAD_LEG_TILES))))
	for i in range(1, legs + 1):
		out.append(_key(launch % world.width + int(round(dx * i / float(legs))), launch / world.width + int(round(dy * i / float(legs)))))
	return out.slice(0, maxi(0, cap))


## scoutPlanIsFreeCampFlight: the stops Go would send are exactly the
## guide's route to its camp lead from the AFC nearest it.
func is_free_camp_flight(flight: Dictionary, now: float) -> bool:
	var camp := guide_lead("guideCampLead")
	if camp < 0 or stops.is_empty() or not flying(flight, now).is_empty():
		return false
	var current := preview(flight, now)
	var launch := launch_afc(camp)
	if current.is_empty() or launch < 0:
		return false
	var sent: Array = current["route"]["stops"]
	var route := lead_route(launch, camp, 1 << 20)
	return sent.size() == route.size() and sent == Array(route)


func cancel() -> void:
	active = false
	stops.clear()


func undo() -> void:
	if not stops.is_empty():
		stops.pop_back()


## launchScoutPlan: sends EXPLORE with the stops as reached; true when sent.
func launch(flight: Dictionary, now: float) -> bool:
	var current := preview(flight, now)
	if current.is_empty() or (current["route"]["stops"] as Array).is_empty():
		return false
	var waypoints: Array = (current["route"]["stops"] as Array).map(func(index: int) -> Dictionary: return {"x": index % world.width, "y": index / world.width})
	session.send("EXPLORE", {"x": waypoints[0]["x"], "y": waypoints[0]["y"], "waypoints": waypoints})
	cancel()
	return true


## The dock's note: why the route is not what was tapped (scoutPlanNote).
func note(flight: Dictionary, now: float) -> String:
	var current := preview(flight, now)
	if current.is_empty():
		return ""
	var legs: Array = current["route"]["legs"]
	for i in range(legs.size() - 1, -1, -1):
		if i < stops.size() and int(legs[i]["end"]) != stops[i] and bool(legs[i]["clamped"]):
			# Any active AFC launches; only the first leg of a new flight starts at one.
			return "Stop moved · range limit from your nearest AFC" if i == 0 and flying(flight, now).is_empty() else "Stop moved · range limit"
	return ""
