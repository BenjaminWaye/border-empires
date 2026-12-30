class_name SocialGuideCard
extends Control
## The guide card over the map (the web client's tutorial-guide-card.ts):
## "Guide · {chapter}", the step, why, progress, "Skip" and "Skip guide",
## with "–" folding it to the "?n/17" launcher. Beside it, the discovery tip
## card (client-discovery-tip-overlay.ts): title, body, "Don't show tips",
## "Got it", opened from the tip's "!" pin on the map; the guide's marked
## tiles get a pulsing ring.

var state: SocialState
var _card := PanelContainer.new()
var _box := HudKit.column(6)
var _launcher := HudKit.button("?", false)
var _tip := PanelContainer.new()
var _tip_box := HudKit.column(8)
var _folded := false
var _tip_open := ""
var _mute: CheckBox
var _key := ""
var _marks: Array = []
## On the right edge (the web client's tg-side-end).
var _on_end := false
var _side_clock := 0.0
var _shown_spot := GuideShownSpot.new()
var _shown_at := GuideShownSpot.NOWHERE
## The card on the map, for the screen host's foot cut.
static var live: SocialGuideCard
## Cards on the map the guide keeps off (NOTIFICATION_SELECTORS, tutorial-guide-placement.ts).
const AVOID_GROUP := "guide_avoids"
## The strip's height (--v2c-guide-dock) that Manifest, Diplomacy and the Manpower panel end above.
const DOCK_CUT := 88.0
## Skip guide's second tap.
const END_GUIDE_CONFIRM := "End guide?"
const END_GUIDE_LAPSE_MS := 20000
var _last_cut := 0.0


func setup(social: SocialState, blockers: Variant) -> void:
	state = social
	live = self
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	for panel: PanelContainer in [_card, _tip]:
		# .tg-card: rgba(14,10,6,0.94), 1px rgba(126,224,138,0.32), radius 12, padding 10px 12px
		var style := HudKit.box(Color(14 / 255.0, 10 / 255.0, 6 / 255.0, 0.94), Color(126 / 255.0, 224 / 255.0, 138 / 255.0, 0.32), 12, 12)
		style.content_margin_top = 10
		style.content_margin_bottom = 10
		style.shadow_color = Color(0, 0, 0, 0.42)
		style.shadow_size = 14
		panel.add_theme_stylebox_override("panel", style)
		add_child(panel)
	_card.add_child(_box)
	_tip.add_child(_tip_box)
	_launcher.pressed.connect(func() -> void:
		_folded = false
		state.screens.call_deferred("_layout")  # the docked strip came or went
		_key = "")
	add_child(_launcher)
	if blockers is Array:
		for control: Control in [_card, _tip, _launcher]:
			blockers.append(control)
	get_viewport().size_changed.connect(func() -> void: _key = "")


func _clear(box: Control) -> void:
	for child in box.get_children():
		box.remove_child(child)
		child.queue_free()


## .tg-btn (12px bold, padding 5px 10px, radius 8, green hairline; primary
## tinted) and .tg-skip-guide (11px, padding 4px 8px, parchment hairline).
func _small(text: String, primary: bool, on_press: Callable, quiet := false) -> Button:
	var button := Button.new()
	button.text = text
	button.focus_mode = Control.FOCUS_NONE
	var edge := Color(240 / 255.0, 224 / 255.0, 200 / 255.0, 0.4) if quiet else Color(126 / 255.0, 224 / 255.0, 138 / 255.0, 0.35)
	var fill := Color(126 / 255.0, 224 / 255.0, 138 / 255.0, 0.18) if primary else Color.TRANSPARENT
	for state_name: String in ["normal", "hover", "pressed", "focus", "disabled"]:
		var style := HudKit.box(fill.lightened(0.08) if state_name == "hover" else fill, edge, 8, 0)
		style.content_margin_left = 8 if quiet else 10
		style.content_margin_right = 8 if quiet else 10
		style.content_margin_top = 4 if quiet else 5
		style.content_margin_bottom = 4 if quiet else 5
		button.add_theme_stylebox_override(state_name, style)
	button.add_theme_font_override("font", HudKit.body_font)
	button.add_theme_font_size_override("font_size", 11 if quiet else 12)
	var ink := Color("fbf3e6") if quiet else Color("eafff0")
	for color_name: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		button.add_theme_color_override(color_name, ink)
	if on_press.is_valid():
		button.pressed.connect(on_press)
	return button


## It ends the guide for the season, beside a Skip that only passes one step: it takes a second tap. A double tap is
## one tap, and the question lapses.
func _skip_guide(button: Button) -> void:
	var asked := Time.get_ticks_msec() - int(button.get_meta("asked_at", -END_GUIDE_LAPSE_MS))
	if asked < SocialEnvoyCard.SETTLE_MS:
		return
	if asked < END_GUIDE_LAPSE_MS:
		state.guide.hide_guide()
		return
	button.set_meta("asked_at", Time.get_ticks_msec())
	button.text = END_GUIDE_CONFIRM
	get_tree().create_timer(END_GUIDE_LAPSE_MS / 1000.0).timeout.connect(func() -> void:
		if is_instance_valid(button):
			button.text = "Skip guide")


func _process(_delta: float) -> void:
	if state.session.init.is_empty():
		visible = false
		return
	visible = not _stepped_aside() and state.envoy.current().is_empty()
	_launcher.modulate.a = 0.0 if _raised() else 1.0  # minimised over a panel or screen, the "?" stays off their headings
	_launcher.disabled = _raised()
	var cut := screen_cut(String(state.screens.get("_name"))) if state.screens != null else 0.0
	if cut != _last_cut:
		_last_cut = cut
		state.screens.call_deferred("_layout")  # the screen or panel ends above the docked strip
	_watch_shown_spot()
	_side_clock += _delta
	if visible and _side_clock >= 0.2:
		_side_clock = 0.0
		_choose_side()
	var guide := state.guide
	var view := guide.view()
	if state.test_act == "tip" and not guide.tips.is_empty():  # test help: --act=tip opens the first pin
		_tip_open = String(guide.tips[0])
		state.test_act = ""
	if _tip_open != "" and not (_tip_open in guide.tips):
		_tip_open = ""
	_marks = view.get("marks", []) if _card.visible or _launcher.visible else []
	queue_redraw()
	var key := "%s|%s|%s|%d|%s|%d|%s|%d|%s" % [view.get("kind"), view.get("id", ""), view.get("title", ""), int(view.get("done", 0)), _folded, guide.tips.size(), _tip_open, (view.get("marks", []) as Array).size(), _docked()]
	if key == _key:
		return
	_key = key
	_build(view)
	_place.call_deferred()
	# Wrapped labels only know their height once they have their width: place again a frame later.
	get_tree().process_frame.connect(func() -> void: get_tree().process_frame.connect(_place, CONNECT_ONE_SHOT), CONNECT_ONE_SHOT)


func _build(view: Dictionary) -> void:
	var guide := state.guide
	var kind := String(view["kind"])
	_clear(_box)
	_card.visible = kind != "off" and not _folded
	_launcher.visible = kind == "step" and _folded
	if kind == "step":
		_launcher.text = "?%d/%d" % [int(view["done"]), int(view["total"])]
		_launcher.tooltip_text = "Open guide (%d of %d done, %d left)" % [int(view["done"]), int(view["total"]), int(view["total"]) - int(view["done"])]
		var head := HudKit.row(6)
		var chapter := HudKit.label("Guide · %s" % view["chapter"], HudKit.body_font, 11, Color("9fe0b0"))
		chapter.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		head.add_child(chapter)
		var fold := Button.new()
		fold.text = "–"
		fold.flat = true
		fold.focus_mode = Control.FOCUS_NONE
		fold.tooltip_text = "Minimise guide"
		fold.add_theme_color_override("font_color", HudKit.MUTED)
		fold.pressed.connect(func() -> void:
			_folded = true
			state.screens.call_deferred("_layout")  # the docked strip came or went
			_key = "")
		head.add_child(fold)
		var docked := _docked()
		var title := _text(String(view["title"]), HudKit.TEXT, 13, true)
		if docked:
			# The foot dock keeps the title (two lines at most) and the buttons, with "–" at the top right.
			title.max_lines_visible = 2
			title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
			head.remove_child(chapter)
			chapter.queue_free()
			head.add_child(title)
			head.move_child(title, 0)
			head.alignment = BoxContainer.ALIGNMENT_BEGIN
			_box.add_child(head)
		else:
			_box.add_child(head)
			_box.add_child(title)
		if String(view["why"]) != "" and not docked:
			_box.add_child(_text(String(view["why"]), HudKit.MUTED, 12, false))
		if bool(view.get("look_for", false)) and not docked:
			_box.add_child(_text("Look for  Grain   Fish", HudKit.TEXT, 12, false))
		if not docked:
			_box.add_child(_bar(int(view["done"]), int(view["total"])))
		var actions := HudKit.row(6)
		var id := String(view["id"])
		var marks: Array = view.get("marks", [])
		if not marks.is_empty():
			actions.add_child(_small("Show me", true, func() -> void: _game().fly_to(int(marks[0]))))
		if bool(view["choice"]):
			for path: String in ["grow", "battle"]:
				var adds := SocialGuide.STEPS.filter(func(step: Array) -> bool: return String(step[4]) == path).size()
				actions.add_child(_small("%s +%d steps" % [SocialGuide.PATH_TITLES[path], adds], path == "grow", guide.choose.bind(path)))
		elif bool(view["finish"]):
			actions.add_child(_small("Finish", true, guide.skip.bind(id)))
		else:
			actions.add_child(_small("Skip", false, guide.skip.bind(id)))
		var gap := Control.new()
		gap.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		actions.add_child(gap)
		var skip_all := _small("Skip guide", false, Callable(), true)
		skip_all.pressed.connect(_skip_guide.bind(skip_all))
		actions.add_child(skip_all)
		_box.add_child(actions)
	elif kind == "complete":
		_box.add_child(HudKit.label("Guide complete", HudKit.body_font, 11, Color("9fe0b0")))
		_box.add_child(_text("✓ You know the basics", HudKit.TEXT, 13, true))
		_box.add_child(_text("Every step done. Restart the guide from Settings.", HudKit.MUTED, 12, false))
		_box.add_child(_bar(int(view["total"]), int(view["total"])))
		var ends := HudKit.row(6)
		ends.add_child(_small("Close", true, guide.close_complete))
		if guide.other_path() != "":
			ends.add_child(_small("Try %s" % SocialGuide.PATH_TITLES[guide.other_path()], false, guide.start_path.bind(guide.other_path())))
		_box.add_child(ends)
	_tip.visible = _tip_open != ""
	_clear(_tip_box)
	if _tip_open != "":
		var tip := guide.tip(_tip_open)
		var top := HudKit.row(6)
		var title := _text(String(tip.get("title", "")), HudKit.GOLD, 15, true)
		top.add_child(title)
		var close := Button.new()
		close.text = "×"
		close.flat = true
		close.focus_mode = Control.FOCUS_NONE
		close.tooltip_text = "Dismiss"
		close.pressed.connect(_dismiss)
		top.add_child(close)
		_tip_box.add_child(top)
		_tip_box.add_child(_text(String(tip.get("body", "")), HudKit.TEXT, 13, false))
		_mute = CheckBox.new()
		_mute.text = "Don't show tips"
		_mute.focus_mode = Control.FOCUS_NONE
		_mute.add_theme_font_override("font", HudKit.body_font)
		_mute.add_theme_font_size_override("font_size", 12)
		_mute.add_theme_color_override("font_color", HudKit.MUTED)
		_tip_box.add_child(_mute)
		_tip_box.add_child(_small("Got it", true, _dismiss))


func _dismiss() -> void:
	state.guide.dismiss_tip(_tip_open, _mute != null and _mute.button_pressed)
	_tip_open = ""
	_key = ""


func _text(text: String, color: Color, size: int, strong: bool) -> Label:
	var label := HudKit.label(text, HudKit.body_font if strong else HudKit.body_regular_font, size, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return label


func _bar(done: int, total: int) -> Control:
	var line := HudKit.row(8)
	var bar := ProgressBar.new()
	bar.show_percentage = false
	bar.max_value = maxi(total, 1)
	bar.value = done
	bar.custom_minimum_size = Vector2(0, 4)
	bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bar.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	bar.add_theme_stylebox_override("background", HudKit.box(Color(1, 1, 1, 0.12), Color.TRANSPARENT, 2, 0))
	bar.add_theme_stylebox_override("fill", HudKit.box(Color("7fd69a"), Color.TRANSPARENT, 2, 0))
	line.add_child(bar)
	line.add_child(HudKit.mono("%d/%d" % [done, total], HudKit.MUTED, 10))
	return line


## The guide's spot, as the web client's tutorial-guide-card.ts and
## client-hud-v2-compact.css place #tutorial-guide-root: on a desktop 16px in
## from the left (or right) edge with its foot 190px above the bottom; on a
## phone 44px under the top bar's folded tracker, 6px in from the safe edge,
## and on the right edge dropped below the Victory Race column.
func _place() -> void:
	var view := get_viewport_rect().size
	var hud := _hud()
	var phone := view.x <= HudScreens.PHONE_WIDTH
	var width := minf(250.0, view.x - 20.0) if view.x <= 520.0 else minf(270.0, view.x - 32.0)
	_card.custom_minimum_size = Vector2(width, 0)
	_card.reset_size()
	_launcher.reset_size()
	if _docked():
		# Raised over a screen or panel on a phone held upright: a strip above the tab bar (client-hud-v2-compact-overlays.css).
		var inset := hud._insets()
		var strip := Vector2(view.x - inset.position.x - inset.size.x - 12.0 if phone else minf(560.0, view.x - 40.0), 80.0)
		_card.custom_minimum_size = Vector2(strip.x, 0)
		_card.reset_size()
		strip.y = maxf(strip.y, _card.get_combined_minimum_size().y)
		_card.size = strip
		_card.position = Vector2(inset.position.x + 6.0, view.y - hud.nav_inset() - 4.0 - strip.y) if phone else Vector2((view.x - strip.x) * 0.5, view.y - 4.0 - strip.y).floor()
		_launcher.position = _card.position
		return
	var shown: Control = _card if _card.visible else _launcher
	var box := shown.get_combined_minimum_size().max(shown.size)
	var at := _spot_for(view, hud, phone, box, _on_end)
	_card.position = at
	_launcher.position = at
	var tip_width := minf(320.0, view.x - 32.0)
	_tip.custom_minimum_size = Vector2(tip_width, 0)
	_tip.reset_size()
	_tip.position = ((view - Vector2(tip_width, _tip.get_combined_minimum_size().y)) * 0.5).floor()


## Top-left corner of a card of `box` size on the start (left) or end (right) edge.
func _spot_for(view: Vector2, hud: Hud, phone: bool, box: Vector2, on_end: bool) -> Vector2:
	if not phone or hud == null:
		var x := view.x - 16.0 - box.x if on_end else 16.0
		return Vector2(x, _desktop_foot(view, hud, Rect2(x, view.y - 190.0 - box.y, box.x, box.y)) - box.y)
	var inset := hud._insets()
	var top := hud.safe_top() + 4.0 + 46.0 + 6.0 + 44.0  # --v2c-top + 44px
	if not on_end:
		return Vector2(inset.position.x + 6.0, top)
	return Vector2(view.x - inset.size.x - 6.0 - box.x, top + _end_drop(hud, top))


## The card's foot on a desktop: 190px up, raised to clear the lens button
## and the minimap where they sit under it (the walked web client keeps the
## card's foot just above its lens button, about 270px up).
func _desktop_foot(view: Vector2, hud: Hud, card: Rect2) -> float:
	var foot := view.y - 190.0
	if hud == null:
		return foot
	var lens := HudLens.of(hud)
	for control: Variant in [hud._minimap_frame, lens._button if lens != null else null]:
		if control is Control and (control as Control).is_visible_in_tree():
			var rect := (control as Control).get_global_rect()
			if rect.size != Vector2.ZERO and rect.intersects(card):
				foot = minf(foot, rect.position.y - 8.0)
	return foot


## How far the right-edge card drops to clear the Victory Race column (guideEndSideDrop).
func _end_drop(hud: Hud, top: float) -> float:
	var column: Control = hud._right_column
	if not column.is_visible_in_tree() or column.size == Vector2.ZERO:
		return 0.0
	return maxf(0.0, ceilf(column.get_global_rect().end.y + 8.0 - top))


## Where a Show button just moved the map to: the card keeps off it too.
func _watch_shown_spot() -> void:
	var game := _game()
	var world: WorldData = state.session.world
	if game == null or world == null or game.orders == null or game.orders.rig == null:
		return
	var goal: Vector3 = game.orders.rig._goal_focus
	_shown_at = _shown_spot.at(Vector2(fposmod(goal.x, world.width), fposmod(goal.z, world.height)), Vector2(world.width, world.height))


## Moves the card to the other edge when its own covers more of the marked
## tiles or the notifications than the other would (guideCardOnEndSide).
func _choose_side() -> void:
	var view := get_viewport_rect().size
	var hud := _hud()
	var shown: Control = _card if _card.visible else _launcher
	if hud == null or not shown.visible or _raised():
		return
	var avoid: Array[Rect2] = []
	var world: WorldData = state.session.world
	var marks := _marks if _shown_at == GuideShownSpot.NOWHERE or world == null else _marks + [world.index_of(int(_shown_at.x), int(_shown_at.y))]
	for index: Variant in marks:
		var at := _spot(int(index), 0.2)
		if at.x >= 0.0:
			avoid.append(Rect2(at - Vector2(28, 28), Vector2(56, 56)))
	for control: Control in [hud._tracker, hud._tracker_line, hud._right_column, hud._toast, _tip]:
		if control.is_visible_in_tree() and control.size != Vector2.ZERO:
			avoid.append(control.get_global_rect())
	for node: Node in get_tree().get_nodes_in_group(AVOID_GROUP):
		var control := node as Control
		if control != null and control.is_visible_in_tree() and control.size != Vector2.ZERO:
			avoid.append(control.get_global_rect())
	var phone := view.x <= HudScreens.PHONE_WIDTH
	var here := Rect2(_spot_for(view, hud, phone, shown.size, _on_end), shown.size)
	var there := Rect2(_spot_for(view, hud, phone, shown.size, not _on_end), shown.size)
	var hits_here := _hits(here, avoid)
	if hits_here > 0 and _hits(there, avoid) < hits_here:
		_on_end = not _on_end
		_place()


static func _hits(rect: Rect2, avoid: Array[Rect2]) -> int:
	return avoid.filter(func(other: Rect2) -> bool: return rect.intersects(other)).size()


## A screen or side panel is open: the web client lifts the card over it (tg-raised).
func _raised() -> bool:
	return state.screens != null and bool(state.screens.call("is_open"))


## How much the screen host shortens `screen` while the docked strip is up
## (client-hud-v2-compact-overlays.css: .v2s-body and #side-panel end above it).
static func screen_cut(screen: String) -> float:
	if live == null or not is_instance_valid(live) or not (screen in ["Manifest", "Diplomacy", "Deal", "Messages", "Manpower", "Charges"]):
		return 0.0
	return DOCK_CUT if live._docked() and live._card.visible and not live._stepped_aside() else 0.0


## Raised on a phone held upright, or over the House Charges cards on a desktop (where it lay on the first card):
## the card docks at the foot.
func _docked() -> bool:
	var view := get_viewport_rect().size
	if _raised() and view.x > HudScreens.PHONE_WIDTH:
		return String(state.screens.get("_name")) == "Charges"
	return _raised() and view.x <= HudScreens.PHONE_WIDTH and view.y > view.x


## When the web client hides the guide (client-hud-v2-compact.css): on a
## phone, behind every full screen but Manifest and Diplomacy, behind a side
## panel unless it is Manpower (or the Charges cards on their step), behind the tile sheet and the unfolded
## tracker. On a desktop it stays, raised over screens and panels.
func _stepped_aside() -> bool:
	var hud := _hud()
	if hud == null:
		return false
	var screens: HudScreens = state.screens
	# The web hides it on the profile screens at every size.
	if screens != null and screens._current != null and screens._name in ["Profile", "Player"]:
		return true
	if get_viewport_rect().size.x > HudScreens.PHONE_WIDTH:
		return false
	if _raised():
		if screens._current is HudPanelDock:
			return screens._name != "Manpower"
		if screens._name == "Charges":  # only while the guide is about the cards, and upright (no room for the strip on its side)
			var view := get_viewport_rect().size
			return view.x >= view.y or String(state.guide.view().get("id", "")) != SocialGuide.CHARGES_ID
		return not (hud._screen in ["manifest", "diplomacy"])
	return hud._tile.visible or hud._tracker.is_visible_in_tree()


func _hud() -> Hud:
	return state.screens.call("_hud") as Hud if state.screens != null else null


func _game() -> LiveGame:
	return state.screens.get("game") as LiveGame


## Where a tile sits on screen; (-1, -1) when it is behind the camera.
func _spot(index: int, lift: float) -> Vector2:
	var game := _game()
	if game == null or game.orders == null or game.orders.rig == null or index < 0:
		return Vector2(-1, -1)
	var at: Vector3 = game.orders.map.ground(index, lift)
	var camera := game.orders.rig.camera
	return Vector2(-1, -1) if camera.is_position_behind(at) else camera.unproject_position(at)


## The guide's marks (a pulsing ring on each marked tile) and the tip pins ("!").
func _draw() -> void:
	if _raised():
		return  # marks and pins are on the map, under any screen or panel
	var pulse := fmod(Time.get_ticks_msec() / 1100.0, 1.0)
	for index: Variant in _marks:
		var at := _spot(int(index), 0.2)
		if at.x < 0.0:
			continue
		draw_arc(at, 14.0, 0.0, TAU, 32, Color("ffd76a"), 2.5, true)
		draw_arc(at, 14.0 + 16.0 * pulse, 0.0, TAU, 32, Color(1.0, 0.84, 0.42, 1.0 - pulse), 2.0, true)
	for id: String in state.guide.tips:
		var at := _spot(state.guide.tip_tile(id), 0.9)
		if at.x < 0.0 or id == _tip_open:
			continue
		draw_circle(at, 11.0, Color("1c140c"))
		draw_circle(at, 9.5, Color("e8b84c"))
		draw_string(HudKit.title_font, at + Vector2(-3.0, 5.0), "!", HORIZONTAL_ALIGNMENT_LEFT, -1, 14, Color("1c140c"))


## A tap on a pin opens its tip card.
func _input(event: InputEvent) -> void:
	if not visible or _raised() or not (event is InputEventMouseButton) or not event.pressed or event.button_index != MOUSE_BUTTON_LEFT or _tip_open != "":
		return
	for id: String in state.guide.tips:
		var at := _spot(state.guide.tip_tile(id), 0.9)
		if at.x >= 0.0 and at.distance_to(event.position) <= 14.0:
			_tip_open = id
			_key = ""
			get_viewport().set_input_as_handled()
			return
