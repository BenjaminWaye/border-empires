class_name OrdersSelect
extends Node
## Map selection modes and the small confirm surfaces of live play: Garrison
## Many (T7), shift+drag Tile Selection (T11), AFC landing placement (T12),
## the tap confirm pill (T5), the confirm card (T6), the relic dialog and
## salvage sheet (O13) and the landmass name prompt. Orders makes one; taps
## come from Orders._on_tap and tile rows through TileActionsMore.

## Tile marks: a filled square with a brighter rim, drawn over the terrain
## (client-garrison-many-3d.ts, client-map-3d-placement-overlay.ts).
const MARK_SHADER := """
shader_type spatial;
render_mode unshaded, cull_disabled, depth_test_disabled, shadows_disabled;
varying vec4 tint;
varying vec2 rim;
// Instance colours are the web's sRGB hex values: decode them to linear,
// as source_color does for the other map overlays (orders_map_kit.gd).
void vertex() {
	vec3 c = COLOR.rgb;
	tint = vec4(mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)), COLOR.a);
	rim = INSTANCE_CUSTOM.xy;
}
void fragment() {
	vec2 d = abs(UV - 0.5) * 2.0;
	float edge = step(1.0 - rim.y, max(d.x, d.y));
	ALBEDO = tint.rgb;
	ALPHA = mix(tint.a, rim.x, edge);
}
"""
## Commands a bulk action sends per second (client-command-pacer.ts keeps
## under the gateway's rate limit the same way).
const PACE_SECONDS := 0.25

var orders: Orders
var session: LiveSession
var world: WorldData
var hud: Hud
var many := OrdersSelectMany.new()
var box := OrdersSelectBox.new()
var place := OrdersPlace.new()
## The running plot choice (TownPlotPick), which takes every map tap.
var plot_pick: TownPlotPick
var pill := OrdersPill.new()
var confirm := OrdersSelectConfirm.new()
var salvage := OrdersSalvage.new()
var island := OrdersIslandName.new()
var rows := OrdersSelectRows.new()
var scout := OrdersScout.new()
var _marks := MultiMeshInstance3D.new()
var _paced: Array = []
var _pace_clock := 0.0


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session
	world = hub.world
	hud = hub.hud
	var shader := Shader.new()
	shader.code = MARK_SHADER
	var material := ShaderMaterial.new()
	material.shader = shader
	material.render_priority = 4
	var mesh := PlaneMesh.new()
	mesh.size = Vector2(1.0, 1.0)
	mesh.material = material
	_marks.multimesh = MultiMesh.new()
	_marks.multimesh.transform_format = MultiMesh.TRANSFORM_3D
	_marks.multimesh.use_colors = true
	_marks.multimesh.use_custom_data = true
	_marks.multimesh.mesh = mesh
	_marks.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_marks)
	for part: Node in [many, box, place, pill, confirm, salvage, island, scout]:
		add_child(part)
		part.call("setup", self)
	rows.setup(self)


func phone() -> bool:
	return hud.get_viewport().get_visible_rect().size.x < 640.0


func at(index: int) -> String:
	return "(%d, %d)" % [index % world.width, index / world.width]


func key(index: int) -> String:
	return "%d,%d" % [index % world.width, index / world.width]


## Drops the single-tile selection while a mode owns the map.
func drop_selection() -> void:
	hud.hide_tile()
	orders.game.host.selected = -1
	orders.game.host.terrain.set_selected_tile(-1, -1)


## A map tap. True when a mode took it (nothing else should react).
func tap(tile: Vector2i) -> bool:
	if not world.in_bounds(tile.x, tile.y):
		pill.hide()
		return false
	var index := world.index_of(tile.x, tile.y)
	if plot_pick != null:
		return plot_pick.tap(index)
	if many.active:
		drop_selection()
		many.toggle(index)
		return true
	if place.active:
		drop_selection()
		place.move(index)
		return true
	if orders.targeting.active():
		pill.hide()
		return false
	if scout.tap(index):
		pill.hide()
		return true
	return pill.tapped(index)


func amend(index: int, list: Array) -> Array:
	return rows.amend(index, list)


func run(index: int, id: String) -> bool:
	pill.disarm()
	return rows.run(index, id)


## Queues commands to go out a few per second, in order.
func pace(type: String, fields: Dictionary, as_command := false) -> void:
	_paced.append([type, fields, as_command])


func _process(delta: float) -> void:
	_pace_clock -= delta
	if _paced.is_empty() or _pace_clock > 0.0:
		return
	_pace_clock = PACE_SECONDS
	var next: Array = _paced.pop_front()
	if bool(next[2]):
		session.command(next[0], next[1])
	else:
		session.send(next[0], next[1])


## Redraws the tile marks of whichever mode is on. Each entry is
## [index, colour, fill alpha, rim alpha, tiles across].
func redraw() -> void:
	var list: Array = many.marks() + box.marks() + place.marks() + (plot_pick.marks() if plot_pick != null else [])
	var multimesh := _marks.multimesh
	if multimesh == null:  # before setup()
		return
	multimesh.instance_count = list.size()
	for i in list.size():
		var mark: Array = list[i]
		var across := float(mark[4])
		var basis := Basis.IDENTITY.scaled(Vector3(across * 0.96, 1.0, across * 0.96))
		multimesh.set_instance_transform(i, Transform3D(basis, orders.map.ground(mark[0], 0.08)))
		multimesh.set_instance_color(i, Color(mark[1], float(mark[2])))
		multimesh.set_instance_custom_data(i, Color(float(mark[3]), 0.07 / across, 0.0, 0.0))


## Esc backs out of the open mode first (each web module's own Escape).
func _unhandled_input(event: InputEvent) -> void:
	if not event.is_action_pressed("ui_cancel"):
		return
	for part: Node in [island, salvage, confirm, many, place, box, scout]:
		if bool(part.call("escape")):
			get_viewport().set_input_as_handled()
			return


## Steps of the `--orders-do` test flag that drive these surfaces.
func test_step(step: String, index: int) -> void:
	match step:
		"sel_many_confirm":
			print("orders-do: garrison plan ", many.plan(), " note ", many._note)
			many.confirm()
		"sel_cancel": _unhandled_escape()
		"sel_place_confirm": place.confirm()
		"sel_pill": pill.press()
		"sel_yes": confirm.press()
		"sel_ship": salvage.ship()
		"sel_recover": print("orders-do: recovery placement ", place.begin_recovery())
		"sel_box": box.open_rect(Vector2i(index % world.width - 3, index / world.width - 3), Vector2i(index % world.width + 3, index / world.width + 3))
		"sel_island":
			if not island.labels.is_empty():
				island.open(island.labels[0])
		"sel_island_save": island.save()
		"sel_scout":
			print("orders-do: scout plan ", scout.tap(index), " stops ", scout.plan.stops, " afcs ", scout.plan.own_active_afcs())
		"sel_scout_pill": scout.pill_pressed()
		"sel_scout_go": scout.dock_go()
		"sel_scout_afc": scout.plan.test_afc = index
		"sel_scout_flight", "sel_scout_launch", "sel_scout_report", "sel_scout_chip": scout.test_message(step, index)
		"sel_scout_look": scout.map.follow = true
		"sel_dismiss":
			if FlowGame.current != null and FlowGame.current.afc != null:
				FlowGame.current.afc.close_dialog()
	print("orders-do: player ", JSON.stringify({"gold": session.player.get("gold"), "autoSettle": session.player.get("autoSettle", {}).get("towns"), "queue": orders.state.dev_queue().size()}))


func _unhandled_escape() -> void:
	for part: Node in [island, salvage, confirm, many, place, box, scout]:
		if bool(part.call("escape")):
			return
