class_name TileBarRoles
extends RefCounted
## Which tile action is the gold main button, which sit beside it, and which
## drop to the small text row: client-hud-v2-action-bar.ts selectBarButtons,
## primaryAction, blockedPrimaryAction, barBuildings and moreActions, applied
## to TileActions rows. Every row gets a "role":
##   "primary"   the gold main button (group "act")
##   "secondary" a plain big button beside it (group "secondary"; the Flag
##               button and Stage Muster / Diplomacy)
##   "flag"      a row of the open Flag menu (its group is left alone)
##   "build" / "ability"  a row of the Build ▸ / Aether ▸ list
##   "minor"     the small text row (group "minor")
##   "option"    a checkbox under the bar
## and the rows come back in the bar's order.

## Our ids for the web's PRIMARY_ORDER, in order (march rows share one place).
const PRIMARY_ORDER := ["attack", "march_from:", "march_new:", "expand_here", "scout", "afc_scout_drone", "dock_cross_sea", "ship_salvage_to_court", "waystation"]
const SECONDARY_ORDER := ["muster_hold", "diplomacy", "city_overclock", "relay_beacon_toward"]
const MAX_SECONDARY := 2
const URGENT := ["attack", "march_from:", "march_new:"]
const FLAG_ROWS := ["muster_march", "muster_orders", "muster_expand_cap", "muster_cancel_queued_attack", "muster_clear", "reports", "flag_status"]


static func _is(row: Dictionary, id: String) -> bool:
	var own := String(row["id"])
	return own.begins_with(id) if id.ends_with(":") else own == id


static func _on(row: Dictionary) -> bool:
	return not bool(row.get("disabled", false))


static func is_garrison(row: Dictionary) -> bool:
	return String(row["id"]) == "settle"


## settle_land when it is Expand To, not Garrison.
static func is_expand(row: Dictionary) -> bool:
	return String(row["id"]) in ["expand", "expand_to"]


static func is_beacon(row: Dictionary) -> bool:
	return String(row["id"]) in ["beacon_frontier", "build:RELAY_BEACON"]


static func _find(rows: Array, test: Callable) -> Dictionary:
	for row: Dictionary in rows:
		if test.call(row):
			return row
	return {}


static func _primary(actions: Array, builds: Array) -> Dictionary:
	for id: String in PRIMARY_ORDER:
		var hit := _find(actions, func(r: Dictionary) -> bool: return _is(r, id) and _on(r) and not bool(r.get("breaks_truce", false)))
		if not hit.is_empty():
			return hit
	var both := actions + builds
	for test: Callable in [
		func(r: Dictionary) -> bool: return String(r["id"]) == "waypoint_approve",
		func(r: Dictionary) -> bool: return String(r["id"]) == "waypoint_cancel",
		func(r: Dictionary) -> bool: return is_garrison(r) and bool(r.get("recommended", false)) and _on(r),
		func(r: Dictionary) -> bool: return bool(r.get("resource_build", false)) and _on(r),
		func(r: Dictionary) -> bool: return is_beacon(r) and _on(r),
		func(r: Dictionary) -> bool: return is_expand(r) and _on(r),
	]:
		var hit := _find(both, test)
		if not hit.is_empty():
			return hit
	# blockedPrimaryAction: the tile's main action stays on the bar, greyed, with its reason.
	var en_route := _find(actions, func(r: Dictionary) -> bool: return bool(r.get("en_route", false)))
	if not en_route.is_empty():  # a greyed "Attack En Route" keeps Launch Attack's gold slot
		return en_route
	if not _find(actions, func(r: Dictionary) -> bool: return (is_garrison(r) or is_expand(r)) and _on(r)).is_empty():
		return {}
	for test: Callable in [
		func(r: Dictionary) -> bool: return is_garrison(r) and bool(r.get("recommended", false)),
		func(r: Dictionary) -> bool: return String(r["id"]) == "scout",
		func(r: Dictionary) -> bool: return is_expand(r),
	]:
		var hit := _find(actions, test)
		if not hit.is_empty():
			return hit
	return _find(both, func(r: Dictionary) -> bool: return String(r["id"]) == "beacon_frontier" or (String(r["id"]) == "build:RELAY_BEACON" and bool(r.get("frontier_chain", false))))


static func _tag(row: Dictionary, role: String, group := "") -> Dictionary:
	var out := row.duplicate()
	out["role"] = role
	if group != "":
		out["group"] = group
	return out


static func arrange(rows: Array) -> Array:
	var actions: Array = []
	var builds: Array = []
	var aether: Array = []
	var flag_rows: Array = []
	var options: Array = []
	var flag_menu: Dictionary = {}
	var has_flag := not _find(rows, func(r: Dictionary) -> bool: return String(r["id"]) == "flag_menu").is_empty()
	for row: Dictionary in rows:
		var id := String(row["id"])
		if row.has("checkbox"):
			options.append(row)
		elif id == "flag_menu":
			flag_menu = row
		elif has_flag and id in FLAG_ROWS:
			flag_rows.append(row)
		elif String(row.get("group", "")) == "build" or id == "build_afc":
			# build_afc ("Call down replacement AFC", "Build AFC") is a build_* row: the Build list's.
			builds.append(row)
		elif String(row.get("group", "")) == "ability":
			aether.append(row)
		else:
			actions.append(row)
	var candidate := _primary(actions, builds)
	var flag_leads := not flag_menu.is_empty() and (candidate.is_empty() or not URGENT.any(func(id: String) -> bool: return _is(candidate, id)))
	var displaced: Dictionary = candidate if flag_leads else {}
	var primary: Dictionary = {} if flag_leads else candidate
	var shown: Array = []
	var out: Array = []
	if not primary.is_empty():
		out.append(_tag(primary, "primary", "act"))
		shown.append(primary)
	if not flag_menu.is_empty():
		out.append(_tag(flag_menu, "primary" if flag_leads else "secondary", "act" if flag_leads else "secondary"))
		for row: Dictionary in flag_rows:
			out.append(_tag(row, "flag"))
	if not displaced.is_empty():
		var moved := _tag(displaced, "secondary", "secondary")
		moved["displaced"] = true
		out.append(moved)
		shown.append(displaced)
	var secondary := 1 if not displaced.is_empty() else 0
	var truce := _find(actions, func(r: Dictionary) -> bool: return bool(r.get("breaks_truce", false)) and _on(r) and r != primary)
	if not truce.is_empty():
		out.append(_tag(truce, "secondary", "secondary"))
		shown.append(truce)
		secondary += 1
	for id: String in SECONDARY_ORDER:
		if secondary >= MAX_SECONDARY:
			break
		var hit := _find(actions, func(r: Dictionary) -> bool: return String(r["id"]) == id and not shown.has(r))
		if hit.is_empty():
			continue
		out.append(_tag(hit, "secondary", "secondary"))
		shown.append(hit)
		secondary += 1
	# barBuildings: the main action leaves the Build list unless it is a resource improvement.
	var main: Dictionary = primary if not primary.is_empty() else displaced
	for row: Dictionary in builds:
		if main.is_empty() or not is_beacon(main) or not is_beacon(row) or bool(row.get("resource_build", false)):
			out.append(_tag(row, "build", "build"))
	for row: Dictionary in aether:
		out.append(_tag(row, "ability"))
	for row: Dictionary in actions:
		if not shown.has(row) and not bool(row.get("in_attack_sheet", false)):
			out.append(_tag(row, "minor", "minor"))
	for row: Dictionary in options:
		out.append(_tag(row, "option"))
	return out
