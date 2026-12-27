class_name OrdersScoutState
extends RefCounted
## What the client knows of the player's scout drone (client-scout-drone-state.ts,
## client-scout-drone-finds.ts, client-scout-drone-refill-notice.ts): the
## flight in the air, the last landing report, what the drone spotted on the
## way (SCOUT_FINDS, popped over the map and stepped through by the report
## chips), and the charges towns gave back (SCOUT_CHARGE_GRANTED: the
## "+1 drone · Town found" notice, the pill's "+1" and the Town chip's
## "+1 charge"). Times are the session's server clock.

const POP_MS := 2_800.0
const NOTICE_MS := 4_000.0
const PULSE_MS := 1_400.0
const PAID_TTL_MS := 30 * 60_000.0
const PAID_MAX := 32
const PAID_SLACK_MS := 2_000.0
const FIND_KINDS := ["town", "dock", "waystation", "resource", "empire", "defense"]
const FIND_LABEL := {"explored": "Tiles", "coin": "Coin", "town": "Town", "dock": "Dock", "waystation": "Waystation", "resource": "Resources", "empire": "Empire", "defense": "Insurgents"}
const ALREADY_PLURAL := ["Insurgents", "Resources", "Tiles"]

var session: LiveSession
var world: WorldData
## The drone in the air (wire shape), or {}.
var flight := {}
## The last landing's report plus `at`, `viewed`, `explored`, `blockedBy`, `paidTowns`, or {}.
var report := {}
## This flight's finds: {launchedAt, all: [{kind, x, y, resource?}]}.
var finds := {}
## Pops on the map: [{x, y, text, at}].
var pops: Array = []
## The find a report chip last framed (tile index), or -1.
var focus := -1
## {count, at} while "+N drones · Town found" shows, else {}.
var notice := {}
var unacked := ""
var _shown_here: Array[String] = []
var _launched_at := -1.0
var _paid := {}


func _init(live: LiveSession, world_data: WorldData) -> void:
	session = live
	world = world_data


## Applies SCOUT_DRONE / SCOUT_FINDS / SCOUT_CHARGE_GRANTED; true when it was one.
func take(type: String, body: Dictionary) -> bool:
	match type:
		"SCOUT_FINDS":
			_take_finds(body)
		"SCOUT_CHARGE_GRANTED":
			_take_grant(body)
		"SCOUT_DRONE":
			_take_drone(body)
		_:
			return false
	return true


func _take_drone(body: Dictionary) -> void:
	var previous := flight
	var next: Variant = body.get("flight")
	flight = next if next is Dictionary and (next.get("steps", []) as Array).size() > 0 else {}
	if not flight.is_empty() and float(flight.get("launchedAt", -1)) != _launched_at:
		_launched_at = float(flight.get("launchedAt", -1))
		if float(finds.get("launchedAt", -2)) != _launched_at:
			finds = {}
		focus = -1
	var raw: Variant = body.get("report")
	var id := String(raw.get("id", "")) if raw is Dictionary else ""
	var shown_here := id != "" and (String(report.get("id", "")) == id or id in _shown_here)
	if shown_here and report.get("viewed", true) != false:
		unacked = id
	if not (raw is Dictionary) and report.get("viewed", true) == false and String(report.get("id", "")) != "":
		report = {}
	if not (raw is Dictionary) or shown_here:
		return
	var blocked := String(raw.get("blockedByPlayerId", previous.get("blockedByPlayerId", "")))
	report = (raw as Dictionary).duplicate()
	report["at"] = session.now_ms()
	report["viewed"] = false
	var explored: Variant = raw.get("tilesExplored", raw.get("tilesSeen"))
	if explored != null and int(explored) > 0:
		report["explored"] = int(explored)
	if blocked != "":
		report["blockedBy"] = blocked
	if not previous.is_empty():
		var towns: Array = (raw.get("sites", {}) as Dictionary).get("towns", []) if raw.get("sites") is Dictionary else []
		var paid := _paid_towns(towns + places_found("town", ""), float(previous.get("launchedAt", 0)))
		report["paidTowns"] = mini(paid, int(raw.get("towns", 0)))


func _take_finds(body: Dictionary) -> void:
	var launched: Variant = body.get("launchedAt")
	var list: Array = []
	for entry: Variant in body.get("finds", []):
		if entry is Dictionary and String(entry.get("kind", "")) in FIND_KINDS and entry.get("x") is float and entry.get("y") is float:
			list.append(entry)
	if not (launched is float) or list.is_empty():
		return
	if float(finds.get("launchedAt", -2)) != float(launched):
		finds = {"launchedAt": float(launched), "all": []}
	(finds["all"] as Array).append_array(list)
	var now := session.now_ms()
	var groups := {}
	var order: Array = []
	for find: Dictionary in list:
		var key := "%s:%s" % [find["kind"], find.get("resource", "")]
		if groups.has(key):
			groups[key]["count"] += 1
		else:
			groups[key] = {"first": find, "count": 1}
			order.append(key)
	pops = pops.filter(func(pop: Dictionary) -> bool: return now - float(pop["at"]) < POP_MS)
	for key: String in order:
		var group: Dictionary = groups[key]
		var first: Dictionary = group["first"]
		pops.append({"x": int(first["x"]), "y": int(first["y"]), "text": pop_text(String(first["kind"]), int(group["count"]), String(first.get("resource", ""))), "at": now})


## scoutFindPopText: "+1 Town", "+3 Fish".
static func pop_text(kind: String, count: int, resource: String) -> String:
	if kind == "resource" and resource != "":
		return "+%d %s" % [count, resource_label(resource)]
	return "+%d %s" % [count, plural(String(FIND_LABEL[kind]), count)]


static func plural(label: String, count: int) -> String:
	return label if count == 1 or label in ALREADY_PLURAL else label + "s"


func _take_grant(body: Dictionary) -> void:
	session.afc.take("SCOUT_CHARGE_GRANTED", body)
	var now := session.now_ms()
	var showing := not notice.is_empty() and now - float(notice["at"]) < NOTICE_MS
	notice = {"count": (int(notice["count"]) if showing else 0) + 1, "at": now}
	if body.get("x") is float and body.get("y") is float:
		for key: String in _paid.keys():
			if now - float(_paid[key]) >= PAID_TTL_MS:
				_paid.erase(key)
		_paid["%d,%d" % [int(body["x"]), int(body["y"])]] = now
		while _paid.size() > PAID_MAX:
			_paid.erase(_paid.keys()[0])


## scoutReportPaidTowns: the towns that gave back a charge since `since`.
func _paid_towns(towns: Array, since: float) -> int:
	var seen := {}
	var count := 0
	for town: Variant in towns:
		var key := "%d,%d" % [int(town["x"]), int(town["y"])] if town is Dictionary else "%d,%d" % [int(town) % world.width, int(town) / world.width]
		if seen.has(key):
			continue
		seen[key] = true
		if _paid.has(key) and float(_paid[key]) >= since - PAID_SLACK_MS:
			count += 1
	return count


## scoutRefillNoticeText while the notice is up, else "".
func notice_text(now: float) -> String:
	if notice.is_empty() or now - float(notice["at"]) >= NOTICE_MS:
		return ""
	var count := int(notice["count"])
	return "+1 drone · Town found" if count <= 1 else "+%d drones · %d Towns found" % [count, count]


## The pill's "+1": when the latest grant came, while its pulse runs; else -1.
func gain_at(now: float) -> float:
	return float(notice["at"]) if not notice.is_empty() and now - float(notice["at"]) < PULSE_MS else -1.0


## Marks the report seen here (first time on a visible map).
func mark_viewed(now: float) -> void:
	report["viewed"] = true
	report["at"] = now
	var id := String(report.get("id", ""))
	if id != "":
		_shown_here = _shown_here.filter(func(seen: String) -> bool: return seen != id)
		_shown_here.append(id)
		_shown_here = _shown_here.slice(-20)
		unacked = id


# ---- where a chip's finds are (client-scout-drone-find-places.ts) ---------

## scoutFindPlaces: the flight's finds of a kind as tile indices, in the order spotted.
func places_found(kind: String, resource: String) -> Array:
	var out: Array = []
	for find: Dictionary in finds.get("all", []):
		if String(find["kind"]) == kind and (resource == "" or String(find.get("resource", "")) == resource):
			out.append(world.index_of(int(find["x"]), int(find["y"])))
	return out


func _sites_for(kind: String, resource: String) -> Array:
	var sites: Variant = report.get("sites")
	if not (sites is Dictionary):
		return []
	var list: Variant = []
	match kind:
		"town": list = sites.get("towns", [])
		"dock": list = sites.get("docks", [])
		"waystation": list = sites.get("waystations", [])
		"defense": list = sites.get("planetaryDefense", [])
		"resource": list = (sites.get("resources", {}) as Dictionary).get(resource, [])
		"empire":
			list = []
			for tiles: Variant in (sites.get("empires", {}) as Dictionary).values():
				if tiles is Array and not tiles.is_empty():
					list.append(tiles[0])
	return (list as Array).map(func(p: Dictionary) -> int: return world.index_of(int(p["x"]), int(p["y"])))


## reportedPlaces: off the player's and allies' land, those touching it last.
func _reported(places: Array, home: Callable) -> Array:
	var scored: Array = []
	for i in places.size():
		var index: int = places[i]
		if home.call(index):
			continue
		var touching := 0
		for dy in [-1, 0, 1]:
			for dx in [-1, 0, 1]:
				if (dx != 0 or dy != 0) and home.call(world.index_of(posmod(index % world.width + dx, world.width), posmod(index / world.width + dy, world.height))):
					touching = 1
		scored.append([touching, i, index])
	scored.sort()
	return scored.map(func(entry: Array) -> int: return entry[2])


## scoutReportChipPlaces: empires from the sites first; then the spotted
## finds, the report's sites, else the report's main find.
func chip_places(kind: String, resource: String, main: Dictionary, home: Callable) -> Array:
	if kind == "empire":
		var empires: Array = []
		var sites: Variant = report.get("sites")
		if sites is Dictionary:
			for tiles: Variant in (sites.get("empires", {}) as Dictionary).values():
				var points: Array = (tiles as Array).map(func(p: Dictionary) -> int: return world.index_of(int(p["x"]), int(p["y"])))
				empires.append_array(_reported(points, home).slice(0, 1))
		if not empires.is_empty():
			return empires
	var spotted := _reported(places_found(kind, resource), home)
	if not spotted.is_empty():
		return spotted
	var sited := _reported(_sites_for(kind, resource), home)
	if not sited.is_empty():
		return sited
	if main.is_empty() or String(main["find"]) != kind or String(main.get("resource", "")) != resource:
		return []
	return _reported([world.index_of(int(report.get("focusX", report.get("targetX", 0))), int(report.get("focusY", report.get("targetY", 0))))], home)


## scoutResourceLabel: resourceLabel in title case ("FARM" -> "Grain").
static func resource_label(resource: String) -> String:
	var names := {"FARM": "GRAIN", "LUXURY_BIOTA": "Sedative biota", "PRECURSOR_SALVAGE": "Precursor salvage"}
	var words := String(names.get(resource, resource)).to_lower().split(" ")
	for i in words.size():
		words[i] = words[i].capitalize()
	return " ".join(words)


## scoutReportChips: one per find group, in the card's order.
func chips() -> Array:
	var out: Array = []
	if int(report.get("explored", 0)) > 0:
		out.append({"kind": "explored", "count": int(report["explored"]), "label": "Tiles"})
	var bounty: Variant = report.get("surveyBounty")
	if bounty is Dictionary and int(bounty.get("coin", 0)) > 0:
		out.append({"kind": "coin", "count": int(bounty["coin"]), "label": "Coin"})
	var towns := int(report.get("towns", 0))
	for item: Array in [["town", "towns"], ["dock", "docks"], ["waystation", "waystations"]]:
		var count := int(report.get(item[1], 0))
		if count > 0:
			var chip := {"kind": item[0], "count": count, "label": plural(String(FIND_LABEL[item[0]]), count), "find": item[0]}
			if item[0] == "town" and mini(int(report.get("paidTowns", 0)), towns) > 0:
				chip["paid"] = mini(int(report["paidTowns"]), towns)
			out.append(chip)
	var sighted: Array = report.get("resourcesSighted", [])
	for entry: Variant in sighted.slice(0, 4):
		var resource := String(entry.get("resource", ""))
		var kind := "resource-icon" if OrdersScoutIcons.DEPOSIT_ART.has(resource) else "resource"
		out.append({"kind": kind, "count": int(entry.get("count", 0)), "label": resource_label(resource), "find": "resource", "resource": resource})
	if sighted.is_empty() and int(report.get("resourceTiles", 0)) > 0:
		out.append({"kind": "resource", "count": int(report["resourceTiles"]), "label": "Resources"})
	var empires: Array = report.get("empiresSighted", [])
	if not empires.is_empty():
		out.append({"kind": "empire", "count": empires.size(), "label": plural("Empire", empires.size()), "tone": "warn", "find": "empire"})
	if int(report.get("planetaryDefenseTiles", 0)) > 0:
		out.append({"kind": "defense", "count": int(report["planetaryDefenseTiles"]), "label": "Insurgents", "tone": "warn", "find": "defense"})
	return out
