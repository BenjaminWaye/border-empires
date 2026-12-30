class_name OrdersPlace
extends Node
## The AFC landing placement bar (T12, #placement-overlay): pick a tile on
## the map, then Confirm sends BUILD_AFC (a paid AFC or the replacement) or
## CALL_DOWN_AFC (Orbital Drop Clearance's free one)
## (client-building-placement.ts, client-afc-recovery.ts,
## client-placement-overlay-style.css, client-hud-v2-compact-overlays.css).

const K := preload("res://scripts/orders_select_kit.gd")
const VALID := Color("f5d742")
const BLOCKED := Color("dc5050")

var select: OrdersSelect
var session: LiveSession
var world: WorldData
var active := false
## "AFC", "AFC_CALL_DOWN" or "RELAY_BEACON" (BeaconPlace: reach preview + Confirm).
var structure := ""
var beacon: BeaconPlace
var tile := -1
var _replacement := false
## Opened from the recovery card: keeps its gold label while moving.
var _recovery := false
var _bar := PanelContainer.new()
var _box := BoxContainer.new()
var _buttons := HudKit.row(12)
var _label := HudKit.label("", HudKit.body_bold_font, 13, HudKit.TEXT)
var _cancel := HudKit.button("Cancel", false)
var _confirm := HudKit.button("Confirm", true)


func setup(hub: OrdersSelect) -> void:
	select = hub
	session = hub.session
	world = hub.world
	_bar.visible = false
	_bar.z_index = 51
	_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_label.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_box.add_child(_label)
	_cancel.pressed.connect(cancel)
	_buttons.add_child(_cancel)
	_confirm.pressed.connect(confirm)
	_buttons.add_child(_confirm)
	_box.add_child(_buttons)
	_bar.add_child(_box)
	hub.hud.add_child(_bar)
	hub.hud.blockers.append(_bar)
	_bar.get_viewport().size_changed.connect(_layout)


## Starts placement at a tile (the tile rows "Call down replacement AFC",
## "Build AFC" and "Call down free AFC").
func begin(kind: String, index: int) -> void:
	select.many.cancel()
	select.orders.targeting.clear()
	select.pill.hide()
	active = true
	structure = kind
	tile = index
	if kind == "RELAY_BEACON":
		beacon_rules()
	_replacement = select.rows.owned_afcs() == 0
	_recovery = false
	select.hud.hide_tile()
	_render()


func beacon_rules() -> BeaconPlace:
	if beacon == null:
		beacon = BeaconPlace.new()
		beacon.setup(select.orders.game.actions, select.orders.game.host)
	return beacon


## The AFC recovery card's "Choose landing site" (client-afc-recovery.ts):
## starts at the first clear site of ours. False when there is none; the
## card then says "No clear landing site is visible. Scout or clear owned
## land, or withdraw and redeploy."
func begin_recovery() -> bool:
	var site := recovery_site()
	if site < 0:
		return false
	begin("AFC", site)
	_recovery = true
	_render()
	select.orders.fly_to(site)
	return true


## The first clear site of ours, or -1.
func recovery_site() -> int:
	var sites: Array = session.tiles.keys()
	sites.sort()
	for index: int in sites:
		if select.rows.afc_site_valid(index, true):
			return index
	return -1


func move(index: int) -> void:
	if not active:
		return
	if structure == "RELAY_BEACON" and index == tile:
		confirm()  # isRelayBeaconPlacementRetap: tapping the previewed tile confirms
		return
	tile = index
	_render()


func cancel() -> void:
	if not active:
		return
	active = false
	structure = ""
	tile = -1
	if beacon != null:
		beacon.overlay.hide_all()
	_bar.visible = false
	select.pill.hide()
	select.redraw()


func escape() -> bool:
	if not active:
		return false
	cancel()
	return true


func valid() -> bool:
	if not active or tile < 0:
		return false
	if structure == "AFC":
		return select.rows.afc_site_valid(tile, _replacement)
	if structure == "RELAY_BEACON":
		return beacon.valid(tile)
	if structure == "HYDROWORKS":
		var state := session.tile(tile)  # canBuildPlacementStructure: our settled, empty land
		return String(state.get("ownerId", "")) == session.self_id and String(state.get("ownershipState", "")) == "SETTLED" and world.terrain[tile] == WorldData.TERRAIN_LAND and not (state.has("economicStructure") or state.has("town") or state.has("fort") or state.has("siegeBattery") or state.has("observatory") or state.has("afc") or state.has("dockId"))
	return select.rows.call_down_charges() > 0 and select.rows.call_down_problem(tile) == ""


## The confirm prompt of a call-down (afcCallDownPlacementCopy).
func call_down_offer() -> Dictionary:
	if select.rows.call_down_charges() <= 0:
		return {"label": "Your free AFC has already been called down", "disabled": true}
	var problem := select.rows.call_down_problem(tile)
	if problem != "":
		return {"label": OrdersSelectRows.CALL_DOWN_PROBLEMS[problem], "disabled": true}
	return {"label": "Call down AFC", "cost": "Free"}


func confirm() -> void:
	if not active:
		return
	var at := tile
	if structure == "HYDROWORKS":
		if not valid():
			select.hud.toast("Cannot build here. The tile is no longer valid.", "", "warn")
		else:
			session.tile_command("BUILD_ECONOMIC_STRUCTURE", at, {"structureType": "HYDROWORKS"})
		cancel()
		return
	if structure == "RELAY_BEACON":
		var warning := beacon.confirm(at)
		if not warning.is_empty():
			select.hud.toast(String(warning[1]), String(warning[0]), "warn")
		cancel()
		return
	if structure == "AFC":
		if not valid():
			select.hud.toast("Your new AFC needs empty land you control." if _replacement else "AFCs need empty garrisoned land you control.", "", "warn")
		else:
			session.tile_command("BUILD_AFC", at)
		cancel()
		return
	if not valid():
		# Stay in placement so another tile can be picked.
		select.hud.toast(String(call_down_offer()["label"]))
		return
	session.tile_command("CALL_DOWN_AFC", at)
	cancel()


## The AFC's 3 by 3 footprint at the picked tile, gold when it may land.
func marks() -> Array:
	if not active or tile < 0:
		return []
	if structure == "RELAY_BEACON":
		# An invalid spot shows its whole reach square (REACH_RADIUS_BY_KIND.OUTPOST: 2 * 5 + 1 tiles across); a valid one grows its reach (BeaconPlace).
		return [] if valid() else [[tile, BLOCKED, 0.12, 0.65, float(ReachDisk.RADIUS["OUTPOST"] * 2 + 1)]]
	if structure == "HYDROWORKS":
		# The 21x21 range square (HYDROWORKS_RADIUS 10), and a green wash on each of our active Hydrogardens inside it.
		var out: Array = [[tile, VALID if valid() else BLOCKED, 0.12, 0.65, 21.0]]
		for index: int in session.own_works:
			var spot := WorldWrap.delta(Vector2(tile % world.width, tile / world.width), Vector2(index % world.width, index / world.width), Vector2(world.width, world.height))
			var built: Variant = session.tile(index).get("economicStructure")
			if index != tile and absf(spot.x) <= 10.0 and absf(spot.y) <= 10.0 and built is Dictionary and String(built.get("type", "")) == "HYDROGARDEN" and String(built.get("status", "")) == "active" and not bool(session.tile(index).get("fogged", false)):
				out.append([index, Color("50dc6e"), 0.42, 0.0, 0.92])
		return out
	return [[tile, VALID if valid() else BLOCKED, 0.12, 0.65, 3.0]]


## Without the pill (phones) the bar says why this tile can't take it.
static func bar_text(text: String, offer: Dictionary, phone: bool) -> String:
	return String(offer["label"]) if phone and bool(offer.get("disabled", false)) else text


func _render() -> void:
	if structure == "AFC_CALL_DOWN":
		_label.text = bar_text("Placing free AFC — tap explored land, then confirm", call_down_offer(), select.phone())
		if not select.phone():
			select.pill.offer_fixed(tile, call_down_offer(), confirm)
	elif structure == "RELAY_BEACON":
		_label.text = beacon.label(tile)
		beacon.show(tile)
		# On phones the bar has the same words and its own Confirm; the pill lay over the land being judged.
		if not select.phone():
			select.pill.offer_fixed(tile, beacon.offer(tile), confirm)
	elif structure == "HYDROWORKS":
		_label.text = "Placing Hydroworks — click a tile to move, then confirm"
	elif _recovery:
		_label.text = "Call down AFC · %d coin · choose a tile, then confirm" % OrdersSelectRows.AFC_REPLACEMENT_COST
	else:
		_label.text = "Placing Automated Fabrication Complex — click a tile to move, then confirm"
	_bar.visible = true
	select.redraw()
	_layout.call_deferred()


## Desktop: a pill 24px up, centred. Phone: across the foot, replacing the
## tab bar, the label on its own line and the two buttons sharing the next.
func _layout() -> void:
	if not _bar.visible:
		return
	var view := _bar.get_viewport_rect().size
	var phone := select.phone()
	var style := HudKit.box(HudKit.INK, K.EDGE, 10, 0)
	style.shadow_color = Color(0, 0, 0, 0.4)
	style.shadow_size = 16
	style.shadow_offset = Vector2(0, 8)
	_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART if phone else TextServer.AUTOWRAP_OFF
	_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER if phone else HORIZONTAL_ALIGNMENT_LEFT
	_box.vertical = phone
	_box.add_theme_constant_override("separation", 8 if phone else 12)
	_buttons.add_theme_constant_override("separation", 8 if phone else 12)
	for button: Button in [_cancel, _confirm]:
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL if phone else Control.SIZE_SHRINK_BEGIN
	if phone:
		style.set_border_width_all(0)
		style.border_width_top = 1
		style.corner_radius_top_left = 14
		style.corner_radius_top_right = 14
		style.shadow_size = 0
		_label.custom_minimum_size.x = view.x - 20.0
		_bar.add_theme_stylebox_override("panel", style)
		_bar.custom_minimum_size.y = maxf(select.hud.nav_inset() - 8.0, 0.0)
		_bar.size = Vector2(view.x, 0)
		_bar.reset_size()
		_bar.size.x = view.x
		_bar.position = Vector2(0, view.y - _bar.size.y)
		return
	style.content_margin_left = 14
	style.content_margin_right = 14
	_label.custom_minimum_size.x = 0
	_bar.custom_minimum_size.y = 0
	_bar.add_theme_stylebox_override("panel", style)
	_bar.size = Vector2.ZERO
	_bar.reset_size()
	_bar.position = Vector2((view.x - _bar.size.x) * 0.5, view.y - _bar.size.y - 24.0)
