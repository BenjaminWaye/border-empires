class_name TileActionsMore
extends RefCounted
## The tile actions TileActions does not offer: muster flag orders, march
## attacks, the development and waypoint queues, Aether Wall, matter
## recasting, refinery fields, converters as the web words them, siphon
## cancel, and the two-step abilities armed from their source. Labels and
## conditions follow packages/client/src (client-muster-tile-actions.ts,
## client-march-attack-actions.ts, client-tile-menu-queue-progress.ts,
## client-tile-action-logic.ts, client-converter-menu.ts,
## client-refineries/refinery-tile-actions.ts).

const RECASTS := [["retort_recast_food", "Recast to Food", "FARM"], ["retort_recast_titanium", "Recast to Titanium", "TITANIUM"], ["retort_recast_crystal", "Recast to Crystal", "GEMS"], ["retort_recast_umbrite", "Recast to Umbrite", "UMBRITE"]]
## Fish counts as food for recasting (packages/shared/src/retort-recast.ts).
const RECAST_CLASS := {"FARM": "FARM", "FISH": "FARM", "TITANIUM": "TITANIUM", "GEMS": "GEMS", "UMBRITE": "UMBRITE"}
const TOWER_RANGE := 20
## Abilities armed from one of our Great Projects: id -> [structure, label].
const PROJECT_ARMS := {"sky_dock_bombard": ["SKY_DOCK", "Sky Dock Bombard"], "imperial_exchange_levy": ["IMPERIAL_EXCHANGE", "Exchange Levy"], "sovereign_siege_engine_strike": ["SOVEREIGN_SIEGE_ENGINE", "Worldbreaker Shot"]}
## Abilities armed from one of our Aether Towers: id -> [label, tech].
const TOWER_ARMS := {"siphon": ["Siphon", "logistics"], "aether_emp": ["Aether EMP", "cryptography"], "aether_bridge": ["Aether Bridge", "navigation"]}

var orders: Orders
var session: LiveSession
var world: WorldData
var base: TileActions
var flag_menu := OrdersFlagMenu.new()
var gate := OrdersMusterGate.new()
var refinery := OrdersRefinerySheet.new()
var reveal := OrdersRevealStats.new()


func setup(hub: Orders, actions: TileActions) -> void:
	orders = hub
	session = hub.session
	world = hub.world
	base = actions
	flag_menu.setup(hub)
	for part: Node in [gate, refinery, reveal]:
		hub.add_child(part)
		part.setup(hub)


func _row(id: String, label: String, detail := "", group := "act", reason := "") -> Dictionary:
	return {"id": id, "label": label, "detail": detail, "group": group, "disabled": reason != "", "reason": reason}


func _key(index: int) -> String:
	return "%d,%d" % [index % world.width, index / world.width]


## Position of a tile in the development queue, or -1.
func _queued(index: int) -> int:
	var queue := orders.state.dev_queue()
	for i in queue.size():
		if String(queue[i].get("tileKey", "")) == _key(index):
			return i
	return -1


func _waypoint(index: int) -> bool:
	for entry: Variant in orders.state.waypoints():
		if orders.state.index_of(entry) == index:
			return true
	return false


func _tower_in_range(index: int) -> bool:
	var ranges := AmbientRangeRings.cast_ranges(session, orders.state.towers)
	for tower: int in ranges:
		if orders.state.march_distance(tower, index) <= int(ranges[tower]):
			return true
	return false


## Rewrites the rows TileActions offered for a tile and adds this file's.
func amend(index: int, rows: Array) -> Array:
	var out: Array = []
	var state := session.tile(index)
	var mine := String(state.get("ownerId", "")) == session.self_id
	var standing := base.structure_on(state)
	for row: Dictionary in rows:
		var id := String(row["id"])
		if id.begins_with("muster_"):
			continue
		# A full set of slots queues the work instead of refusing it.
		if String(row.get("reason", "")).begins_with("All ") and id.begins_with("build:"):
			row["reason"] = ""
			row["disabled"] = false
		match id:
			"mode_exchange":
				row["label"] = "Switch to Sell Off mode"
			"mode_synthesize":
				row["label"] = "Switch to Refine mode"
			"converter_on":
				row["label"] = "Enable %s" % row["detail"]
				row["detail"] = ""
			"converter_off":
				row["label"] = "Disable %s" % row["detail"]
				row["detail"] = ""
		if id in ["mode_exchange", "mode_synthesize"] and not standing.is_empty():
			var locked := float(standing[2].get("modeLockedUntil", 0)) - session.now_ms()
			if locked > 0.0:
				row["disabled"] = true
				row["reason"] = "Mode locked for %s" % HudScreenBase.span(locked)
		if id == "reveal_empire":
			# client-tile-action-logic.ts: the toggle's label and line.
			var on: bool = String(state.get("ownerId", "")) in session.player.get("activeRevealTargets", [])
			row["label"] = "Cancel Reveal Empire" if on else "Reveal Empire"
			row["detail"] = "Cancel current reveal" if on else "Free • toggle, no cooldown"
		out.append(row)
	if world.terrain[index] != WorldData.TERRAIN_LAND:
		return out
	var place := _queued(index)
	if place >= 0:
		var entry: Dictionary = orders.state.dev_queue()[place]
		out.append(_row("queue_cancel", "Cancel queued garrison" if String(entry.get("kind", "")) == "SETTLE" else "Cancel queued build", "", "muster"))
		if place > 0:
			out.append(_row("queue_front", "Jump to front of queue", "", "muster"))
	if _waypoint(index):
		if orders.state.expansions.needs_route_approval(index):
			out.append(_row("waypoint_approve", "Approve new route · %s manpower" % HudFigures.grouped(orders.state.expansions.route_approval_price(index)), "", "muster"))
		elif orders.state.expansions.needs_approval(index):
			out.append(_row("waypoint_approve", "Approve attack", "", "attack"))
		out.append(_row("waypoint_cancel", "Cancel waypoint", "", "muster"))
	# The target of a march offers to call it off (appendMarchCancelAction).
	var marchers: Array = []
	for flag: int in orders.state.own_flags():
		var muster: Dictionary = orders.state.flags[flag]
		if String(muster.get("mode", "")) == "MARCH" and orders.state.index_of(muster, "targetX", "targetY") == index and flag != index:
			marchers.append(flag)
	for flag: int in marchers.slice(0, 3):
		out.append(_row("march_cancel:%d" % flag, "Cancel March from %s" % orders.state.at(flag) if marchers.size() > 1 else "Cancel March", "", "muster"))
	if mine:
		out.append_array(_muster_rows(index, state))
		out.append_array(_own_rows(index, state, standing))
	elif String(state.get("ownerId", "")) != "" and not String(state.get("ownerId", "")) in session.social.get("allies", []):
		# injectMarchAttackActions: march rows only on deep land (no bordering origin), in place of the disabled Launch Attack.
		if base._own_neighbor(index) < 0 and marchers.is_empty():
			out = _with_marches(index, state, out)
		if String(state.get("ownerId", "")) != "barbarian":
			out.append(reveal.row(index))
	if TileActionCosts.ability_tech(session, "harborcraft"):
		out.append(_row("aether_wall", "Aether Wall", "Free • 20m duration • up to 3 borders • 1 tower shot", "ability", "" if _tower_in_range(index) else "Need active Aether Tower in range"))
	out = orders.reports.amend(index, out)
	out = orders.launch.amend(index, out)
	out = orders.select.amend(index, out)
	out = flag_menu.fold(index, out)
	return out


## client-muster-tile-actions.ts buildMusterActions.
func _muster_rows(index: int, state: Dictionary) -> Array:
	var out: Array = []
	var muster: Variant = orders.state.flags.get(index)
	if muster is Dictionary and String(muster.get("ownerId", "")) != session.self_id:
		return [_row("muster_clear", "Send Flag Home", "", "muster")]
	if not (muster is Dictionary):
		# Hidden until this season's first enemy contact (client-muster-unlock/).
		if gate.unlocked():
			# Said here, not after the confirm card (client-muster-tile-actions.ts flagsFullReason).
			var used := orders.state.own_flags().size()
			var limit := orders.state.flag_limit()
			out.append(_row("muster_hold", "Stage Muster", "", "muster", "Muster flags full (%d/%d)" % [used, limit] if used >= limit else ""))
		return out
	var staged := int(floor(float(muster.get("amount", 0))))
	var cap := orders.state.flag_cap(int(muster.get("capLevel", 0)))
	var marching := String(muster.get("mode", "")) == "MARCH"
	out.append(_row("muster_march", "Change Target…" if marching else "Attack…", "", "muster"))
	out.append(_row("muster_orders", "Orders", OrdersState.order_name(muster), "muster"))
	var next_cap := orders.state.flag_cap(int(muster.get("capLevel", 0)) + 1)
	var skipped: Variant = muster.get("unfundableTarget")
	if not muster.has("focus") and not (not marching and float(muster.get("spendCap", 0)) > 0.0) and skipped is Dictionary and next_cap > cap and float(skipped.get("required", 0)) <= float(session.player.get("manpowerCap", 0)):
		out.append(_row("muster_expand_cap", "Grow Flag", "Holds %d MP" % next_cap, "muster"))
	# The server caps the refund at the pool's ceiling, so say what actually comes back.
	var refund := MusterFill.disband_refund(staged, float(session.player.get("manpower", 0)), float(session.player.get("manpowerCap", 0)))
	var disband := _row("muster_clear", "Disband Flag", MusterFill.disband_cost(staged, refund), "muster")
	disband["description"] = MusterFill.disband_detail(staged, refund)
	out.append(disband)
	return out


## Deep enemy land: march on it from up to three of our flags, or from a
## new flag on the tile with the shortest route (client-march-attack-actions.ts).
## On the bar the nearest is the gold "Attack" / "From flag (x, y)", the rest
## "Attack from …" (client-hud-v2-deep-attack.ts). With no way to march, the
## disabled Launch Attack says why.
func _with_marches(index: int, state: Dictionary, rows: Array) -> Array:
	var owner := String(state.get("ownerId", ""))
	for truce: Variant in session.social.get("activeTruces", []):
		if truce is Dictionary and String(truce.get("otherPlayerId", "")) == owner and float(truce.get("endsAt", 0)) > session.now_ms():
			return rows
	var found := OrdersMarchRoute.options(session, world, orders.state, index)
	var why := OrdersMarchRoute.unavailable(orders.state, found)
	if why != "":
		for row: Dictionary in rows:
			if row["id"] == "attack":
				row["disabled"] = true
				row["reason"] = why
		return rows
	var out: Array = []
	for origin: Dictionary in found["flags"]:
		var flag := int(origin["index"])
		var spot := "flag " + orders.state.at(flag)
		var row := _row("march_from:%d" % flag, "Attack" if out.is_empty() else "Attack from " + spot, "From " + spot if out.is_empty() else "", "muster")
		row["description"] = "%d-tile route · the flag %s and fights its way here." % [int(origin["distance"]), _flag_mode_text(orders.state.flags.get(flag, {}))]
		out.append(row)
	var fresh: Dictionary = found["new_flag"]
	if not fresh.is_empty():
		var row := _row("march_new:%d" % int(fresh["index"]), "Attack" if out.is_empty() else "Attack from a new flag", "From a new flag" if out.is_empty() else "", "muster")
		row["description"] = "Raises a muster flag at %s, a %d-tile route away, which musters troops then marches here." % [orders.state.at(int(fresh["index"])), int(fresh["distance"])]
		out.append(row)
	# The region row's "No bordering origin tile" would contradict the march beside it.
	return out + rows.filter(func(row: Dictionary) -> bool: return row["id"] != "attack" and not (row["id"] == "attack_connected_region" and bool(row["disabled"]) and String(row["reason"]) == TileActionAttack.NO_ORIGIN))


static func _flag_mode_text(muster: Dictionary) -> String:
	if String(muster.get("mode", "")) == "MARCH" and muster.has("targetX"):
		return "redirects its march on (%d, %d)" % [int(muster["targetX"]), int(muster.get("targetY", 0))]
	return "stops advancing" if String(muster.get("mode", "")) == "ADVANCE" else "leaves Hold"


func _own_rows(index: int, state: Dictionary, standing: Array) -> Array:
	var out: Array = []
	var resource := String(state.get("resource", ""))
	if session.has_tech("matterwright-retort") and RECAST_CLASS.has(resource):
		var reason := ""
		if not standing.is_empty() or state.has("town") or state.has("townName") or state.has("dockId"):
			reason = "Town, dock, or structure blocks recasting"
		elif not _tower_in_range(index):
			reason = "Must be within Aether Tower range"
		for recast: Array in RECASTS:
			if RECAST_CLASS[resource] != recast[2]:
				out.append(_row(recast[0], recast[1], "", "ability", reason))
	if standing.is_empty() or String(standing[2].get("status", "")) != "active":
		return out
	var type := String(standing[1])
	if OrdersTargeting.REFINERY_FIELDS.has(type):
		out.append(_row("refinery_field", "Change field" if standing[2].has("refineryField") else "Choose field", "", "muster"))
	for id: String in PROJECT_ARMS:
		if PROJECT_ARMS[id][0] == type:
			out.append(_row("arm:" + id, PROJECT_ARMS[id][1], "", "ability"))
	if standing[0] == "observatory":
		if standing[2].has("siphon"):
			out.append(_row("cancel_siphon", "Cancel siphon", "", "ability"))
		for id: String in TOWER_ARMS:
			if session.has_tech(TOWER_ARMS[id][1]):
				out.append(_row("arm:" + id, TOWER_ARMS[id][0], "", "ability"))
	if type == "ANCILLARY_FACTORY":
		out.append(_row("forced_ancillarification", "Forced Ancillarification", "", "ability"))
	if type == "RECLAMATION_WORKS":
		out.append(_row("ship_salvage_to_court", "Ship salvage to the Court", "", "ability"))
	return out


## Runs an action id of this file's, or one of TileActions' that the queues
## take over. Returns false to let TileActions run it.
func run(index: int, id: String) -> bool:
	if orders.select.run(index, id): return true
	if orders.reports.run(index, id): return true
	if orders.launch.run(index, id): return true
	if flag_menu.run(index, id) or reveal.run(index, id): return true
	var x := index % world.width
	var y := index / world.width
	var slots_full := orders.state.slots_busy() >= orders.state.slots_limit() or not orders.state.dev_queue().is_empty()
	if id == "settle" and slots_full:
		session.send("DEV_QUEUE_ENQUEUE", {"x": x, "y": y, "tileKey": _key(index), "kind": "SETTLE"})
		return true
	if id.begins_with("build:") and slots_full:
		var type := id.trim_prefix("build:")
		var fields := {"x": x, "y": y, "tileKey": _key(index), "kind": "BUILD", "structureType": type}
		if type in OrdersState.FORT_TIERS or type in OrdersState.SIEGE_TIERS:
			fields["tier"] = type
		session.send("DEV_QUEUE_ENQUEUE", fields)
		return true
	if id.begins_with("build:") and String(session.tile(index).get("ownershipState", "")) == "FRONTIER":
		# Garrison, then build: the server finishes both (CLAIM_CONTINUATION_SET).
		session.send("CLAIM_CONTINUATION_SET", {"x": x, "y": y, "structureType": id.trim_prefix("build:")})
		return true
	if id.begins_with("arm:"):
		orders.targeting.arm(id.trim_prefix("arm:"), index)
		return true
	if id.begins_with("march_cancel:"):
		session.tile_command("SET_MUSTER", int(id.trim_prefix("march_cancel:")), {"mode": "HOLD"})
		return true
	if id.begins_with("march_from:") or id.begins_with("march_new:"):
		orders.open_march(int(id.get_slice(":", 1)), index)  # SET_MUSTER MARCH raises the flag when none is there
		return true
	for recast: Array in RECASTS:
		if recast[0] == id:
			session.tile_command("RETORT_RECAST", index, {"targetResource": recast[2]})
			return true
	match id:
		"queue_cancel":
			session.send("DEV_QUEUE_CANCEL", {"tileKey": _key(index)})
		"queue_front":
			session.send("DEV_QUEUE_MOVE_TO_FRONT", {"tileKey": _key(index)})
		"waypoint_approve":
			orders.select.confirm.expand_to(index, func(plan: Dictionary) -> void:
				var queued: Dictionary = orders.state.expansions.entry_on(index)
				if not queued.is_empty():  # cancelled or finished while the question was open
					session.send("WAYPOINT_ENQUEUE", orders.state.route.enqueue_fields(index, plan, queued)))
		"waypoint_cancel":
			session.send("WAYPOINT_CANCEL", {"x": x, "y": y})
		"muster_hold":
			gate.stage(index)
		"muster_march":
			orders.targeting.arm_march(index)
		"muster_orders":
			orders.open_orders(index)
		"muster_expand_cap":
			session.tile_command("UPGRADE_MUSTER_CAP", index)
		"muster_clear":
			session.tile_command("CLEAR_MUSTER", index)
			orders.region.stop_near_flag(index)
		"aether_wall":
			orders.targeting.arm_wall(index)
		"refinery_field":
			refinery.open(index)
		"cancel_siphon":
			session.tile_command("CANCEL_SIPHON", index)
		"forced_ancillarification":
			session.tile_command("FORCED_ANCILLARIFICATION", index)
		"ship_salvage_to_court":
			session.tile_command("SHIP_SALVAGE_TO_COURT", index)
		_:
			return false
	return true
