class_name FlowAfc
extends FlowDialog
## House recovery after the last AFC is lost (client-afc-recovery/client-afc-recovery.ts
## and .css, HUD-v2 colours): the "AFC offline" pill, the inbound countdown,
## and the card that offers a replacement landing, fighting on, or withdrawing
## to redeploy. State is the server's `afcRecovery` on the player.

const COST := 20
const WARNING := Color("e0a845")
const DANGER := Color("d06a5a")

var _pill: Button
var _inbound: PanelContainer
var _inbound_label: Label
var _dismissed_key := ""
var _rendered := ""
var _confirming := false
const NO_SITE := "No clear landing site is visible. Scout or clear owned land, or withdraw and redeploy."
const SITE_CHECK_MS := 1000
var _note := ""
## No site can take the landing: said before the button is pressed (recoverySiteKnown).
var _no_site := false
var _site_checked := -SITE_CHECK_MS


func _frame() -> void:
	modal.max_width = 520.0
	modal.margins = [16.0, 12.0]
	var style := FlowKit.box(Color("0f0d0a"), FlowKit.EDGE, 0, 1)
	style.shadow_color = Color(0, 0, 0, 0.5)
	style.shadow_size = 14
	style.shadow_offset = Vector2(0, 10)
	modal.build(style, Color(12 / 255.0, 9 / 255.0, 6 / 255.0, 0.76), 0)
	_pill = Button.new()
	_pill.focus_mode = Control.FOCUS_NONE
	_pill.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	_pill.custom_minimum_size.y = 36
	for state: String in ["normal", "hover", "pressed"]:
		_pill.add_theme_stylebox_override(state, FlowKit.box(Color("0f0d0a"), FlowKit.EDGE if state == "normal" else FlowKit.GOLD, 0, 1, 12, 8))
	var words := FlowKit.row(10)
	words.mouse_filter = Control.MOUSE_FILTER_IGNORE
	words.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	words.alignment = BoxContainer.ALIGNMENT_CENTER
	words.add_child(FlowKit.text("AFC offline", FlowKit.cinzel, 13, FlowKit.TEXT, 0.06))
	words.add_child(FlowKit.text("Requires %d coin" % COST, FlowKit.cinzel, 13, FlowKit.TEXT, 0.06))
	_pill.add_child(words)
	_pill.pressed.connect(func() -> void:
		_confirming = false
		_note = ""
		_rendered = ""
		_show())
	_pill.visible = false
	_inbound_label = FlowKit.text("", FlowKit.spectral_600, 13, FlowKit.TEXT)
	_inbound = FlowKit.panel(FlowKit.box(Color("0f0d0a"), FlowKit.EDGE, 0, 1, 16, 10))
	_inbound.add_child(_inbound_label)
	_inbound.visible = false


func add_pill(to: Node) -> void:
	to.add_child(_pill)
	to.add_child(_inbound)
	flow.block(_pill)


func recovery() -> Dictionary:
	var value: Variant = session.player.get("afcRecovery")
	return value if value is Dictionary else {}


func gold() -> float:
	return float(session.player.get("gold", 0))


## Shown while a replacement is owed and the House still stands.
func required() -> bool:
	return recovery().has("requiredSince") and recovery()["requiredSince"] != null and flow.link.state == "initialized" and not flow.lobby.needs_join and not flow.fallen.landless()


func _state_key() -> String:
	return "%s:%s" % [recovery().get("requiredSince"), recovery().get("cancellation", "")]


func _dismiss() -> void:
	_dismissed_key = _state_key()
	close_dialog()


func close_dialog() -> void:
	_dismissed_key = _state_key()
	super.close_dialog()


func _process(_delta: float) -> void:
	var owed := required()
	var pending: Variant = recovery().get("pending")
	var view := get_viewport_rect().size
	var phone := view.x <= FlowKit.PHONE_WIDTH
	var covered := flow.settings.open or not flow.hud.visible
	# As client-afc-recovery.css and client-hud-v2(-compact).css place the
	# pill: hidden under a full screen (hud-v2-screen-open), and on phones
	# while the tile panel is open; on desktop it keeps its spot 24px above
	# the bottom, drawn over the tile panel (z-index 45 over 39).
	var screen_open: bool = flow.game.screens != null and flow.game.screens.get("_current") != null
	covered = covered or screen_open or (phone and int(flow.host.get("selected")) >= 0)
	_inbound.visible = owed and pending is Dictionary and not covered
	_pill.visible = owed and not (pending is Dictionary) and not is_open and not covered
	if not owed or pending is Dictionary:
		if is_open:
			super.close_dialog()
	elif not is_open and _state_key() != _dismissed_key:
		# A new loss, or a new reason the last landing was called off, reopens the card.
		_confirming = false
		_note = ""
		_rendered = ""
		_show()
	if _inbound.visible:
		var left := maxi(0, ceili((float(pending.get("arrivesAt", 0)) - session.now_ms()) / 1000.0))
		_inbound_label.text = "AFC inbound · %ds · (%d, %d)" % [left, int(pending.get("x", 0)), int(pending.get("y", 0))]
		_inbound.reset_size()
		_place(_inbound, view, phone)
	if _pill.visible:
		var words := _pill.get_child(0) as HBoxContainer
		(words.get_child(1) as Label).add_theme_color_override("font_color", Color("e8907f") if gold() < COST else FlowKit.TEXT)
		_pill.custom_minimum_size.x = words.get_combined_minimum_size().x + 26
		_pill.reset_size()
		_place(_pill, view, phone)
	if is_open:
		if Time.get_ticks_msec() - _site_checked >= SITE_CHECK_MS:
			_site_checked = Time.get_ticks_msec()
			var place: Variant = _landing_bar()
			_no_site = place != null and place.has_method("recovery_site") and int(place.call("recovery_site")) < 0
		var key := "%s|%s|%s|%s|%s|%s|%s" % [_no_site, _state_key(), _loss(), gold() >= COST, _confirming, _note, view.x <= 480.0]
		if key != _rendered:
			_rendered = key
			_render(view.x <= 480.0)


func _place(node: Control, view: Vector2, phone: bool) -> void:
	if phone:
		node.position = Vector2(12, view.y - 58 - 104 - node.size.y)
	else:
		node.position = Vector2((view.x - node.size.x) * 0.5, view.y - 24 - node.size.y).floor()


## "Captured by House Kara · (10, 10)": what happened and where, no advice; ""
## for a loss saved without a place (lossLine, client-afc-recovery.ts).
static func loss_line(lost: Variant, captor: String) -> String:
	if not (lost is Dictionary) or not lost.has("x") or not lost.has("y"):
		return ""
	var what := "Destroyed"
	if String(lost.get("captorId", "")) != "":
		what = "Captured by %s" % captor if captor != "" else "Captured"
	return "%s · (%d, %d)" % [what, int(lost["x"]), int(lost["y"])]


func _loss() -> String:
	var lost: Variant = recovery().get("lostAt")
	var id := String(lost.get("captorId", "")) if lost is Dictionary else ""
	return loss_line(lost, FlowFallen.known_name(id, flow.name_of(id)) if id != "" else "")


func _show_loss() -> void:
	var lost: Variant = recovery().get("lostAt")
	if lost is Dictionary and session.world != null:
		_dismiss()
		flow.game.fly_to(session.world.index_of(int(lost["x"]), int(lost["y"])))


func _button(label: String, kind: String, on_press: Callable) -> Button:
	var button := FlowKit.lobby_button(label, kind == "primary", on_press)
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	button.add_theme_font_size_override("font_size", 13)
	button.add_theme_font_override("font", FlowKit.spaced(FlowKit.cinzel, 0.06, 13))
	button.custom_minimum_size.y = 44
	button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	if kind in ["ghost", "danger"]:
		var edge := FlowKit.LINE if kind == "ghost" else DANGER
		for state: String in ["normal", "hover", "pressed"]:
			button.add_theme_stylebox_override(state, FlowKit.box(FlowKit.WELL, edge if state == "normal" or kind == "danger" else FlowKit.GOLD, 0, 1, 12, 10))
		for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
			button.add_theme_color_override(key, FlowKit.PARCH_MUTED if kind == "ghost" else Color("e8907f"))
	return button


func _render(narrow: bool) -> void:
	var side := 16 if narrow else 24
	var body := modal.body
	FlowKit.clear(body)
	FlowKit.clear(modal.footer)
	var head := FlowKit.column(8)
	head.add_child(FlowKit.text("House recovery · Fabrication offline", FlowKit.spaced(FlowKit.mono_bold, 0.08, 11), 11, FlowKit.MUTED, 0.0, true))
	head.add_child(FlowKit.wrap(FlowKit.text("Your last AFC has been lost", FlowKit.cinzel, 20 if narrow else 22, FlowKit.GOLD_HI)))
	var loss := _loss()
	if loss != "":
		head.add_child(FlowKit.wrap(FlowKit.text(loss, FlowKit.spectral_600, 15, FlowKit.TEXT)))
		head.add_child(_button("Show on map", "ghost", _show_loss))
	var head_box := FlowKit.panel(FlowKit.box(Color.TRANSPARENT, FlowKit.LINE, 0, 0, side, 0))
	var head_style := head_box.get_theme_stylebox("panel") as StyleBoxFlat
	head_style.border_width_bottom = 1
	head_style.content_margin_top = 16 if narrow else 20
	head_style.content_margin_bottom = 16
	head_box.add_child(head)
	body.add_child(head_box)
	var text := FlowKit.column(12)
	text.add_child(FlowKit.wrap(FlowKit.text("Call down a new AFC to continue construction.", FlowKit.spectral_600, 15, FlowKit.TEXT)))
	text.add_child(FlowKit.wrap(FlowKit.text("Until it lands, your AFC provides no coin or manpower. Your surviving forces and other holdings remain operational.", FlowKit.spectral, 15, FlowKit.MUTED)))
	var called_off := String(recovery().get("cancellation", "")) if recovery().get("cancellation") is String else ""
	if called_off != "":
		text.add_child(FlowKit.wrap(FlowKit.text(called_off, FlowKit.spectral, 15, FlowKit.MUTED)))
	var quote := FlowKit.panel(FlowKit.box(FlowKit.WELL, FlowKit.LINE, 4, 1))
	var cells := FlowKit.row(0)
	quote.add_child(cells)
	for entry: Array in [["Replacement cost", "%d coin" % COST], ["Delivery time", "60 seconds"]]:
		var cell := FlowKit.column(4)
		cell.add_child(FlowKit.text(entry[0], FlowKit.mono, 11, FlowKit.MUTED))
		cell.add_child(FlowKit.text(entry[1], FlowKit.mono_bold, 16, FlowKit.GOLD_HI))
		var holder := FlowKit.panel(FlowKit.box(Color.TRANSPARENT, FlowKit.LINE, 0, 0, 12 if narrow else 16, 12))
		(holder.get_theme_stylebox("panel") as StyleBoxFlat).border_width_left = 1 if cells.get_child_count() > 0 else 0
		holder.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		holder.add_child(cell)
		cells.add_child(holder)
	text.add_child(FlowKit.pad(quote, 0, 4, 0, 0))
	if gold() < COST:
		text.add_child(FlowKit.wrap(FlowKit.text("Requires %d coin. Earn income from surviving holdings, continue fighting, or withdraw and redeploy." % COST, FlowKit.spectral, 15, WARNING)))
	if _no_site:
		text.add_child(FlowKit.wrap(FlowKit.text(NO_SITE, FlowKit.spectral, 15, WARNING)))
	elif _note != "":
		text.add_child(FlowKit.wrap(FlowKit.text(_note, FlowKit.spectral, 15, WARNING)))
	body.add_child(FlowKit.pad(text, side, 16, side, 16))
	var foot := FlowKit.column(8)
	var choose := _button("Choose landing site", "primary", _choose)
	choose.disabled = gold() < COST or _no_site
	choose.modulate.a = 0.4 if choose.disabled else 1.0
	foot.add_child(choose)
	var pair := FlowKit.row(8)
	pair.add_child(_button("Continue fighting", "ghost", _dismiss))
	pair.add_child(_button("Withdraw and redeploy", "ghost", func() -> void: _confirming = true))
	foot.add_child(pair)
	if _confirming:
		var rule := ColorRect.new()
		rule.color = FlowKit.LINE
		rule.custom_minimum_size.y = 1
		foot.add_child(FlowKit.pad(rule, 0, 8, 0, 8))
		foot.add_child(FlowKit.wrap(FlowKit.text("Withdraw from all your territory, leaving buildings behind. Your treasury and fielded manpower reset to the opening package. House knowledge is retained. You receive a fresh landing elsewhere.", FlowKit.spectral, 15, FlowKit.MUTED)))
		foot.add_child(_button("Confirm withdrawal and redeploy", "danger", func() -> void:
			session.send("WITHDRAW_AND_REDEPLOY")
			_dismiss()))
	var foot_box := FlowKit.panel(FlowKit.box(Color.TRANSPARENT, FlowKit.LINE, 0, 0, side, 0))
	var foot_style := foot_box.get_theme_stylebox("panel") as StyleBoxFlat
	foot_style.border_width_top = 1
	foot_style.content_margin_top = 12 if narrow else 16
	foot_style.content_margin_bottom = 16 if narrow else 20
	foot_box.add_child(foot)
	modal.footer.add_child(foot_box)


## The landing placement bar, or null before the orders are up.
func _landing_bar() -> Object:
	var select: Variant = flow.game.orders.get("select")
	var place: Variant = select.get("place") if select is Object and select != null else null
	return place if place is Object else null


## Hands over to the landing placement bar (OrdersPlace.begin_recovery).
func _choose() -> void:
	var place: Variant = _landing_bar()
	if place != null and place.has_method("begin_recovery"):
		if place.call("begin_recovery"):
			_dismiss()
		else:
			_note = NO_SITE
		return
	_dismiss()
	flow.toast("Call down AFC · %d coin · choose a tile, then confirm" % COST)
