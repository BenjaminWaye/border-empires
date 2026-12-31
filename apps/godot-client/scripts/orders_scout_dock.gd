class_name OrdersScoutDock
extends Node
## The scout drone dock (client-scout-drone-dock.ts and .css): while a flight
## is planned, a bar at the foot of the screen with Cancel (✕), the drone and
## the charges still free to place, Undo (↶), and Go (Add while the drone is
## out) with the flight time, or the refill clock when no charge is ready.
## A one-line note above it says why a stop moved.

const GOLD_TEXT := Color("f4d58c")
const LINE := Color(0.847, 0.698, 0.353)
const ICON_TEXT := Color("e9d6a8")
const GO_TEXT := Color("e8fbff")

var scout: OrdersScout
var _root := VBoxContainer.new()
var _note := PanelContainer.new()
var _note_text := Label.new()
var _bar := PanelContainer.new()
var _row := HBoxContainer.new()
var _cancel: Button
var _undo: Button
var _count := HBoxContainer.new()
var _count_icon: TextureRect
var _count_left := Label.new()
var _count_max := Label.new()
var _go := Button.new()
var _go_row := HBoxContainer.new()
var _go_word := Label.new()
var _go_time := Label.new()
var _shown := ""
## The count sits in a free slot so it can shake and pulse (sd-shake, sd-pulse).
var _count_slot := Control.new()
var _go_style: StyleBox
var _mode := ""
var _next := false


func setup(owner_scout: OrdersScout) -> void:
	scout = owner_scout
	_root.visible = false
	_root.z_index = 40
	_root.add_theme_constant_override("separation", 6)
	_root.alignment = BoxContainer.ALIGNMENT_CENTER
	var note_style := HudKit.box(Color(0.078, 0.059, 0.039, 0.92), Color(1.0, 0.541, 0.361, 0.6), 0, 999)
	note_style.content_margin_left = 10
	note_style.content_margin_right = 10
	note_style.content_margin_top = 4
	note_style.content_margin_bottom = 4
	_note.add_theme_stylebox_override("panel", note_style)
	_note.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_note_text = HudKit.label("", HudKit.sans_font(), 12, Color("ffd2bf"))
	_note.add_child(_note_text)
	_root.add_child(_note)
	_row.add_theme_constant_override("separation", 10)
	_cancel = _round("✕")
	_cancel.pressed.connect(func() -> void: scout.dock_cancel())
	_row.add_child(_cancel)
	_count.add_theme_constant_override("separation", 4)
	_count.custom_minimum_size.y = 34
	_count_icon = OrdersScoutIcons.node("drone", GOLD_TEXT, 20)
	_count_icon.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_count.add_child(_count_icon)
	_count_left = HudKit.label("", HudKit.mono_bold_font, 17, GOLD_TEXT)
	_count_left.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_count.add_child(_count_left)
	_count_max = HudKit.label("", HudKit.mono_bold_font, 11, Color(GOLD_TEXT, 0.6))
	_count_max.size_flags_vertical = Control.SIZE_SHRINK_END
	_count.add_child(_count_max)
	_count_slot.add_child(_count)
	_row.add_child(_count_slot)
	_undo = _round("↶")
	_undo.pressed.connect(func() -> void: scout.dock_undo())
	_row.add_child(_undo)
	_go.focus_mode = Control.FOCUS_NONE
	_go.custom_minimum_size = Vector2(84, 38)
	_go.pressed.connect(func() -> void: scout.dock_go())
	_go_row.alignment = BoxContainer.ALIGNMENT_CENTER
	_go_row.add_theme_constant_override("separation", 8)
	_go_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_go_row.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_go_word = HudKit.label("Go", HudKit.title_font, 15, GO_TEXT)
	HudKit.track(_go_word, 0.9)
	_go_time = HudKit.label("", HudKit.mono_bold_font, 13, GO_TEXT)
	for label: Label in [_go_word, _go_time]:
		label.mouse_filter = Control.MOUSE_FILTER_IGNORE
		label.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		_go_row.add_child(label)
	_go.add_child(_go_row)
	_row.add_child(_go)
	_bar.add_child(_row)
	_root.add_child(_bar)
	scout.select.hud.add_child(_root)
	scout.select.hud.blockers.append(_root)


func _round(text: String) -> Button:
	var node := Button.new()
	node.text = text
	node.focus_mode = Control.FOCUS_NONE
	node.custom_minimum_size = Vector2(34, 34)
	node.add_theme_font_override("font", HudKit.sans_font())
	node.add_theme_font_size_override("font_size", 17)
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		node.add_theme_stylebox_override(state, HudKit.box(Color(1, 1, 1, 0.04), Color(LINE, 0.45), 0, 999))
	node.add_theme_stylebox_override("focus", StyleBoxEmpty.new())
	for state: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		node.add_theme_color_override(state, ICON_TEXT)
	node.add_theme_color_override("font_disabled_color", Color(ICON_TEXT, 0.35))
	return node


func hide() -> void:
	_root.visible = false


## dockView: what the bar shows now.
func render(now: float) -> void:
	var plan := scout.plan
	var flight := scout.flight
	# scoutDockChargesLeft: the guide's free camp flight spends no charge.
	var free := maxi(0, plan.charges_ready(now) - (0 if plan.is_free_camp_flight(flight, now) else plan.stops.size()))
	var current := plan.preview(flight, now)
	var stops := (current["route"]["stops"] as Array).size() if not current.is_empty() else 0
	var flight_ms := float(current["lands_at"]) - now if not current.is_empty() and float(current["lands_at"]) > 0.0 else 0.0
	var refill := -1.0
	if plan.charges_ready(now) == 0 and plan.stops.is_empty() and not scout.session.afc.charges.is_empty():
		refill = plan.next_charge_at(now)
	var mode := "refill" if refill >= 0.0 else ("armed" if stops > 0 else "prompt")
	var word := "Tap map" if stops == 0 else ("Add" if not plan.flying(flight, now).is_empty() else "Go")
	var time := OrdersScoutPlan.clock(refill - now) if mode == "refill" else (OrdersScoutPlan.clock(flight_ms) if stops > 0 else "")
	var note := plan.note(flight, now)
	if note == "" and plan.is_free_camp_flight(flight, now):
		note = "Free flight to the Insurgent camp"
	if note == "" and stops > 0:
		note = "+1 drone every 4h"  # CHARGE_REFILL_NOTE
	var phone := scout.select.phone()
	var key := "%s|%d|%d|%s|%s|%s|%s|%s|%s" % [mode, free, plan.charges_max(), word, time, note, phone, plan.stops.size(), now - plan.shake_at < 450.0]
	_root.visible = true
	_mode = mode
	_next = plan.stops.is_empty() and free > 0
	if key == _shown:
		return
	_shown = key
	_note_text.text = note
	_note_text.add_theme_color_override("font_color", Color("e8dcc0") if note.begins_with("+1") else Color("ffd2bf"))
	_note.visible = note != ""
	_count_left.text = str(free)
	_count_max.text = "/%d" % plan.charges_max()
	var count_color := Color(LINE, 0.4) if free == 0 else GOLD_TEXT
	_count_left.add_theme_color_override("font_color", count_color)
	_count_icon.texture = OrdersScoutIcons.texture("drone", count_color, 20)
	_undo.disabled = plan.stops.is_empty()
	_go.disabled = mode != "armed"
	_go_word.text = "" if mode == "refill" else word
	_go_word.visible = mode != "refill"
	_go_time.text = time
	_go_time.visible = time != ""
	var ink := GO_TEXT
	if mode == "prompt":
		ink = GOLD_TEXT
	elif mode == "refill":
		ink = Color(ICON_TEXT, 0.55)
	for label: Label in [_go_word, _go_time]:
		label.add_theme_color_override("font_color", ink)
	var go_style: StyleBox
	if mode == "armed":
		go_style = FlowGradientBox.make(Color("33b6e0"), Color("1679a0"), Color(0.749, 0.957, 1.0, 0.6), 999.0)
	elif mode == "refill":
		go_style = HudKit.box(Color(1, 1, 1, 0.05), Color(LINE, 0.3), 0, 999)
	else:
		go_style = StyleBoxEmpty.new()
	_go_style = go_style
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		_go.add_theme_stylebox_override(state, go_style)
	_go.add_theme_stylebox_override("focus", StyleBoxEmpty.new())
	# @media (max-width: 520px): tighter bar, 36px icons, Go only as wide as it needs.
	var narrow := _root.get_viewport_rect().size.x <= 520.0
	_row.add_theme_constant_override("separation", 4 if narrow else 10)
	for button: Button in [_cancel, _undo]:
		button.custom_minimum_size = Vector2(36, 36) if narrow else Vector2(34, 34)
	var go_width := _go_row.get_combined_minimum_size().x + (20.0 if narrow else 28.0)
	_go.custom_minimum_size = Vector2(go_width if narrow else maxf(84.0, go_width), 38)
	var bar := FlowGradientBox.make(Color(0.133, 0.106, 0.075, 0.94), Color(0.078, 0.059, 0.039, 0.96), Color(LINE, 0.55), 999.0, 6.0 if narrow else 10.0, 5.0 if narrow else 8.0)
	bar.shadow = Color(0, 0, 0, 0.45)
	bar.shadow_size = 24.0
	bar.shadow_offset = Vector2(0, 8)
	_bar.add_theme_stylebox_override("panel", bar)
	_count.add_theme_constant_override("separation", 4)
	_count.reset_size()
	_count_slot.custom_minimum_size = _count.get_combined_minimum_size()
	_count.pivot_offset = _count_slot.custom_minimum_size * 0.5
	_layout()


## Desktop: centred, 18px up. Phone: left 8px, 10px above the tab bar.
func _layout() -> void:
	var view := _root.get_viewport_rect().size
	_root.reset_size()
	var size := _root.get_combined_minimum_size()
	_root.size = size
	if scout.select.phone():
		_root.alignment = BoxContainer.ALIGNMENT_BEGIN
		_root.position = Vector2(8, view.y - scout.select.hud.nav_inset() - 10.0 - size.y)
	else:
		_root.position = Vector2((view.x - size.x) * 0.5, view.y - 18.0 - size.y)


## The dock's CSS animations, every frame while it shows: the count shakes
## when a tap finds no charge (0.45 s) and pulses until the first stop
## (1.1 s), "Tap map" breathes (1.6 s) and an armed Go glows (1.4 s).
func _process(_delta: float) -> void:
	if not _root.visible:
		return
	var now := scout.session.now_ms()
	var shake := (now - scout.plan.shake_at) / 450.0
	var offset := 0.0
	if shake >= 0.0 and shake < 1.0:
		var keys := [0.0, -5.0, 5.0, -3.0, 3.0, 0.0]
		var at := shake * 5.0
		offset = lerpf(keys[int(at)], keys[mini(int(at) + 1, 5)], at - int(at))
	_count.position = Vector2(offset, 0)
	var beat := 0.5 - 0.5 * cos(fmod(now, 1100.0) / 1100.0 * TAU) if _next else 0.0
	_count.scale = Vector2.ONE * (1.0 + 0.12 * beat)
	_go_word.modulate.a = 0.65 + 0.35 * (0.5 - 0.5 * cos(fmod(now, 1600.0) / 1600.0 * TAU)) if _mode == "prompt" else 1.0
	if _mode == "armed" and _go_style is FlowGradientBox:
		var glow := 0.5 - 0.5 * cos(fmod(now, 1400.0) / 1400.0 * TAU)
		var style := _go_style as FlowGradientBox
		style.shadow = Color(0.31, 0.847, 1.0, 0.9 * glow)
		style.shadow_size = 16.0 * glow
		style.emit_changed()
		_go.queue_redraw()
