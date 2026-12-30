class_name HudScreenCharges
extends HudScreenBase
## House Charges (client-house-charges-panel.ts and -deck-motion.css): the
## sealed charges as a deck of cards. Desktop: a dimmed map under a hand of
## cards centred in a 1040 px column with the title, "?" and Close above, the
## top bar hidden. Phone: the side-panel sheet between the top bar and the tab
## bar. While the keep choice is open a card's button ticks it; an unsaved swap
## shows the Keep popover ("Keep 2 of 7, until ...", a hint and "Keep these 2"),
## and a saved one the "Charges kept. Find them in your profile." tip. Show on
## map focuses a charge (marks by ChargeMarks) and closes the screen.

const HELP := [
	"Hold your kept charges when the winner is crowned to bank Domain score.",
	"Your House sends you sealed charges. Keep %d of them: to swap, tap Kept on one card to set it aside, then Tap to keep on another. Nobody else can see your charges until the winner is crowned.",
	"Each kept charge you still hold then earns its charge card and banks Domain score by difficulty: +1 for each ◆, so +1 to +4. Domain score is your House's standing in the galaxy, in the Court's race for Emperor and in your Senate vote.",
	"◆ is difficulty: how much land the charge needs garrisoned, how far it is from your landing, whether it is over the sea, and how many rival Houses land near it. Harder charges are rarer and pay more.",
]
const POPOVER_TEXT := Color(0.839, 0.886, 0.941, 0.82)
const COLUMN_MIN := 240.0
const PANEL_WIDTH := 1040.0

var _state: ChargeState
var _help_open := false
var _wired := false
var _scroll: ScrollContainer
var _scroll_at := 0


func title() -> String:
	return "House Charges"


func bare() -> bool:
	return true


func fills() -> bool:
	return true


func max_width() -> float:
	return 0.0


func listens() -> Array:
	return []


## The desktop hand hides the top HUD (the web covers it); a phone keeps the bar and tabs.
func chrome() -> int:
	return 0 if host.is_phone() else Hud.CHROME_NO_NAV | Hud.CHROME_HIDE


func opened() -> void:
	_state = ChargeState.of(session)
	_state.game = game
	_scroll_at = 0
	_help_open = false
	if not _wired:
		_wired = true
		_state.changed.connect(func() -> void: host.refresh())
	ChargeMotion.begin(_state.unhandled())  # a first deal draws slower than a later opening
	_state.mark_handled()
	_state.note_opened()
	_state.request_callout()


func build(body: VBoxContainer) -> void:
	var view := host.get_viewport_rect().size
	var phone := host.is_phone()
	var root := Control.new()
	root.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	root.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	body.add_child(root)
	var hud := host.get_parent() as Hud
	var width := minf(PANEL_WIDTH, view.x - 40.0)
	var area := HudPanelDock.area(view, true, hud) if phone else Rect2((view.x - width) * 0.5, 0.0, width, view.y)
	if not phone:
		var dim := ColorRect.new()
		dim.color = Color(0.016, 0.012, 0.008, 0.62)
		dim.set_anchors_preset(Control.PRESET_FULL_RECT)
		dim.mouse_filter = Control.MOUSE_FILTER_STOP
		root.add_child(dim)
	var cut := SocialGuideCard.screen_cut("Charges")  # the guide's foot strip
	area.size.y -= cut
	var panel := PanelContainer.new()
	panel.position = area.position
	panel.size = area.size
	panel.mouse_filter = Control.MOUSE_FILTER_STOP if phone else Control.MOUSE_FILTER_IGNORE
	var face := FlowGradientBox.make(Color8(43, 32, 21), Color8(20, 16, 10), HudPanelDock.BRASS_700, 0.0)
	if phone:
		face.angle_deg = 145.0
		face.radii = [14.0, 14.0, 0.0, 0.0]
	else:
		face.top = Color(0, 0, 0, 0)
		face.bottom = Color(0, 0, 0, 0)
		face.border = Color(0, 0, 0, 0)
	panel.add_theme_stylebox_override("panel", face)
	root.add_child(panel)
	var stack := HudKit.column(0)
	panel.add_child(stack)
	stack.add_child(_head(phone))
	_scroll = ScrollContainer.new()
	_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	HudKit.thin_scrollbar(_scroll.get_v_scroll_bar())
	_scroll.get_v_scroll_bar().value_changed.connect(func(value: float) -> void: _scroll_at = int(value))
	stack.add_child(_scroll)
	var pad := MarginContainer.new()
	pad.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	pad.size_flags_vertical = Control.SIZE_EXPAND_FILL  # the desktop hand centres in the panel
	for side: String in ["left", "right"]:
		pad.add_theme_constant_override("margin_" + side, 12 if phone else 8)
	pad.add_theme_constant_override("margin_top", 12 if phone else 18)
	pad.add_theme_constant_override("margin_bottom", 12 if phone else 24)
	_scroll.add_child(pad)
	var column := HudKit.column(12)
	column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	column.size_flags_vertical = Control.SIZE_EXPAND_FILL
	pad.add_child(column)
	if _state == null or not _state.has_payload():
		column.add_child(wrapped("Your House's sealed charges arrive once your AFC has landed.", POPOVER_TEXT, 13))
	elif _state.charges().is_empty():
		column.add_child(wrapped("Your House sent no charges for this world: nothing near your landing site qualified.", POPOVER_TEXT, 13))
	else:
		column.add_child(_deck(area.size.x - (24.0 if phone else 16.0), view.y - cut, phone))
		_popovers(root, area, phone)
	if _scroll_at > 0:
		_restore.call_deferred(_scroll_at)


func _restore(at: int) -> void:
	if is_instance_valid(_scroll):
		_scroll.scroll_vertical = at


## #side-panel-head: the title and "?" on the left, Close on the right.
func _head(phone: bool) -> Control:
	var head := MarginContainer.new()
	head.add_theme_constant_override("margin_left", 12)
	head.add_theme_constant_override("margin_right", 12)
	head.add_theme_constant_override("margin_top", 10)
	head.add_theme_constant_override("margin_bottom", 10)
	var row := HudKit.row(10)
	head.add_child(row)
	var heading := HudKit.label(title(), HudKit.title_font, 19, HudPanelDock.BRASS_100)
	HudKit.track(heading, 0.19)
	heading.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(heading)
	row.add_child(_help_button())
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(spacer)
	row.add_child(HudPanelDock.panel_button("Close", host.close, phone))
	return head


func _help_button() -> Button:
	var button := Button.new()
	button.text = "?"
	button.focus_mode = Control.FOCUS_NONE
	button.custom_minimum_size = Vector2(26, 26)
	button.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	button.add_theme_font_override("font", HudPanelDock.semibold)
	button.add_theme_font_size_override("font_size", 15)
	var open := _help_open
	for color_name in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		button.add_theme_color_override(color_name, Color("2a2014") if open else Color("f0cf82"))
	var box := HudKit.box(Color("f0cf82") if open else Color(0.165, 0.125, 0.078, 0.85), Color(0.851, 0.698, 0.361, 0.7), 0, 13)
	box.set_border_width_all(1)
	for state in ["normal", "hover", "pressed", "focus"]:
		button.add_theme_stylebox_override(state, box)
	button.pressed.connect(func() -> void:
		_help_open = not _help_open
		host.refresh())
	return button


func _deck(avail: float, view_h: float, phone: bool) -> Control:
	var deck := _state.deck()
	var choosing := _state.choosing()
	var gap := 22.0 if phone else 28.0
	var cols := 1 if phone else clampi(int(floor((avail + gap) / (COLUMN_MIN + gap))), 1, 4)
	var width := minf(520.0, avail) if phone else minf(340.0, (avail - gap * (cols - 1)) / cols)
	var height := 0.0 if phone else minf(width * 1.5, maxf(320.0, view_h - 150.0))
	var grid := GridContainer.new()
	grid.columns = cols
	grid.add_theme_constant_override("h_separation", int(gap))
	grid.add_theme_constant_override("v_separation", int(gap))
	var holder := CenterContainer.new()
	holder.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	holder.size_flags_vertical = Control.SIZE_EXPAND_FILL
	holder.add_child(grid)
	var draft := _state.current_draft()
	var motion := ChargeMotion.new()
	motion.name = "ChargeMotion"
	motion.setup(view_h, not phone)
	holder.add_child(motion)
	var index := 0
	for charge: Dictionary in deck:
		var id := String(charge["id"])
		var opts := {"width": width, "desktop": not phone, "height": height, "choosing": choosing, "ticked": id in draft}
		var card := ChargeCard.build(_state, charge, opts, func() -> void: _state.pick(id), func() -> void: _show(charge))
		grid.add_child(motion.wrap(card, index, deck.size(), width))
		index += 1
	return holder


## The popovers float over the cards: How charges work, the unsaved Keep, the saved tip.
func _popovers(root: Control, area: Rect2, phone: bool) -> void:
	var choosing := _state.choosing()
	var wanted := _state.wanted()
	var total := _state.charges().size()
	var until := ChargeText.when(float(_state.payload["choiceClosesAt"]))
	var top := area.position.y + (50.0 if phone else 44.0)
	if _help_open:
		var help := _popover(minf(640.0, area.size.x - 24.0))
		var inside := help.get_child(0) as VBoxContainer
		if choosing:
			inside.add_child(wrapped("Keeping %d of %d. You can swap until %s." % [_state.kept_ids().size(), total, until], Color("8fd18a"), 13))
		for line: String in HELP:
			inside.add_child(wrapped(line % wanted if "%d" in line else line, POPOVER_TEXT, 13))
		help.position = Vector2(area.position.x + 12.0, top)
		root.add_child(help)
	var changed := _state.draft_changed()
	var tip := _state.tip_shown()
	if not ((choosing and changed) or tip):
		return
	var pop := _popover(area.size.x - 24.0 if phone else 420.0)
	var row := HudKit.row(12)
	pop.get_child(0).add_child(row)
	if choosing and changed:
		var column := HudKit.column(2)
		column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		column.add_child(wrapped("Keep %d of %d, until %s." % [wanted, total, until], POPOVER_TEXT, 13))
		var ticked := _state.current_draft().size()
		var warn := ticked != wanted
		var hint := "Press Keep these %d to confirm your new choice." % wanted
		if ticked > wanted:
			hint = "You have %d cards kept. Tap one to set it aside: you can keep only %d." % [ticked, wanted]
		elif ticked < wanted:
			hint = "Tap %d more %s to keep %d." % [wanted - ticked, "card" if wanted - ticked == 1 else "cards", wanted]
		column.add_child(wrapped(hint, Color("f0b45c") if warn else Color("8fd18a"), 13))
		row.add_child(column)
		var save := HudPanelDock.panel_button("Keep these %d" % wanted, func() -> void: _state.save(), phone)
		save.disabled = warn
		if warn:
			save.modulate.a = 0.4
		row.add_child(save)
	else:
		var text := wrapped("Charges kept. Find them in your profile.", POPOVER_TEXT, 13)
		row.add_child(text)
		row.add_child(HudPanelDock.panel_button("Show me", func() -> void:
			_state.dismiss_tip()
			_state.request_callout()
			host.open("Profile"), phone))
		row.add_child(HudPanelDock.panel_button("×", func() -> void: _state.dismiss_tip(), phone, 18))
	pop.position = Vector2(area.position.x + 12.0 if phone else area.position.x + (area.size.x - 420.0) * 0.5, area.position.y + (50.0 if phone else 8.0))
	root.add_child(pop)


## .house-charges-popover / .house-charges-more: #2a2014, 1 px rgba(217,178,92,.6), 8 px corners.
func _popover(width: float) -> PanelContainer:
	var holder := PanelContainer.new()
	var box := FlowGradientBox.make(Color("2a2014"), Color("2a2014"), Color(0.851, 0.698, 0.361, 0.6), 8.0, 12.0, 10.0)
	box.shadow = Color(0, 0, 0, 0.6)
	box.shadow_size = 16.0
	box.shadow_offset = Vector2(0, 12)
	holder.add_theme_stylebox_override("panel", box)
	holder.custom_minimum_size.x = width
	holder.mouse_filter = Control.MOUSE_FILTER_STOP
	holder.add_child(HudKit.column(8))
	return holder


func _show(charge: Dictionary) -> void:
	_state.show_on_map(charge)
	host.close()
