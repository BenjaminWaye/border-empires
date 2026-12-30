class_name OrdersTracker
extends Node
## The tracker under the crest, as the web HUD draws it
## (client-hud-v2-tracker.ts, client-hud-v2.css): "Needs you" for flags that
## are stuck, the Dev slots chip that unfolds into what fills each slot and
## what waits, our flags with their fill, queued expansions with Cancel all,
## and the claim or battle in progress. It fills the HUD's tracker panel; on
## a phone the one-line strip carries the chip and a tap unfolds the tracker
## under it.

const GROUP_CAP := 4
const GOLD := Color("d9b25c")
const GOLD_HI := Color("f0cf82")
const AMBER := Color("e0a845")
const SOFT := Color("bda880")
const MUTED := Color("a8997c")
const TEXT := Color("ece2cc")
const WELL := Color("2a241b")
const WIDTH := 300.0

var orders: Orders
var state: OrdersState
var session: LiveSession
var _column := HudKit.column(0)
var _phone_line: Label
var _panel: PanelContainer
var _strip: PanelContainer
var _open := false
var _phone_open := false
var _dirty := true
var _clock := 0.0
var _pulse_until := 0
var _taken := -1
var _food_open := false
## AFC need, Next step and FOOD rows (OrdersTrackerRows).
var rows: OrdersTrackerRows


func setup(hub: Orders) -> void:
	orders = hub
	state = hub.state
	session = hub.session
	rows = OrdersTrackerRows.new(hub.session, hub.world)
	# The HUD's own tracker panel when it has one, else a panel of our own.
	_panel = hub.hud.get("_tracker") as PanelContainer
	if _panel == null:
		_panel = PanelContainer.new()
		_panel.position = Vector2(16, 200)
		hub.hud.add_child(_panel)
		hub.hud.blockers.append(_panel)
	for child in _panel.get_children():
		# The HUD still writes to its own label; it just is not shown.
		_panel.remove_child(child)
	var style := HudKit.box(HudKit.PANEL, HudKit.GILT, 0)
	style.content_margin_bottom = 6
	_panel.add_theme_stylebox_override("panel", style)
	_column.custom_minimum_size.x = WIDTH
	_panel.add_child(_column)
	_strip = hub.hud.get("_tracker_line") as PanelContainer
	if _strip != null and _strip.get_child_count() > 0:
		_phone_line = _strip.get_child(0) as Label
		_strip.mouse_filter = Control.MOUSE_FILTER_STOP
		_strip.gui_input.connect(func(event: InputEvent) -> void:
			if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
				_phone_open = not _phone_open)
	state.changed.connect(func(_what: String) -> void: _dirty = true)


func _process(delta: float) -> void:
	if _strip != null and _strip.visible:
		# Phone: the full tracker hangs under the strip while unfolded.
		_panel.visible = _phone_open
		_panel.position = _strip.position + Vector2(0, _strip.size.y + 4.0)
	_clock += delta
	if (_dirty or _clock >= 1.0) and not Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT):
		_clock = 0.0
		_dirty = false
		_build()


static func remaining(ms: float) -> String:
	return OrdersMap.remaining(ms)


## What fills each slot: garrisons going up, then builds (client-development-html.ts).
func occupants() -> Array:
	var out: Array = []
	var now := session.now_ms()
	for pending: Variant in state.settles():
		var index := state.index_of(pending)
		if index >= 0:
			out.append({"index": index, "label": "Garrisoning", "left": maxf(float(pending.get("resolvesAt", 0)) - now, 0.0), "total": maxf(float(pending.get("resolvesAt", 0)) - float(pending.get("startedAt", 0)), 1.0), "paused": false})
	for index: int in state.builds:
		var entry: Array = state.builds[index]
		var overlay: Dictionary = entry[1]
		var type := String(overlay.get("type", overlay.get("variant", {"fort": "FORT", "observatory": "OBSERVATORY", "siegeBattery": "SIEGE_BATTERY"}.get(entry[0], ""))))
		var paused := overlay.has("pausedAt")
		var ends := float(overlay.get("completesAt", 0))
		var left := maxf(ends - float(overlay.get("pausedAt", now)), 0.0) if ends > 0.0 else 0.0
		var full := ends - float(overlay.get("startedAt", ends))
		var label: String = orders.game.actions.structure_name(type)
		out.append({"index": index, "label": label + (" (paused: ongoing attack)" if paused else ""), "left": left, "total": maxf(full, left) if full > 0.0 else (left if left > 0.0 else 60000.0), "paused": paused})
	return out


## The waiting queue as {index, label}.
func waiting() -> Array:
	var out: Array = []
	for entry: Variant in state.dev_queue():
		var index := state.index_of(entry)
		var type := String(entry.get("structureType", ""))
		var label := "Garrison" if String(entry.get("kind", "")) == "SETTLE" else ("Remove structure" if type == "REMOVE_STRUCTURE" else String(orders.game.actions.structure_name(type)))
		out.append({"index": index, "label": label})
	return out


## What needs the player (trackerNeeds): [title, sub, tile]; tile -2 opens
## the AFC screen.
func needs() -> Array:
	var out: Array = []
	if rows.afc_ready() > 0:
		out.append(["AFC upgrade ready", "", -2])
	var awaiting: Array = []
	var cap := float(session.player.get("manpowerCap", 0))
	for index: int in state.own_flags():
		var flag: Dictionary = state.flags[index]
		var mode := String(flag.get("mode", "HOLD"))
		var focus := String(flag.get("focus", ""))
		var head := "Flag %s" % state.at(index)
		var stopped: Variant = flag.get("marchStopped")
		var orders_done: Variant = flag.get("awaitingOrders")
		var skipped: Variant = flag.get("unfundableTarget")
		if mode == "HOLD" and stopped is Dictionary:
			out.append([head + " march stopped", "No land route to (%d, %d)" % [int(stopped.get("x", 0)), int(stopped.get("y", 0))], index])
		elif mode == "HOLD" and orders_done is Dictionary:
			var reached := "Took (%d, %d) · " % [int(orders_done["x"]), int(orders_done["y"])] if orders_done.has("x") and orders_done.has("y") else ""
			awaiting.append([head + " awaiting orders", reached + "New orders or Clear", index])
		elif (mode == "HOLD" and focus != "BORDER") or bool(flag.get("inFlight", false)):
			continue
		elif focus == "BORDER" and bool(flag.get("noTargetInRange", false)) and not (skipped is Dictionary):
			continue
		elif skipped is Dictionary:
			var required := int(ceil(float(skipped.get("required", 0))))
			if required > cap:
				out.append([head + " stalled", "Target needs %d, over manpower cap" % required, index])
			elif mode != "MARCH" and float(flag.get("spendCap", 0)) > 0.0:
				out.append([head + " over its spending limit", "Target needs %d · raise it in Orders" % required, index])
			else:
				out.append([head + " needs higher capacity", "Target needs %d · Grow Flag" % required, index])
		elif flag.get("routeBlockedBy") is Dictionary:
			out.append([head + " stopped", "Another House's land in the way", index])
		elif bool(flag.get("noTargetInRange", false)) and mode != "MARCH":
			out.append([head + " stalled", "No enemy town in range" if focus == "TOWNS" else "No target in range", index])
	return out + awaiting


func _head(text: String, color := GOLD) -> HBoxContainer:
	var wrap := MarginContainer.new()
	wrap.add_theme_constant_override("margin_left", 14)
	wrap.add_theme_constant_override("margin_right", 14)
	wrap.add_theme_constant_override("margin_top", 10)
	wrap.add_theme_constant_override("margin_bottom", 4)
	var row := HudKit.row(8)
	var label := HudKit.label(text, HudKit.title_font, 12, color)
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(label)
	wrap.add_child(row)
	_column.add_child(wrap)
	return row


## A tracker row: title line (with an optional right-hand figure), then an
## optional bar and sub line. Tapping it flies to the tile.
func _row(title: String, right := "", sub := "", bar := -1.0, index := -1, sub_color := MUTED, title_size := 14) -> PanelContainer:
	var panel := PanelContainer.new()
	var plain := HudKit.box(Color.TRANSPARENT, Color.TRANSPARENT, 0)
	plain.set_border_width_all(0)
	plain.border_width_left = 3
	plain.content_margin_left = 11
	plain.content_margin_right = 14
	plain.content_margin_top = 6
	plain.content_margin_bottom = 6
	var hover: StyleBoxFlat = plain.duplicate()
	hover.bg_color = Color("221c13")
	hover.border_color = GOLD
	panel.add_theme_stylebox_override("panel", plain)
	panel.mouse_entered.connect(func() -> void: panel.add_theme_stylebox_override("panel", hover))
	panel.mouse_exited.connect(func() -> void: panel.add_theme_stylebox_override("panel", plain))
	var column := HudKit.column(3)
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var line := HudKit.row(5)
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var head := HudKit.label(title, HudKit.body_font, title_size, TEXT if title_size == 14 else SOFT)
	head.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.clip_text = true
	head.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	head.mouse_filter = Control.MOUSE_FILTER_IGNORE
	line.add_child(head)
	if right != "":
		var figure := HudKit.mono(right, SOFT, 11)
		figure.mouse_filter = Control.MOUSE_FILTER_IGNORE
		line.add_child(figure)
	column.add_child(line)
	if bar >= 0.0:
		var track := ProgressBar.new()
		track.show_percentage = false
		track.custom_minimum_size.y = 4
		track.max_value = 100.0
		track.value = bar
		track.mouse_filter = Control.MOUSE_FILTER_IGNORE
		track.add_theme_stylebox_override("background", HudKit.box(WELL, WELL, 0))
		var fill := HudKit.box(GOLD, GOLD, 0)
		fill.set_border_width_all(0)
		track.add_theme_stylebox_override("fill", fill)
		column.add_child(track)
	if sub != "":
		var under := HudKit.label(sub, HudKit.body_font, 12, sub_color)
		under.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		under.custom_minimum_size.x = WIDTH - 40.0
		under.mouse_filter = Control.MOUSE_FILTER_IGNORE
		column.add_child(under)
	panel.add_child(column)
	if index >= 0 or index == -2:
		panel.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		panel.gui_input.connect(func(event: InputEvent) -> void:
			if event is InputEventMouseButton and not event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
				if index == -2:
					orders.game.open_screen("AFC")
				else:
					orders.fly_to(index))
	_column.add_child(panel)
	return panel


func _more(count: int, word: String) -> void:
	if count > 0:
		var wrap := MarginContainer.new()
		wrap.add_theme_constant_override("margin_left", 14)
		wrap.add_child(HudKit.label("+%d %s" % [count, word], HudKit.body_font, 12, MUTED))
		_column.add_child(wrap)


func _slots_chip(busy: int, limit: int, queued: int) -> void:
	var free := maxi(limit - busy, 0)
	var now := Time.get_ticks_msec()
	if _taken >= 0 and busy + queued > _taken:
		_pulse_until = now + 2000
	_taken = busy + queued
	var pulse := now < _pulse_until
	var button := Button.new()
	button.focus_mode = Control.FOCUS_NONE
	button.tooltip_text = "Garrisons and builds running at once"
	var plain := HudKit.box(Color(GOLD, 0.22) if pulse else Color.TRANSPARENT, GOLD_HI, 0)
	plain.set_border_width_all(0)
	plain.border_width_left = 3 if pulse else 0
	for look: String in ["normal", "hover", "pressed"]:
		button.add_theme_stylebox_override(look, plain)
	var pad := MarginContainer.new()
	pad.mouse_filter = Control.MOUSE_FILTER_IGNORE
	pad.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	for side: Array in [["left", 14], ["right", 14], ["top", 10], ["bottom", 2]]:
		pad.add_theme_constant_override("margin_" + side[0], side[1])
	var row := HudKit.row(8)
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(HudKit.label("DEV SLOTS", HudKit.title_font, 12, GOLD))
	var pips := HudKit.label("%s%s" % ["◆".repeat(mini(busy, limit)), "◇".repeat(free)], HudKit.mono_font, 12, GOLD)
	row.add_child(pips)
	var count := HudKit.mono("%d/%d%s" % [mini(busy, limit), limit, " · %d free" % free if free > 0 else ""], GOLD_HI if pulse else (AMBER if free > 0 else TEXT), 12)
	count.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(count)
	row.add_child(HudKit.label("▾" if _open else "▸", HudKit.mono_font, 11, MUTED))
	pad.add_child(row)
	button.add_child(pad)
	button.custom_minimum_size.y = 34
	button.pressed.connect(func() -> void:
		_open = not _open
		_dirty = true)
	_column.add_child(button)


func _build() -> void:
	var before := _column.get_combined_minimum_size()
	for child in _column.get_children():
		_column.remove_child(child)
		child.queue_free()
	var now := session.now_ms()
	var stuck := needs()
	if not stuck.is_empty():
		_head("Needs you · %d" % stuck.size(), AMBER)
		for need: Array in stuck.slice(0, GROUP_CAP):
			_row(need[0], "", need[1], -1.0, need[2], AMBER)
		_more(stuck.size() - GROUP_CAP, "more")
	var busy := occupants()
	var queue := waiting()
	_slots_chip(state.slots_busy(), state.slots_limit(), queue.size())
	if _open:
		for slot: Dictionary in busy:
			_row("%s %s" % [slot["label"], state.at(slot["index"])], remaining(slot["left"]), "", clampf(round((1.0 - float(slot["left"]) / float(slot["total"])) * 100.0), 0.0, 100.0), slot["index"])
		for i in mini(queue.size(), GROUP_CAP):
			_row("%s · %s %s" % ["Next" if i == 0 else "#%d" % (i + 1), queue[i]["label"], state.at(queue[i]["index"])], "", "", -1.0, queue[i]["index"], MUTED, 13)
		_more(queue.size() - GROUP_CAP, "waiting")
	if stuck.is_empty():
		_next_steps()
	var flags := state.own_flags()
	if not flags.is_empty():
		_head("Flags · %d" % flags.size())
		for index: int in flags.slice(0, GROUP_CAP):
			var flag: Dictionary = state.flags[index]
			var cap := state.flag_cap(int(flag.get("capLevel", 0)))
			var amount := int(floor(float(flag.get("amount", 0))))
			_row("⚑ %s · %s" % [state.at(index), OrdersState.order_name(flag)], "%d / %d" % [amount, cap], state.flag_status(index, true), clampf(round(float(amount) / maxf(cap, 1.0) * 100.0), 0.0, 100.0), index)
		_more(flags.size() - GROUP_CAP, "more")
	var waypoints := state.waypoints()
	if not waypoints.is_empty():
		var head := _head("Queued expansions · %d" % waypoints.size())
		var cancel := Button.new()
		cancel.text = "Cancel all"
		cancel.focus_mode = Control.FOCUS_NONE
		cancel.add_theme_font_override("font", HudKit.title_font)
		cancel.add_theme_font_size_override("font_size", 11)
		cancel.add_theme_color_override("font_color", AMBER)
		cancel.add_theme_color_override("font_hover_color", AMBER)
		cancel.custom_minimum_size.y = 28
		for look: String in ["normal", "hover", "pressed"]:
			var edge := HudKit.box(Color.TRANSPARENT, AMBER, 2, 6)
			edge.content_margin_left = 10
			edge.content_margin_right = 10
			cancel.add_theme_stylebox_override(look, edge)
		cancel.pressed.connect(func() -> void: session.send("WAYPOINT_CANCEL_ALL"))
		head.add_child(cancel)
		var order := state.waypoint_order()
		for place in mini(order.size(), GROUP_CAP):
			var i: int = order[place]
			var status: Array = state.waypoint_status[i] if i < state.waypoint_status.size() else ["Next in line · one claims at a time", false]
			var index := state.index_of(waypoints[i])
			_row("→ %s" % state.at(index), "", status[0], -1.0, index, AMBER if bool(status[1]) else MUTED)
		_more(waypoints.size() - GROUP_CAP, "more")
	if not state.captures.is_empty():
		_head("In progress")
		for id: String in state.captures.keys().slice(0, GROUP_CAP):
			var capture: Dictionary = state.captures[id]
			var target := int(capture["target"])
			var timed := _row("%s %s" % ["Expanding to" if capture["type"] == "EXPAND" else "Battle at", state.at(target)], remaining(float(capture["resolvesAt"]) - now), "", -1.0, target)
			if capture["type"] != "EXPAND":
				# The battle row reopens the live battle screen (data-hud-v2-open="battle").
				timed.gui_input.connect(func(event: InputEvent) -> void:
					if event is InputEventMouseButton and not event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
						orders.battle_screen.open_live(target))
	if _phone_line != null:
		# "▸ 2 need you · Dev 0/3 · ⚑ 1", or "▾ Tracker" while unfolded.
		var parts := PackedStringArray()
		if not stuck.is_empty():
			parts.append("%d need you" % stuck.size())
		parts.append("Dev %d/%d" % [state.slots_busy(), state.slots_limit()])
		if not flags.is_empty():
			parts.append("⚑ %d" % flags.size())
		_phone_line.text = "▾ Tracker" if _phone_open else "▸ " + " · ".join(parts)
	if _column.get_combined_minimum_size() != before:
		_panel.reset_size.call_deferred()


## "Next step": the FOOD shortage first (folds open into its fixes, with the
## one-tap fix beside it), then the fixes for low manpower or coin
## (nextStepsHtml, foodShortageHtml).
func _next_steps() -> void:
	var food := rows.food()
	var steps := rows.next_steps()
	if food.is_empty() and steps.is_empty():
		return
	_head("Next step")
	if not food.is_empty():
		var line := HudKit.row(6)
		var wrap := MarginContainer.new()
		wrap.add_theme_constant_override("margin_right", 10)
		wrap.add_child(line)
		_column.add_child(wrap)
		var toggle := _row("%s Short %d FOOD" % ["▾" if _food_open else "▸", int(food["short"])])
		_column.remove_child(toggle)
		toggle.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		toggle.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		toggle.gui_input.connect(func(event: InputEvent) -> void:
			if event is InputEventMouseButton and not event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
				_food_open = not _food_open
				_dirty = true)
		line.add_child(toggle)
		var fix: Dictionary = food["fix"]
		if not fix.is_empty():
			line.add_child(_fix_button(String(fix["label"]), int(fix["index"]), fix.get("run", Callable())))
		if _food_open:
			for step: Dictionary in food["steps"]:
				var row := _row(step["title"], "", step["sub"], -1.0, int(step["index"]))
				if step.has("run"):  # Farm Plots: queue them as well as centring the town
					row.gui_input.connect(func(event: InputEvent) -> void:
						if event is InputEventMouseButton and not event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
							step["run"].call())
	for step: Dictionary in steps:
		_row(step["title"], "", step["sub"], -1.0, int(step["index"]))


## The one-tap FOOD fix (.hud-v2-food-fix): garrisons the tile when its menu
## offers Garrison now, else shows the tile (runFoodFix).
func _fix_button(label: String, index: int, run := Callable()) -> Button:
	var button := Button.new()
	button.text = label + " ›"
	button.focus_mode = Control.FOCUS_NONE
	button.custom_minimum_size.y = 44 if _strip != null and _strip.visible else 28
	button.add_theme_font_override("font", HudKit.body_font)
	button.add_theme_font_size_override("font_size", 12)
	for look: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		button.add_theme_color_override(look, Color("ffe9b0"))
	for look: Array in [["normal", 0.14], ["hover", 0.28], ["pressed", 0.28]]:
		var box := HudKit.box(Color(Color("d9a84a"), look[1]), Color("d9a84a"), 1, 0)
		box.content_margin_left = 10
		box.content_margin_right = 10
		box.content_margin_top = 4
		box.content_margin_bottom = 4
		button.add_theme_stylebox_override(look[0], box)
	button.pressed.connect(func() -> void:
		orders.fly_to(index)
		if run.is_valid():
			run.call()  # Farm Plots (HudScreenTownFoodPlots.run)
			return
		var ready: bool = orders.game.actions.list(index).any(func(row: Dictionary) -> bool: return row["id"] == "settle" and not bool(row["disabled"]))
		if ready:
			orders.game.actions.run(index, "settle"))
	return button

