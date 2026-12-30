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
static func suggestions(session: LiveSession, rows: Array, needs: Array, incoming: Dictionary, fix: Dictionary, builds: bool, drones := 0) -> Array:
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
	var idle := int(player.get("activeDevelopmentProcessCount", 0)) < int(player.get("developmentProcessLimit", 3)) \
		and HudScreenBase.as_array(player.get("devQueue")).is_empty() and HudScreenBase.as_array(player.get("autoSettlementQueue")).is_empty()
	if builds and idle and manpower >= each:
		var target := BuildCatalogSlotTarget.find(session, rows)
		if target.get("kind", "") == "build":
			out.append({"kind": "build", "title": "Build at %s" % target["town"], "sub": "Open build plot", "focus": target["focus"]})
	if not garrison.is_empty():
		out.append(garrison)
	if drones > 0:
		out.append({"kind": "explore", "title": "%s ready" % _plural(drones, "drone"), "sub": "Explore the map"})
	return out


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
		"garrison": return {"icon": "garrison", "word": "Garrison", "sub": title.trim_prefix("Garrison ").replace("a plot by ", "by ").replace(" plots by ", " by ")}
		"explore": return {"icon": "explore", "word": "Explore", "sub": title.trim_suffix(" ready")}
		"manifest": return {"icon": "manifest", "word": "Manifest", "sub": String(row["sub"]).get_slice(" · ", 0)}
		"afc_upgrade": return {"icon": "afc", "word": "AFC", "sub": "Upgrade ready"}
		"waystation": return {"icon": "waystation", "word": "Activate", "sub": "Waystation"}
		"town_upgrade": return {"icon": "upgrade", "word": "Upgrade", "sub": subject}
	return {"icon": "garrison", "word": "Garrison", "sub": subject}


## doneKey. Drones go by how many are left, so a flight that leaves some, or one that came back, offers them again. A garrison goes by its place: its plot count follows the pool up and down.
static func key(row: Dictionary) -> String:
	return "%s|%s|%s" % [row["kind"], "" if row["kind"] == "garrison" else row["title"], row.get("focus", "")]


## stillSeen: one that went away is new when it returns; once something has `started` there may be more to build or
## garrison in the same place. Spending alone says nothing: flags draw on the pool too.
static func still_seen(seen: Dictionary, rows: Array, started: bool) -> Dictionary:
	var current := rows.map(key)
	var out := {}
	for one: String in seen:
		if one in current and not (started and (one.begins_with("build|") or one.begins_with("garrison|"))):
			out[one] = true
	return out


## Only the building comes from the last slow check: its other rows may be done by now.
static func with_build(rows: Array, slow: Array) -> Array:
	var is_last := func(row: Dictionary) -> bool: return row["kind"] in ["garrison", "explore"]
	var out := rows.filter(func(row: Dictionary) -> bool: return not is_last.call(row))
	out.append_array(slow.filter(func(row: Dictionary) -> bool: return row["kind"] == "build"))
	out.append_array(rows.filter(is_last))
	return out


## Whether to ask towns for a building now: once the player has been through everything else. One already found
## (`builds`) is offered ahead of a garrison, so it is checked again before that. Drones come after both.
static func build_check_due(rows: Array, builds: Array, seen: Dictionary) -> bool:
	var found := builds.any(func(row: Dictionary) -> bool: return row["kind"] == "build")
	return rows.all(func(row: Dictionary) -> bool: return row["kind"] == "explore" or seen.has(key(row)) or (found and row["kind"] == "garrison"))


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


## visitResults: "+12 tiles", "3 built" from the activity cards since the visit began.
static func results(cards: Array, since: float, me: String) -> Array:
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
	if tally.has("BUILDING_COMPLETED"):
		out.append("%s built" % HudScreenBase.num(tally["BUILDING_COMPLETED"]))
	if tally.has("WAYSTATION_ACTIVATED"):
		out.append(_plural(tally["WAYSTATION_ACTIVATED"], "waystation"))
	return out
