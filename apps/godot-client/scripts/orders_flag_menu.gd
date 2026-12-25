class_name OrdersFlagMenu
extends RefCounted
## Your own flag's controls behind one "Flag" button, as HUD v2's tile bar
## (client-hud-v2-action-bar.ts selectBarButtons / flagMenuHtml): the button
## carries the flag's order name, and when open shows what the flag is doing,
## then its rows (Attack… / Change Target…, Orders, Grow Flag, Disband Flag)
## and Combat reports ▸. Also the Orders panel's preview line
## (client-muster-order-preview.ts orderPreview), as text.

## Row ids the web marks flagMenu (client-muster-tile-actions.ts), plus the
## reports link flagMenuHtml adds.
const FLAG_ROWS := ["muster_march", "muster_orders", "muster_expand_cap", "muster_cancel_queued_attack", "muster_clear", "reports"]
const HOLD_BORDER_RANGE_STEPS := 3
const MUSTER_ADVANCE_RANGE_STEPS := 10
const ORDER_PREVIEW_MAX_TILES := 12

var orders: Orders
var session: LiveSession
var _open_at := -1
## The tile the panel last showed; -1 after a tap, so the next look is a new selection.
var _shown := -1


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session


## A tap on the map: selecting a tile again, even the same one, starts afresh.
func tapped() -> void:
	_shown = -1


## The panel is about to show `index` (`visible`: it is already up). Selecting
## your own flag opens its menu when Flag is the gold button; a repaint never
## reopens it once closed (client-hud-v2-tile-dock.ts).
func showing(index: int, visible: bool) -> void:
	if visible and index == _shown:
		return
	_shown = index
	_open_at = -1
	if _own_flag(index) and orders.game.actions.list(index).any(func(row: Dictionary) -> bool: return String(row["id"]) == "flag_menu" and String(row.get("role", "")) == "primary"):
		_open_at = index


func _own_flag(index: int) -> bool:
	var muster: Variant = orders.state.flags.get(index)
	return muster is Dictionary and String(muster.get("ownerId", "")) == session.self_id


## Gathers the flag rows behind the Flag button (first on the bar, as the
## flag leads unless an attack does), unfolded while the menu is open. Other
## tiles are listed too (town plates, the tracker), so that never closes it.
func fold(index: int, rows: Array) -> Array:
	if not _own_flag(index):
		if index == _open_at:
			_open_at = -1
		return rows
	var muster: Dictionary = orders.state.flags[index]
	var flag_rows: Array = []
	var rest: Array = []
	for row: Dictionary in rows:
		(flag_rows if String(row["id"]) in FLAG_ROWS else rest).append(row)
	if flag_rows.is_empty():
		return rows
	var open := _open_at == index
	var order := OrdersState.order_name(muster)
	var out: Array = [{"id": "flag_menu", "label": "Flag " + ("▾" if open else "▸"), "detail": order, "group": "act", "disabled": false, "reason": ""}]
	if open:
		# .hud-v2-flag-status: what the flag is doing, above its rows.
		out.append({"id": "flag_status", "label": "%s (%s)" % [orders.state.flag_status(index), _staged(index, muster)], "detail": "", "group": "muster", "disabled": true, "reason": ""})
		for row: Dictionary in flag_rows:
			if String(row["id"]) == "reports":
				row["label"] = "Combat reports"
				row["detail"] = "▸"
			out.append(row)
	out.append_array(rest)
	return out


func _staged(index: int, muster: Dictionary) -> String:
	return "%d/%d staged" % [int(floor(float(muster.get("amount", 0)))), orders.state.flag_cap(int(muster.get("capLevel", 0)))]


func run(index: int, id: String) -> bool:
	if id == "flag_status":
		return true
	if id != "flag_menu":
		_open_at = -1
		return false
	_open_at = -1 if _open_at == index else index
	orders.game.select(index)
	return true


## orderPreview's line for the Orders panel: what `order` from the flag goes
## after on the tiles we can see, or why nothing.
static func order_line(hub: Orders, flag: int, order: String, house: String) -> String:
	if order == "stay":
		return "The flag stays here, staged for your next attack. It attacks nothing on its own."
	var session := hub.session
	var world := hub.world
	var me := session.self_id
	var skip := {me: true}
	for ally: Variant in session.social.get("allies", []):
		skip[String(ally)] = true
	for truce: Variant in session.social.get("activeTruces", []):
		if truce is Dictionary and float(truce.get("endsAt", 0)) > session.now_ms():
			skip[String(truce.get("otherPlayerId", ""))] = true
	var reach := HOLD_BORDER_RANGE_STEPS if order == "hold" else MUSTER_ADVANCE_RANGE_STEPS
	var fx := flag % world.width
	var fy := flag / world.width
	var seen: Array = []
	for dy in range(-reach, reach + 1):
		for dx in range(-reach, reach + 1):
			var index := _wrap(world, fx + dx, fy + dy)
			var owner := String(session.tile(index).get("ownerId", ""))
			if world.terrain[index] == WorldData.TERRAIN_LAND and owner != "" and not skip.has(owner):
				seen.append(index)
	var border := seen.filter(func(index: int) -> bool: return _touches(hub, index, me))
	if order == "hold":
		var frontier := border.filter(func(index: int) -> bool: return String(session.tile(index).get("ownershipState", "")) in ["FRONTIER", "BARBARIAN"])
		return "Marked: %s it will retake. It never attacks settled land." % _plural(frontier.size(), "enemy frontier tile", "enemy frontier tiles") if not frontier.is_empty() else "No enemy frontier next to your land now. The flag retakes any that creeps within %d steps." % HOLD_BORDER_RANGE_STEPS
	if order == "advance":
		return "Marked: the nearest %s it attacks first." % _plural(mini(border.size(), ORDER_PREVIEW_MAX_TILES), "hostile tile", "hostile tiles") if not border.is_empty() else "Nothing hostile touches your land in reach now. The flag crosses open land toward the nearest hostile it can see."
	if order == "towns":
		var houses := seen.filter(func(index: int) -> bool: return not String(session.tile(index).get("ownerId", "")).begins_with("barbarian"))
		var front := {}
		for index: int in houses:
			if _touches(hub, index, me):
				front[String(session.tile(index).get("ownerId", ""))] = true
		var towns := seen.filter(func(index: int) -> bool:
			var state := session.tile(index)
			var owner := String(state.get("ownerId", ""))
			return (state.has("town") or state.has("townName")) and (owner.begins_with("barbarian") or front.has(owner)))
		if not towns.is_empty():
			return "Marked: %s in reach. It attacks only their Houses on the way." % _plural(towns.size(), "enemy town", "enemy towns")
		var pinned := house != "" and (front.has(house) or (front.is_empty() and houses.any(func(index: int) -> bool: return String(session.tile(index).get("ownerId", "")) == house)))
		var dig := house if pinned else _most(hub, houses.filter(func(index: int) -> bool: return _touches(hub, index, me)))
		if dig == "":
			dig = _most(hub, houses)
		if dig == "":
			var insurgents := border.filter(func(index: int) -> bool: return String(session.tile(index).get("ownerId", "")).begins_with("barbarian"))
			return "No enemy town or House land in sight. Marked: the Insurgent land it clears while it looks." if not insurgents.is_empty() else "No enemy town or House land in reach. The flag holds until some comes into sight."
		var digging := border.filter(func(index: int) -> bool:
			var owner := String(session.tile(index).get("ownerId", ""))
			return owner == dig or owner.begins_with("barbarian"))
		var name := session.name_of(dig)
		return "No town in sight. Marked: where it digs into %s's land to find one." % name if not digging.is_empty() else "No town in sight. The flag crosses open land toward %s's land, then digs in to find one." % name
	if house == "":
		return "Pick a House to inflict losses on."
	var house_name := session.name_of(house)
	var held := seen.filter(func(index: int) -> bool: return String(session.tile(index).get("ownerId", "")) == house)
	var keys := held.filter(func(index: int) -> bool:
		var muster: Variant = hub.state.flags.get(index)
		var built: Variant = session.tile(index).get("economicStructure")
		return (muster is Dictionary and String(muster.get("ownerId", "")) == house) or (built is Dictionary and String(built.get("type", "")) == "RELAY_BEACON" and String(built.get("status", "")) == "active"))
	if not keys.is_empty():
		return "Marked: %d of %s's flags and beacons in sight, hit first." % [keys.size(), house_name]
	if held.is_empty():
		return "%s has no land in sight in reach. The flag crosses open land toward it when it comes into sight." % house_name
	var edge := held.filter(func(index: int) -> bool: return _touches(hub, index, me))
	return "None of %s's flags or beacons in sight. Marked: where it digs into %s's land to find them." % [house_name, house_name] if not edge.is_empty() else "%s's land doesn't touch yours here. The flag crosses open land toward it, then digs in." % house_name


static func _wrap(world: WorldData, x: int, y: int) -> int:
	return world.index_of(posmod(x, world.width), posmod(y, world.height))


static func _touches(hub: Orders, index: int, me: String) -> bool:
	var x := index % hub.world.width
	var y := index / hub.world.width
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			if (dx != 0 or dy != 0) and String(hub.session.tile(_wrap(hub.world, x + dx, y + dy)).get("ownerId", "")) == me:
				return true
	return false


## The owner with the most of these tiles (ties: the lower id).
static func _most(hub: Orders, tiles: Array) -> String:
	var counts := {}
	for index: int in tiles:
		var owner := String(hub.session.tile(index).get("ownerId", ""))
		counts[owner] = int(counts.get(owner, 0)) + 1
	var best := ""
	for owner: String in counts:
		if best == "" or counts[owner] > counts[best] or (counts[owner] == counts[best] and owner < best):
			best = owner
	return best


static func _plural(n: int, one: String, many: String) -> String:
	return "%d %s" % [n, one if n == 1 else many]
