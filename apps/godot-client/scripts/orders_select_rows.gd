class_name OrdersSelectRows
extends RefCounted
## The tile rows OrdersSelect adds or takes over, and the shared rules they
## read: Garrison Many…, the auto-garrison checkbox
## (client-auto-settle-tile-option.ts), the AFC rows (client-afc-actions.ts,
## client-afc-call-down.ts, client-afc-tile-action.ts), "View relic
## installation", and the confirms in front of Abandon, Remove, Expand To
## and Ship salvage. Reach comes from the server's REACH_UPDATE.

const AUTO_CATEGORIES := ["towns", "FARM", "FISH", "TITANIUM", "UMBRITE", "GEMS", "LUXURY_BIOTA", "PRECURSOR_SALVAGE"]
const CATEGORY_LABELS := {"FARM": "Farm", "FISH": "Fish", "TITANIUM": "Titanium", "UMBRITE": "Umbrite", "GEMS": "Crystal", "LUXURY_BIOTA": "Sedative biota", "PRECURSOR_SALVAGE": "Precursor salvage"}
const AFC_REPLACEMENT_COST := 20
const AFC_MODULE_SLOTS := 8
const AFC_BUILD_MIN_MODULES := 6
const AFC_MODULE_CALL_DOWN_MS := 60000.0
## Orbital Drop Clearance (afc-dominion.ts): one free AFC to call down.
const CALL_DOWN_GRANTS := {"afc-dominion-3": 1}
const CALL_DOWN_PROBLEMS := {"unexplored": "Explore this land first", "not_land": "Needs open land", "rival_land": "Another House holds this land", "footprint": "Needs a clear 3×3 footprint"}
const EXPAND_COST := 10
const EXPAND_FREE_DISTANCE := 3
const EXPAND_PER_TILE := 5
const OBSTRUCTIONS := ["town", "townName", "dockId", "fort", "siegeBattery", "observatory", "economicStructure", "resource"]

var select: OrdersSelect
var session: LiveSession
var world: WorldData


func setup(hub: OrdersSelect) -> void:
	select = hub
	session = hub.session
	world = hub.world


func _row(id: String, label: String, detail := "", group := "act", reason := "") -> Dictionary:
	return {"id": id, "label": label, "detail": detail, "group": group, "disabled": reason != "", "reason": reason}


func in_reach(index: int) -> bool:
	return session.reach.has(select.key(index))


## settleIgnoresReach: towns, docks, AFCs and Relay Beacons garrison anywhere.
func ignores_reach(state: Dictionary) -> bool:
	var works: Variant = state.get("economicStructure")
	return state.has("town") or state.has("dockId") or state.has("afc") or (works is Dictionary and String(works.get("type", "")) == "RELAY_BEACON")


## EXPAND's price for claiming a tile (expand-manpower-cost.ts): the base
## price within 3 tiles of a home anchor, +5 a tile beyond.
func expand_cost(index: int) -> int:
	var anchors: Variant = session.player.get("expandPriceAnchors")
	if not (anchors is Array) or anchors.is_empty():
		return EXPAND_COST
	var x := index % world.width
	var y := index / world.width
	var best := 1 << 30
	for anchor: Variant in anchors:
		if anchor is Dictionary:
			var dx := absi(x - int(anchor.get("x", 0)))
			var dy := absi(y - int(anchor.get("y", 0)))
			best = mini(best, maxi(mini(dx, world.width - dx), mini(dy, world.height - dy)))
	if best <= EXPAND_FREE_DISTANCE:
		return EXPAND_COST
	var mult := clampf(float(session.player.get("expandDistanceCostMult", 1.0)), 0.0, 1.0)
	return EXPAND_COST + int(floor((best - EXPAND_FREE_DISTANCE) * EXPAND_PER_TILE * mult))


func owned_afcs() -> int:
	return session.own_afcs.size()


## Free AFCs left to call down (afcCallDownChargesForState).
func call_down_charges() -> int:
	var granted := 0
	for id: Variant in session.player.get("domainIds", session.init.get("domainIds", [])):
		granted += int(CALL_DOWN_GRANTS.get(String(id), 0))
	var campaign: Variant = session.player.get("afcCampaign")
	var used := int(campaign.get("callDownsUsed", 0)) if campaign is Dictionary else 0
	return maxi(0, granted - used)


## afcCallDownSiteProblem, from what this client has seen ("" when clear).
func call_down_problem(index: int) -> String:
	if not session.explored.has(index):
		return "unexplored"
	if world.terrain[index] != WorldData.TERRAIN_LAND:
		return "not_land"
	var owner := String(session.tile(index).get("ownerId", ""))
	if owner != "" and owner != session.self_id:
		return "rival_land"
	if not select.orders.game.actions._afc_site_clear(index):
		return "footprint"
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			var x := index % world.width + dx
			var y := index / world.width + dy
			if world.in_bounds(x, y):
				var near := String(session.tile(world.index_of(x, y)).get("ownerId", ""))
				if near != "" and near != session.self_id:
					return "rival_land"
	return ""


## isValidAfcLandingTile: empty land of ours with a clear 3 by 3; frontier
## counts only for a replacement.
func afc_site_valid(index: int, replacement: bool) -> bool:
	var state := session.tile(index)
	if world.terrain[index] != WorldData.TERRAIN_LAND or String(state.get("ownerId", "")) != session.self_id:
		return false
	var ownership := String(state.get("ownershipState", ""))
	if ownership != "SETTLED" and not (ownership == "FRONTIER" and replacement):
		return false
	for key: String in ["town", "dockId", "afc", "fort", "siegeBattery", "observatory", "economicStructure"]:
		if state.has(key):
			return false
	var recovery: Variant = session.player.get("afcRecovery")
	if recovery is Dictionary and recovery.get("pending") is Dictionary:
		return false
	return select.orders.game.actions._afc_site_clear(index)


## The tile's auto-garrison category, or "" when no checkbox applies.
func auto_category(state: Dictionary) -> String:
	if not (session.player.get("autoSettle") is Dictionary) or state.has("naturalWonder"):
		return ""
	if state.has("town") or state.has("dockId"):
		return "towns"
	var resource := String(state.get("resource", ""))
	return resource if CATEGORY_LABELS.has(resource) else "towns"


func auto_label(category: String) -> String:
	var what := "towns, docks and the tiles around them" if category == "towns" else "%s tiles" % String(CATEGORY_LABELS[category]).to_lower()
	return "Garrison %s automatically from now on (%d manpower each)" % [what, int(session.player.get("settleManpowerCost", 20))]


func amend(index: int, rows: Array) -> Array:
	var state := session.tile(index)
	var owner := String(state.get("ownerId", ""))
	var mine := owner == session.self_id
	var land := world.terrain[index] == WorldData.TERRAIN_LAND
	var out: Array = []
	for row: Dictionary in rows:
		if String(row["id"]) == "build_afc":
			continue
		out.append(row)
	if not land:
		return out
	if mine and String(state.get("ownershipState", "")) == "FRONTIER":
		var at := out.size()
		for i in out.size():
			if String(out[i]["id"]) in ["settle", "cancel_settle"]:
				at = i + 1
		out.insert(at, _row("settle_many", "Garrison Many…", "%d manpower per tile • choose on map" % int(session.player.get("settleManpowerCost", 20)), "minor"))
		var category := auto_category(state)
		if category != "":
			var checked := bool(session.player["autoSettle"].get(category, false))
			var option := _row("auto_settle:" + category, auto_label(category), "", "option")
			option["checkbox"] = true
			option["checked"] = checked
			# Off and never answered: the Yes/No question instead.
			option["ask"] = not checked and not OrdersSelectAuto.asked(category)
			out.insert(at + 1, option)
	if mine:
		out.append_array(_afc_rows(index, state))
	if owner == "" or mine:
		var left := call_down_charges()
		var blocked := state.has("afc")
		for key: String in OBSTRUCTIONS:
			blocked = blocked or state.has(key)
		var problem := call_down_problem(index)
		if left > 0 and not blocked and problem not in ["unexplored", "not_land"]:
			out.append(_row("call_down_afc", "Call down free AFC", "Free • lands at once • %d left" % left, "act", String(CALL_DOWN_PROBLEMS.get(problem, ""))))
	var wonder: Variant = state.get("naturalWonder")
	if wonder is Dictionary and int(wonder.get("relicVersion", 0)) == 1 and OrdersSalvage.RELICS.has(String(wonder.get("type", ""))):
		out.append(_row("view_relic", "View relic installation", "", "minor"))
	return out


## buildAfcActionForTile and afcModuleActionsForTile.
func _afc_rows(index: int, state: Dictionary) -> Array:
	var out: Array = []
	var gold := float(session.player.get("gold", 0))
	if owned_afcs() == 0:
		var recovery: Variant = session.player.get("afcRecovery")
		var pending: bool = recovery is Dictionary and recovery.get("pending") is Dictionary
		var reason := "AFC delivery in progress" if pending else ("Need %d coin" % AFC_REPLACEMENT_COST if gold < AFC_REPLACEMENT_COST else "")
		out.append(_row("build_afc", "AFC inbound" if pending else "Call down replacement AFC", "%d coin · 60-second landing" % AFC_REPLACEMENT_COST, "act", reason))
	elif not state.has("afc") and _afc_ready_to_expand() and afc_site_valid(index, false):
		# afcBuildCost: the ninth Manifest's price, doubling per AFC owned.
		var cost := int(HudScreenManifestData.gold_cost(8) * pow(2.0, maxi(0, owned_afcs() - 1)))
		out.append(_row("build_afc", "Build AFC", "%d Coin" % cost, "act", "" if gold >= cost else "Need %d coin" % cost))
	var afc: Variant = state.get("afc")
	if not (afc is Dictionary) or String(afc.get("ownerId", "")) != session.self_id or String(afc.get("status", "")) != "active":
		return out
	var docked: Array = afc.get("houseModules", []) if afc.get("houseModules") is Array else []
	var incoming: Array = afc.get("incomingModules", []) if afc.get("incomingModules") is Array else []
	var used := incoming.size() + ((afc["modules"] as Array).size() if afc.get("modules") is Array else 0)
	for tech: Variant in session.tech_catalog:
		if not (tech is Dictionary) or String(tech.get("manifestCategory", "")) != "AFC_MODULE":
			continue
		var tech_id := String(tech.get("id", ""))
		if not session.has_tech(tech_id) or tech_id in docked:
			continue
		var id := "redeploy_afc_module:" + tech_id
		var name := String(tech.get("name", tech_id))
		var landing: Variant = null
		for entry: Variant in incoming:
			if entry is Dictionary and String(entry.get("techId", "")) == tech_id:
				landing = entry
		if landing is Dictionary:
			out.append(_row(id, "%s incoming" % name, "", "ability", "Lands in %s" % OrdersSelectKit.short_span(float(landing.get("arrivesAt", 0)) - session.now_ms())))
		elif used >= AFC_MODULE_SLOTS:
			out.append(_row(id, "Call down %s" % name, "", "ability", "AFC full (%d/%d): build another AFC" % [AFC_MODULE_SLOTS, AFC_MODULE_SLOTS]))
		else:
			out.append(_row(id, "Call down %s" % name, "Lands here in %s • leaves its current AFC now" % OrdersSelectKit.short_span(AFC_MODULE_CALL_DOWN_MS), "ability"))
	return out


func _afc_ready_to_expand() -> bool:
	for index: int in session.own_afcs:
		var afc: Variant = session.tile(index).get("afc")
		if afc is Dictionary and String(afc.get("status", "")) == "active" and afc.get("modules") is Array and (afc["modules"] as Array).size() >= AFC_BUILD_MIN_MODULES:
			return true
	return false


func run(index: int, id: String) -> bool:
	if id.begins_with("auto_settle:"):
		return _set_auto(id.trim_prefix("auto_settle:"))
	if id.begins_with("redeploy_afc_module:"):
		session.tile_command("REDEPLOY_AFC_MODULE", index, {"techId": id.trim_prefix("redeploy_afc_module:")})
		return true
	match id:
		"settle_many":
			select.orders.targeting.clear()
			select.place.cancel()
			select.many.begin(index)
		"abandon":
			if not select.hud._tile.just_moved():
				select.confirm.abandon(index)
		"remove":
			return select.confirm.remove(index)
		"expand_to":
			select.confirm.expand_to(index, func(plan: Dictionary) -> void:
				session.send("WAYPOINT_ENQUEUE", select.orders.state.route.enqueue_fields(index, plan)))
		"build_afc":
			select.place.begin("AFC", index)
		"call_down_afc":
			select.place.begin("AFC_CALL_DOWN", index)
		"ship_salvage_to_court":
			return select.salvage.open(index)
		"view_relic":
			select.salvage.show_relic(index)
		_:
			return false
	return true


## SET_AUTO_SETTLE_PREFS carries every category, with only this one changed.
## The box flips when the server's PLAYER_UPDATE brings the new value.
func _set_auto(category: String) -> bool:
	var prefs: Variant = session.player.get("autoSettle")
	if not (prefs is Dictionary) or category not in AUTO_CATEGORIES:
		return true
	var fields := {}
	for each: String in AUTO_CATEGORIES:
		fields[each] = bool(prefs.get(each, false))
	fields[category] = not bool(prefs.get(category, false))
	session.send("SET_AUTO_SETTLE_PREFS", fields)
	return true
