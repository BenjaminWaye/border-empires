class_name TownCaptureCard
extends FullscreenCard
## "Town Captured" (client-town-capture.ts overlayHtml and its styles): the
## dusk-town hero with the town's name and "Tier · (x, y)", the ✕, "You
## captured this town.", its Civic Character, four figures (Population,
## Coin Production, Manpower Cap, Manpower Regen), the garrison warning or
## closing note, the survey clues it secured, and "Garrison now" / "Jump to
## Town". A razed settlement shows "Population Lost" and why instead.

const TIERS := {"METROPOLIS": "Monumental City", "GREAT_CITY": "Great City", "SETTLEMENT": "Settlement", "TOWN": "Town"}
## SETTLEMENT_BASE_GOLD_PER_MIN = TOWN_BASE_GOLD_PER_MIN = 2 / GOLD_RESCALE_DIVISOR.
const BASE_GOLD_PER_MIN := 2.0 / 288.0
const POP_MULT := {"CITY": 1.25, "GREAT_CITY": 1.75, "METROPOLIS": 2.1}
const OUTPUT_NOTE := "These are the town's terrain-adjusted base outputs. Support tiles and structures can improve the coin rate further."
const BASE_OUTPUT_NOTE := "These are the town's terrain-adjusted base outputs. Coin production and manpower gains begin once the town is garrisoned; support tiles and structures can then improve the coin rate further."
const NOTE := Color(230 / 255.0, 214 / 255.0, 195 / 255.0, 0.7)

var watch: TownCaptureWatch
var info := {}
var _scroll: ScrollContainer
var _body: VBoxContainer
var _pulse: CardShadow
var _pulse_on: Button


static func make(owner: TownCaptureWatch, capture: Dictionary) -> TownCaptureCard:
	var card := TownCaptureCard.new()
	card.watch = owner
	card.info = capture
	return card


static func tier_label(tier: String) -> String:
	return String(TIERS.get(tier, "City"))


## terrainPercent: "+20%", "-40%".
static func percent(value: float) -> String:
	return "%s%d%%" % ["+" if value >= 1.0 else "-", int(round(absf(value - 1.0) * 100.0))]


## toLocaleString(): thousands commas, up to three decimals.
static func locale(value: float) -> String:
	var whole := FlowKit.number(floorf(absf(value)))
	var rest := snappedf(absf(value) - floorf(absf(value)), 0.001)
	var text := whole if rest <= 0.0 else whole + ("%.3f" % rest).substr(1).rstrip("0")
	return "-" + text if value < 0.0 else text


## townTerrainModifiers: the profile's multipliers, times the coast's.
static func modifiers(profile: String, coastal: bool) -> Dictionary:
	var town: Dictionary = BuildCatalogState.data().get("town", {})
	var profiles: Dictionary = town.get("profiles", {})
	var base: Dictionary = profiles.get("DESERT" if profile == "COASTAL_DESERT" else profile, profiles.get("GRASS", {}))
	var out := {}
	var coast: Dictionary = town.get("coastal", {})
	for key: String in ["goldMultiplier", "manpowerCapacityMultiplier", "manpowerRegenerationMultiplier"]:
		out[key] = float(base.get(key, 1.0)) * (float(coast.get(key, 1.0)) if coastal or profile == "COASTAL_DESERT" else 1.0)
	return out


func _build() -> void:
	max_width = 520.0
	dim_closes = false  # the dim is a child of the overlay: a click on it is not on the overlay
	var view := get_viewport_rect().size
	var narrow := view.x <= 520.0
	var destroyed := bool(info["destroyed"])
	var tier := tier_label(String(info["tier"]))
	var strip := FullscreenCard.hero(FullscreenCardArt.TOWN_CAPTURE, 104.0 if view.y <= 720.0 else (140.0 if narrow else 168.0), "Settlement Razed by You" if destroyed else "Town Captured")
	var title := shadowed(text(String(info["name"]) if String(info["name"]) != "" else tier, 20 if narrow else 24, INK, 800), 0.7)
	title.clip_text = true
	title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	pin_bottom(strip, title, 30)
	pin_bottom(strip, shadowed(text("%s · (%d, %d)" % [tier, int(info["x"]), int(info["y"])], 12.5, META, 600), 0.7), 12)
	column.add_child(strip)
	_body = VBoxContainer.new()
	_body.add_theme_constant_override("separation", 14)
	_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_body.add_child(wrapped("You captured this tile. Your attack leveled the settlement." if destroyed else "You captured this town.", 14, BODY, 400, 1.3))
	# Read live: the card may show long after the capture.
	var garrison: Dictionary = {} if destroyed else watch.garrison_status(int(info["index"]))
	if destroyed:
		_body.add_child(_stats([["Population Lost", _figure(info["population"], info["max"]), ""]], narrow, 1))
		_body.add_child(wrapped("This settlement was leveled in the attack — its population dispersed rather than joining your empire. The tile is now yours to resettle.", 12.5, NOTE))
	else:
		_body.add_child(_character())
		_body.add_child(_stats(_figures(), narrow, 2 if narrow else 4))
		_body.add_child(_garrison_note(garrison))
		var reports: Array = info.get("survey", [])
		if not reports.is_empty():
			_body.add_child(_survey(reports))
	_scroll = ScrollContainer.new()
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_scroll.add_child(padded(_body, 16 if narrow else 22, 14 if narrow else 18, 16 if narrow else 22, 12 if narrow else 14))
	_body.get_parent().size_flags_horizontal = Control.SIZE_EXPAND_FILL
	column.add_child(_scroll)
	column.add_child(_footer(garrison, narrow))
	add_close()


func _process(delta: float) -> void:
	var view := get_viewport_rect().size
	var fixed := 2.0
	for child: Node in column.get_children():
		if child != _scroll:
			fixed += (child as Control).get_combined_minimum_size().y
	var want := (_body.get_parent() as Control).get_combined_minimum_size().y
	_scroll.custom_minimum_size.y = minf(want, maxf(0.0, view.y - pad * 2.0 - fixed))
	super._process(delta)
	if _pulse != null:
		# townCaptureGarrisonPulse, 1.8 s ease-in-out per half: box-shadow
		# 0 0 0 0 rgba(240,176,79,.45) → 0 0 0 6px transparent → back.
		var t := fmod(entrance_age() / 1800.0, 1.0)
		var wave := CardEase.ease_in_out(t * 2.0 if t < 0.5 else 2.0 - t * 2.0)
		_pulse.spread = 6.0 * wave
		_pulse.tint = Color(240 / 255.0, 176 / 255.0, 79 / 255.0, 0.45 * (1.0 - wave))
		_pulse.fit(Rect2(Vector2.ZERO, _pulse_on.size))


func _figure(value: Variant, of: Variant) -> String:
	return "%s[font_size=11][color=#f0e0c899]/%s[/color][/font_size]" % [FlowKit.number(roundf(float(value))), FlowKit.number(roundf(float(of)))]


## [label, value bbcode, detail] for the four figures.
func _figures() -> Array:
	var tier := String(info["tier"])
	var terrain := modifiers(String(info["profile"]), bool(info["coastal"]))
	var manpower := HudScreenTownText.manpower(tier, String(info["profile"]), bool(info["coastal"]))
	var owned := int(info["owned_towns"])
	var weight := 1.0 if owned < 5 else (0.5 if owned < 15 else 0.2)
	var regen := float(manpower.get("regenPerMinute", 0.0)) * weight
	var standard := BASE_GOLD_PER_MIN * (1.0 if tier == "SETTLEMENT" else float(POP_MULT.get(tier, 1.0)))
	var gold := standard * float(terrain["goldMultiplier"])
	var green := "[color=#a9e8a0]%s[/color]"
	var suffix := "[font_size=11][color=#f0e0c899]%s[/color][/font_size]"
	return [
		["Population", _figure(info["population"], info["max"]), ""],
		["Coin Production", green % ("+%.1f" % (gold * 1440.0) + suffix % "/day"), "%.1f standard base · %s terrain" % [standard * 1440.0, percent(terrain["goldMultiplier"])]],
		["Manpower Cap", green % ("+" + locale(float(manpower.get("cap", 0.0)))), "%s terrain" % percent(terrain["manpowerCapacityMultiplier"])],
		["Manpower Regen", green % ("+%d" % int(round(HudScreenTownText.per_batch(regen))) + suffix % " per batch"), "%s terrain" % percent(terrain["manpowerRegenerationMultiplier"])],
	]


func _character() -> Control:
	var terrain := modifiers(String(info["profile"]), bool(info["coastal"]))
	var style := FlowGradientBox.make(Color(30 / 255.0, 61 / 255.0, 67 / 255.0, 0.5), Color(81 / 255.0, 48 / 255.0, 22 / 255.0, 0.35), Color(125 / 255.0, 191 / 255.0, 204 / 255.0, 0.32), 12, 13, 11)
	style.angle_deg = 135.0
	var box := PanelContainer.new()
	box.add_theme_stylebox_override("panel", style)
	var stack := VBoxContainer.new()
	stack.add_theme_constant_override("separation", 3)
	stack.add_child(text("Civic Character", 10, Color("98d8df"), 800, 0.12, true))
	stack.add_child(text(HudScreenTownText.character(String(info["profile"]), bool(info["coastal"])), 16, Color("fff0cc"), 800))
	stack.add_child(wrapped("%s coin · %s manpower capacity · %s manpower regeneration" % [percent(terrain["goldMultiplier"]), percent(terrain["manpowerCapacityMultiplier"]), percent(terrain["manpowerRegenerationMultiplier"])], 11.5, Color(224 / 255.0, 237 / 255.0, 225 / 255.0, 0.74), 400, 1.3))
	box.add_child(stack)
	return box


func _stats(rows: Array, narrow: bool, columns: int) -> GridContainer:
	var grid := GridContainer.new()
	grid.columns = columns
	grid.add_theme_constant_override("h_separation", 8 if narrow else 10)
	grid.add_theme_constant_override("v_separation", 8 if narrow else 10)
	for row: Array in rows:
		var cell := PanelContainer.new()
		cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		cell.add_theme_stylebox_override("panel", FlowKit.box(Color(1.0, 214 / 255.0, 148 / 255.0, 0.06), Color(230 / 255.0, 178 / 255.0, 106 / 255.0, 0.2), 12, 1, 8 if narrow else 12, 8 if narrow else 10))
		var stack := VBoxContainer.new()
		stack.add_theme_constant_override("separation", 4)
		stack.add_child(_unbroken(FlowKit.wrap(text(row[0], 10.5, Color(230 / 255.0, 200 / 255.0, 160 / 255.0, 0.72), 700, 0.06, true))))
		var value := RichTextLabel.new()
		value.bbcode_enabled = true
		value.fit_content = true
		value.scroll_active = false
		value.autowrap_mode = TextServer.AUTOWRAP_OFF
		value.mouse_filter = Control.MOUSE_FILTER_IGNORE
		value.add_theme_font_override("normal_font", font(800))
		value.add_theme_font_size_override("normal_font_size", 14 if narrow else 16)
		value.add_theme_color_override("default_color", INK)
		value.text = row[1]
		stack.add_child(value)
		if String(row[2]) != "":
			stack.add_child(_unbroken(wrapped(row[2], 10.5, Color(230 / 255.0, 214 / 255.0, 195 / 255.0, 0.62), 400, 1.3)))
		# display: grid with align-content normal: the cell's spare height is
		# shared out between its rows, each line at the top of its row.
		for part: Node in stack.get_children():
			(part as Control).size_flags_vertical = Control.SIZE_EXPAND_FILL
		cell.add_child(stack)
		grid.add_child(cell)
	return grid


## CSS never breaks inside a word: the label is at least its longest word wide.
static func _unbroken(label: Label) -> Label:
	label.autowrap_mode = TextServer.AUTOWRAP_WORD
	var font_used := label.get_theme_font("font")
	var size := label.get_theme_font_size("font_size")
	var widest := 0.0
	for word: String in label.text.split(" "):
		widest = maxf(widest, font_used.get_string_size(word, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x)
	label.custom_minimum_size.x = ceilf(widest)
	return label


## garrisonNoteHtml: the warning while not garrisoned, else one closing line.
func _garrison_note(garrison: Dictionary) -> Control:
	var status := String(garrison.get("status", ""))
	if status == "ungarrisoned":
		var box := PanelContainer.new()
		box.add_theme_stylebox_override("panel", FlowKit.box(Color(160 / 255.0, 92 / 255.0, 20 / 255.0, 0.22), Color(240 / 255.0, 168 / 255.0, 69 / 255.0, 0.6), 12, 1, 13, 10))
		var stack := VBoxContainer.new()
		stack.add_theme_constant_override("separation", 2)
		stack.add_child(text("Not garrisoned", 11, Color("f0b04f"), 800, 0.12, true))
		stack.add_child(wrapped("Auto-garrison picks it up once you can afford it." if bool(garrison.get("auto", false)) else "No coin or manpower until you garrison it.", 12.5, Color(1.0, 228 / 255.0, 190 / 255.0, 0.86), 400, 1.4))
		var food := watch.food_text(int(info["index"]))
		if food != "":
			stack.add_child(wrapped(food, 12.5, Color(1.0, 228 / 255.0, 190 / 255.0, 0.86), 400, 1.4))
		box.add_child(stack)
		return box
	if status == "on_its_way":
		return wrapped("Garrison on its way: coin and manpower start once it lands.", 12.5, NOTE)
	return wrapped(OUTPUT_NOTE if status == "garrisoned" else BASE_OUTPUT_NOTE, 12.5, NOTE)


## #town-capture-survey: the clues this capture secured.
func _survey(reports: Array) -> Control:
	var style := FlowGradientBox.make(Color(19 / 255.0, 42 / 255.0, 57 / 255.0, 0.55), Color(28 / 255.0, 17 / 255.0, 43 / 255.0, 0.5), Color(123 / 255.0, 205 / 255.0, 1.0, 0.28), 10, 13, 12)
	style.angle_deg = 145.0
	var box := PanelContainer.new()
	box.add_theme_stylebox_override("panel", style)
	var stack := VBoxContainer.new()
	stack.add_theme_constant_override("separation", 7)
	stack.add_child(FlowKit.text("Occupation intelligence secured", FlowKit.cinzel, 10, Color("9be3ff"), 0.1, true))
	stack.add_child(wrapped("Local records and coerced guides identified strategic extraction prospects near this town.", 12, Color(232 / 255.0, 247 / 255.0, 1.0, 0.72), 400, 1.4))
	for report: Dictionary in reports:
		stack.add_child(padded(wrapped(String(report.get("text", "")), 12, Color("e8f7ff"), 400, 1.35), 0, 5, 0, 0))
	box.add_child(stack)
	return box


func _footer(garrison: Dictionary, narrow: bool) -> Control:
	var line := PanelContainer.new()
	var edge := StyleBoxFlat.new()
	edge.bg_color = Color.TRANSPARENT
	edge.border_width_top = 1
	edge.border_color = Color(230 / 255.0, 178 / 255.0, 106 / 255.0, 0.16)
	line.add_theme_stylebox_override("panel", edge)
	var buttons := HBoxContainer.new()
	buttons.add_theme_constant_override("separation", 10)
	var index := int(info["index"])
	if garrison.get("status") == "ungarrisoned":
		var now := _button("Garrison now", true, narrow)
		now.pressed.connect(press(func() -> void:
			if not watch.garrison(index):
				watch.cards.jump(index)
			dismiss()))
		buttons.add_child(now)
		var face := now.get_theme_stylebox("normal") as StyleBoxFlat
		_pulse = CardShadow.make(Color(240 / 255.0, 176 / 255.0, 79 / 255.0, 0.45), 0, 0, Vector2.ZERO, face.corner_radius_top_left if face != null else 4)
		_pulse.show_behind_parent = true
		now.add_child(_pulse)
		_pulse_on = now
	var jump := _button("Jump to Town", false, narrow)
	jump.pressed.connect(press(func() -> void:
		watch.cards.jump(index)
		dismiss()))
	buttons.add_child(jump)
	line.add_child(padded(buttons, 16 if narrow else 22, 10, 16 if narrow else 22, 14 if narrow else 18))
	return line


func _button(label: String, primary: bool, narrow: bool) -> Button:
	var button := HudKit.button(label, primary)
	HudKit.track(button, 0.78)
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	if narrow:
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return button


## Closing reads the clues it listed: their survey cards don't follow.
func _on_dismiss() -> void:
	watch.cards.survey.end_capture([] if bool(info["destroyed"]) else info.get("survey", []))
