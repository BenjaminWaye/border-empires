class_name HudDoneData
extends RefCounted
## What the manpower orb's action button offers (client-visit-done.ts,
## client-visit-done-state.ts): what the player can do right now on their own
## land, danger first, then drones left to send, and what came of this visit.

## Most rows the "I'm done" list shows. The button goes through every one.
const CAP := 3
## The agenda's rows that are an action now; the rest say "wait" or repeat the manpower figure.
const DOABLE := ["waystation", "town_ungarrisoned", "town_upgrade", "manifest", "afc_upgrade"]


## Rows {kind, title, sub, focus (tile index) | open (screen)}. `needs` are OrdersTracker.needs rows,
## `incoming` OrdersState.incoming, `fix` the tracker's FOOD fix: the button only goes there. `builds`: also ask towns for a building to start
## (slow: a town's whole build list). `drones`: how many a flight plan could send now; never where to.
## `beacon`: {index, manpower, owned} of a Relay Beacon that adds reach, or {}; offered with `builds` only.
static func suggestions(session: LiveSession, rows: Array, needs: Array, incoming: Dictionary, fix: Dictionary, builds: bool, drones := 0, beacon := {}) -> Array:
	var player := session.player
	var now := session.now_ms()
	var width := session.world.width
	var manpower := float(player.get("manpower", 0))
	var each := float(player.get("settleManpowerCost", 20))
	var out: Array = []
	var attacked: Array = incoming.keys().filter(func(index: int) -> bool:
		return float(incoming[index].get("resolvesAt", 0)) > now and String(session.tile(index).get("ownerId", "")) == session.self_id)
	attacked.sort_custom(func(a: int, b: int) -> bool: return float(incoming[a]["resolvesAt"]) < float(incoming[b]["resolvesAt"]))
	if not attacked.is_empty():
		var first: int = attacked[0]
		var who := String(incoming[first].get("attackerName", ""))
		out.append({"kind": "attack", "title": "You are under attack" if attacked.size() == 1 else "%d of your tiles are under attack" % attacked.size(),
			"sub": "%s at (%d, %d)" % [who if who != "" else "A rival", first % width, first / width], "focus": first})
	for need: Array in needs:
		if int(need[2]) >= 0:
			out.append({"kind": "flag", "title": need[0], "sub": need[1], "focus": int(need[2])})
	if not fix.is_empty():
		out.append({"kind": "food", "title": "Short of FOOD", "sub": String(fix["label"]), "focus": int(fix["index"])})
	for item: Dictionary in HudScreenChronicleAhead.agenda(session, rows, false):
		if item["kind"] in DOABLE and (item["kind"] != "town_ungarrisoned" or manpower >= each):
			out.append(item)
	var garrison := _garrison(session, rows, manpower, each)
	var idle := slot_open(player)
	if builds and idle and manpower >= each:
		var target := BuildCatalogSlotTarget.find(session, rows)
		if target.get("kind", "") == "build":
			out.append({"kind": "build", "title": "Build at %s" % target["town"], "sub": "Open build plot", "focus": target["focus"]})
	if builds and idle and not beacon.is_empty() and int(beacon["manpower"]) <= manpower:
		out.append({"kind": "beacon", "title": "Build a Relay Beacon", "sub": "%s manpower" % HudScreenBase.num(int(beacon["manpower"])), "at": int(beacon["index"]), "owned": int(beacon.get("owned", 0))})
	if not garrison.is_empty():
		out.append(garrison)
	var land := open_land(session, manpower, each)
	if land.has("site"):
		out.append({"kind": "garrison", "title": "Garrison your %s" % land["name"], "sub": "%s manpower" % HudScreenBase.num(each), "focus": int(land["site"])})
	if int(land["expand"]) > 0:
		out.append({"kind": "expand", "title": "%s in reach" % _plural(int(land["expand"]), "open tile"), "sub": "%s manpower to spend" % HudScreenBase.num(manpower)})
	if drones > 0:
		out.append({"kind": "explore", "title": "%s ready" % _plural(drones, "drone"), "sub": "Explore the map"})
	return out


## A development slot is free and nothing waits for it.
static func slot_open(player: Dictionary) -> bool:
	return int(player.get("activeDevelopmentProcessCount", 0)) < int(player.get("developmentProcessLimit", 3)) \
		and HudScreenBase.as_array(player.get("devQueue")).is_empty() and HudScreenBase.as_array(player.get("autoSettlementQueue")).is_empty()


## openLandForState (client-visit-done-spend.ts): {expand: unclaimed tiles in reach the pool can claim and garrison,
## site, name: a held deposit in reach, or a dock, relic or AFC anywhere, without a garrison}.
static func open_land(session: LiveSession, manpower: float, each: float) -> Dictionary:
	var out := {"expand": 0}
	if manpower < each:
		return out
	var world := session.world
	var planned := HudScreenTownsData.garrisoning(session.player)
	for spot: String in session.reach:
		var index := world.index_of(int(spot.get_slice(",", 0)), int(spot.get_slice(",", 1)))
		if not session.tiles.has(index) or world.terrain[index] != WorldData.TERRAIN_LAND:
			continue
		var state := session.tile(index)
		if bool(state.get("fogged", false)):
			continue
		var owner := String(state.get("ownerId", ""))
		if owner == "":
			if String(state.get("reachOwnerId", "")) in ["", session.self_id] and manpower >= TileActionCosts.expand_cost(session, world, index) + each:
				out["expand"] += 1
		else:
			_offer_site(session, out, index, planned)
	# These garrison outside reach too (settleIgnoresReach).
	for index: int in session.tiles:
		if out.has("site"):
			break
		var state: Dictionary = session.tiles[index]
		if state.has("dockId") or state.has("afc") or state.get("naturalWonder") is Dictionary:
			_offer_site(session, out, index, planned)
	return out


static func _offer_site(session: LiveSession, out: Dictionary, index: int, planned: Dictionary) -> void:
	var state := session.tile(index)
	var width := session.world.width
	if out.has("site") or String(state.get("ownerId", "")) != session.self_id or String(state.get("ownershipState", "")) != "FRONTIER" \
			or state.has("town") or state.has("townName") or planned.has("%d,%d" % [index % width, index / width]):
		return
	var name := _site_name(state)
	if name != "":
		out["site"] = index
		out["name"] = name


static func _site_name(state: Dictionary) -> String:
	if state.has("afc"):
		return "AFC"
	if state.has("dockId"):
		return "dock"
	if state.get("naturalWonder") is Dictionary:
		return "relic"
	var resource := String(state.get("resource", ""))
	return {"FARM": "grain", "GEMS": "crystal"}.get(resource, resource.to_lower().replace("_", " "))


## The town with most plots to garrison, and as many of them as the pool pays for.
static func _garrison(session: LiveSession, rows: Array, manpower: float, each: float) -> Dictionary:
	var state := BuildCatalogState.new(session)
	var planned := HudScreenTownsData.garrisoning(session.player)
	var best := {}
	var most := 0
	for row: Dictionary in rows:
		var count := BuildCatalogSlotTarget.garrisonable_plots(state, int(row["index"]), planned).size()
		if count > most:
			most = count
			best = row
	var plots := most if each <= 0.0 else mini(most, int(manpower / each))
	if plots < 1:
		return {}
	return {"kind": "garrison", "title": "Garrison a plot by %s" % best["name"] if plots == 1 else "Garrison %d plots by %s" % [plots, best["name"]],
		"sub": "%s manpower" % HudScreenBase.num(plots * each), "focus": int(best["index"])}


## doneFace: two or three words for the round button.
static func face(row: Dictionary, width: int) -> Dictionary:
	var title := String(row["title"])
	var place := "(%d, %d)" % [int(row["focus"]) % width, int(row["focus"]) / width] if row.has("focus") else ""
	var subject := title
	for joint: String in [" is ", " are ", " can "]:
		subject = subject.get_slice(joint, 0)
	match String(row["kind"]):
		"attack": return {"icon": "attack", "word": "Attacked", "sub": place}
		"flag": return {"icon": "flag", "word": "Flag", "sub": place}
		"food": return {"icon": "food", "word": "Food", "sub": row["sub"]}
		"build": return {"icon": "build", "word": "Build", "sub": title.trim_prefix("Build ")}
		"garrison": return {"icon": "garrison", "word": "Garrison", "sub": title.trim_prefix("Garrison ").trim_prefix("your ").replace("a plot by ", "by ").replace(" plots by ", " by ")}
		"beacon": return {"icon": "build", "word": "Build", "sub": "Relay Beacon"}
		"expand": return {"icon": "expand", "word": "Expand", "sub": title.trim_suffix(" in reach")}
		"explore": return {"icon": "explore", "word": "Explore", "sub": title.trim_suffix(" ready")}
		"manifest": return {"icon": "manifest", "word": "Manifest", "sub": String(row["sub"]).get_slice(" · ", 0)}
		"afc_upgrade": return {"icon": "afc", "word": "AFC", "sub": "Upgrade ready"}
		"waystation": return {"icon": "waystation", "word": "Activate", "sub": "Waystation"}
		"town_upgrade": return {"icon": "upgrade", "word": "Upgrade", "sub": subject}
	return {"icon": "garrison", "word": "Garrison", "sub": subject}


## doneKey. Drones go by how many are left, so a flight that leaves some, or one that came back, offers them again. A garrison goes by its place: its plot count follows the pool up and down, and so does the count of open land.
## A beacon goes by how many stand: the first ones are up at once, so nothing is ever seen to start.
static func key(row: Dictionary) -> String:
	var kind := String(row["kind"])
	return "%s|%s|%s" % [kind, "" if kind in ["garrison", "expand"] else str(row.get("owned", 0)) if kind == "beacon" else row["title"], row.get("focus", "")]


## stillSeen: one that went away is new when it returns; once something has `started` there may be more to build,
## garrison or claim. Spending alone says nothing: flags draw on the pool too.
static func still_seen(seen: Dictionary, rows: Array, started: bool) -> Dictionary:
	var current := rows.map(key)
	var out := {}
	for one: String in seen:
		if one in current and not (started and (one.begins_with("build|") or one.begins_with("expand|") or one.begins_with("garrison|"))):
			out[one] = true
	return out


## Only the building comes from the last slow check: its other rows may be done by now.
static func with_build(rows: Array, slow: Array) -> Array:
	var is_last := func(row: Dictionary) -> bool: return row["kind"] in ["garrison", "expand", "explore"]
	var out := rows.filter(func(row: Dictionary) -> bool: return not is_last.call(row))
	out.append_array(slow.filter(func(row: Dictionary) -> bool: return row["kind"] in ["build", "beacon"]))
	out.append_array(rows.filter(is_last))
	return out


## Whether to ask towns for a building now: once the player has been through everything else. One already found
## (`builds`) is offered ahead of a garrison, so it is checked again before that. Open land and drones come after both.
static func build_check_due(rows: Array, builds: Array, seen: Dictionary) -> bool:
	var found := builds.any(func(row: Dictionary) -> bool: return row["kind"] in ["build", "beacon"])
	return rows.all(func(row: Dictionary) -> bool: return row["kind"] in ["expand", "explore"] or seen.has(key(row)) or (found and row["kind"] == "garrison"))


## What the player's muster flags hold, and draw from the pool a minute (client-muster-drain.ts).
static func flag_totals(orders: OrdersState, manpower: float) -> Vector2:
	var staged := 0.0
	var drain := 0.0
	for index: int in orders.own_flags():
		var muster: Dictionary = orders.flags[index]
		var amount := float(muster.get("amount", 0))
		staged += maxf(0.0, amount)
		if manpower > 0.0 and amount < float(orders.flag_cap(int(muster.get("capLevel", 0)))) - 0.5:
			drain += maxf(0.0, float(muster.get("ratePerMin", 0)))
	return Vector2(staged, drain)


static func _plural(count: int, one: String) -> String:
	return "%s %s%s" % [HudScreenBase.num(count), one, "" if count == 1 else "s"]


## manifestCount: the Ambaric Transformer some Manifests bring along is no Manifest of its own.
static func manifest_count(tech_ids: Array) -> int:
	return tech_ids.size() - tech_ids.count("plastics")


static var _held_visit := -1.0
static var _held_count := 0


## manifestsThisVisit: Manifests gained since the visit that began at `visit`.
static func manifests_this_visit(visit: float, held: int) -> int:
	if visit != _held_visit or held < _held_count:
		_held_visit = visit
		_held_count = held
	return held - _held_count


## visitResults: "+12 tiles", "3 built" from the activity cards since the visit began.
static func results(cards: Array, since: float, me: String, manifests := 0) -> Array:
	var tally := {}
	var coin := 0.0
	for card: Variant in cards:
		if not (card is Dictionary) or float(card.get("occurredAt", 0)) < since:
			continue
		var kind := String(card.get("kind", ""))
		if kind == "TERRITORY_FLIP_GROUP":
			var way := String(card.get("direction", ""))
			tally[way] = int(tally.get(way, 0)) + int(card.get("tileCount", 0))
		elif kind == "COMBAT" or kind == "COMBAT_GROUP":
			var ours: bool = String(card.get("attackerId", "")) == me and bool(card.get("attackerWon", false)) if kind == "COMBAT" else String(card.get("role", "")) == "ATTACKER"
			if kind == "COMBAT_GROUP" and ours:
				tally["BEATEN"] = int(tally.get("BEATEN", 0)) + maxi(0, int(card.get("attempts", 0)) - int(card.get("captures", 0)))
			elif kind == "COMBAT" and not ours and String(card.get("attackerId", "")) == me:
				tally["BEATEN"] = int(tally.get("BEATEN", 0)) + 1
			if ours:
				tally["WON"] = int(tally.get("WON", 0)) + (1 if kind == "COMBAT" else int(card.get("captures", 0)))
				coin += float(card.get("pillagedGold", 0))
		else:
			tally[kind] = int(tally.get(kind, 0)) + 1
	var out: Array = []
	for entry: Array in [["GAINED", "+%s", "tile"], ["LOST", "−%s", "tile"], ["WON", "%s won", "attack"], ["BEATEN", "%s beaten back", "attack"], ["TOWN_CAPTURED", "%s taken", "town"], ["TOWN_LOST", "%s lost", "town"], ["TOWN_UPGRADED", "%s upgraded", "town"]]:
		if int(tally.get(entry[0], 0)) > 0:
			out.append(String(entry[1]) % _plural(tally[entry[0]], entry[2]))
	if roundi(coin) > 0:
		out.append("+%s coin plundered" % HudScreenBase.num(roundi(coin)))
	if manifests > 0:
		out.append(_plural(manifests, "Manifest"))
	if tally.has("BUILDING_COMPLETED"):
		out.append("%s built" % HudScreenBase.num(tally["BUILDING_COMPLETED"]))
	if tally.has("WAYSTATION_ACTIVATED"):
		out.append(_plural(tally["WAYSTATION_ACTIVATED"], "waystation"))
	return out
