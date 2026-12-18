class_name GalaxyWelcome
extends RefCounted
## Space View's two first-visit cards, after the web's
## client-space-view-intro.ts (.sv-intro-*) and
## client-space-view-welcome-letter.ts (.sv-welcome-*). Each shows once: "seen"
## follows the web's discovery-tip rule, a time kept on the device for 30 days
## (FlowStore, the Godot client's localStorage) plus the id on the account
## (SET_HINT_STATE dismissedHints).

const K = preload("res://scripts/galaxy_kit.gd")
const INTRO_ID := "GALAXY_INTRO"
const WELCOME_ID := "SPACE_WELCOME_LETTER"
const TTL_MS := 30.0 * 24.0 * 3600.0 * 1000.0
const INK := Color("2a1a0d")
const SECTIONS := [
	["✦", "What this is", "Winning a Sector campaign earns your empire a permanent Planet or Outpost here, in the galaxy above the Sector Contests. This layer persists forever -- nothing here resets when a Sector Contest ends."],
	["⚙", "Your economy", "Every held world trickles Influence and Production once per Cycle (one real week). Production builds Fleets and arms your Garrisons. Influence funds the Senate and your empire's upkeep -- let it run dry and your weakest world's Stability starts to crumble."],
	["⚖", "The Senate", "Raise EMBARGO or CONTEST against a rival, or vote on proposals already in motion. Your vote's weight comes from your total Dominion across every world you hold."],
	["➤", "Fleets", "Assemble Scouts, Raiders, Battleline, Dreadnoughts, and Tankers. Send them to raid a rival's Stability, garrison one at home for defense, or scout ahead to reveal what a target is hiding. Building a fleet takes real time -- bigger fleets take longer."],
	["⛨", "Defense", "Invest Production into a territory's Garrison to blunt incoming raids. A pulsing red ring means a raid is already inbound -- you won't know who's coming or what they're bringing until it lands."],
	["✛", "Finding your way", "Click any system to fly there and orbit/zoom freely around it. Click it again to descend into its Sector. Click empty space, or the Galaxy View button, to pull back out to the stars."],
]


## The game session, for the server half of "seen" (set when a card mounts).
static var session: LiveSession


static func _hints() -> SocialState:
	return SocialState.of(session) if session != null and is_instance_valid(session) else null


## isDiscoveryTipSeen, with hydrateDiscoveryTipsFromServer: a tip the server
## lists as dismissed counts from now on this device too.
static func seen(id: String) -> bool:
	var at := float(FlowStore.read("galaxy_tips", id, 0.0))
	var state := _hints()
	if at <= 0.0 and state != null and state.hints.get("dismissedHints") is Array and id in state.hints["dismissedHints"]:
		at = Time.get_unix_time_from_system() * 1000.0
		FlowStore.write("galaxy_tips", id, at)
	return at > 0.0 and Time.get_unix_time_from_system() * 1000.0 - at < TTL_MS


## markDiscoveryTipSeen: the time on this device, and the id on the account.
static func mark_seen(id: String) -> void:
	FlowStore.write("galaxy_tips", id, Time.get_unix_time_from_system() * 1000.0)
	var state := _hints()
	if state == null:
		return
	var listed: Array = (state.hints.get("dismissedHints") as Array).duplicate() if state.hints.get("dismissedHints") is Array else []
	for known: String in [INTRO_ID, WELCOME_ID]:
		if float(FlowStore.read("galaxy_tips", known, 0.0)) > 0.0 and not listed.has(known):
			listed.append(known)
	state.hints["dismissedHints"] = listed
	state.set_hint_state({"dismissedHints": listed})


static func _backdrop(screen: Control, alpha: float) -> ColorRect:
	var backdrop := ColorRect.new()
	backdrop.color = Color(0.02, 0.012, 0.008, alpha)
	backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	backdrop.mouse_filter = Control.MOUSE_FILTER_STOP
	screen.add_child(backdrop)
	return backdrop


static func _centre(backdrop: Control, width: float) -> ScrollContainer:
	var holder := CenterContainer.new()
	holder.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var view := backdrop.get_viewport_rect().size
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.custom_minimum_size = Vector2(minf(width, view.x - 48.0), 0)
	holder.add_child(GalaxyPaint.fade(scroll, true, 56.0) if width < 500.0 else scroll)  # the letter frame is .sv-scroll-more
	backdrop.add_child(holder)
	return scroll


## Sizes the scroll box to its card, capped at the web's calc(100vh - 96px).
static func _fit(scroll: ScrollContainer, card: Control) -> void:
	card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(card)
	var settle := func() -> void:
		scroll.custom_minimum_size.y = minf(card.get_combined_minimum_size().y, scroll.get_viewport_rect().size.y - 96.0)
	card.minimum_size_changed.connect(settle)
	settle.call_deferred()


static func _cta(label: String, on_press: Callable) -> Button:
	var button := Button.new()
	button.text = label
	button.focus_mode = Control.FOCUS_NONE
	button.add_theme_font_override("font", K.font(true))
	button.add_theme_font_size_override("font_size", 13)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		button.add_theme_color_override(state, Color("1a120b"))
	var rest := {"top": Color("e4be74"), "mid": Color("b6863a"), "bottom": Color("8a611f"), "mid_at": 0.55, "radius": 6.0, "pad_x": 10, "pad_y": 10}
	GalaxyPaint.box(button, rest)
	button.mouse_entered.connect(func() -> void: GalaxyPaint.restyle(button, {"top": Color("f0cd8c"), "mid": Color("c99a46"), "bottom": Color("9c7226"), "mid_at": 0.55}))
	button.mouse_exited.connect(func() -> void: GalaxyPaint.restyle(button, rest))
	button.pressed.connect(on_press)
	return button


## The Voyager's Briefing; shown over the screen the first time it mounts.
static func mount_intro(screen: Control) -> void:
	session = screen.get("session")
	if seen(INTRO_ID):
		return
	var backdrop := _backdrop(screen, 0.8)
	var dismiss := func() -> void:
		mark_seen(INTRO_ID)
		backdrop.queue_free()
	backdrop.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed:
			dismiss.call())
	var card := PanelContainer.new()
	GalaxyPaint.box(card, {"top": Color(0.094, 0.067, 0.039, 0.98), "bottom": Color(0.055, 0.039, 0.024, 0.98), "radius": 16.0, "border": 1.0, "border_color": Color(0.902, 0.698, 0.416, 0.32), "shadow_blur": 64.0, "shadow_drop": 24.0, "shadow_color": Color(0, 0, 0, 0.5), "pad_x": 24, "pad_y": 24})
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 14)
	column.add_child(K.text("Voyager's Briefing: The Galactic Frontier", 17, K.GOLD, true))
	for section: Array in SECTIONS:
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 12)
		var icon := K.text(String(section[0]), 20, K.TEXT, false, false)
		icon.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		row.add_child(icon)
		var words := VBoxContainer.new()
		words.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		words.add_theme_constant_override("separation", 2)
		words.add_child(K.text(String(section[1]), 13, Color("fbf3e6"), true))
		words.add_child(K.text(String(section[2]), 12, Color(0.941, 0.878, 0.784, 0.86)))
		row.add_child(words)
		column.add_child(row)
	var go := K.button("Chart a course →", dismiss)
	go.alignment = HORIZONTAL_ALIGNMENT_CENTER
	K.skin(go, K.box(Color(0.92, 0.72, 0.42, 0.18), Color(1, 0.839, 0.58, 0.5), 6, 10, 10), Color("ffe6b8"))
	column.add_child(go)
	card.add_child(column)
	_fit(_centre(backdrop, 560.0), card)


## The Court's letter for the account's first Planet: naming step first when
## the Planet has no name yet, then the letter. `planet` is the first entry of
## /hq/galaxy/me's planets.
static func mount_letter(screen: Control, api: GalaxyApi, planet: Dictionary) -> void:
	session = screen.get("session")
	if seen(WELCOME_ID):
		return
	var backdrop := _backdrop(screen, 0.85)
	var frame := PanelContainer.new()
	GalaxyPaint.box(frame, {"top": Color("5a4020"), "mid": Color("3a2418"), "bottom": Color("1a120b"), "mid_at": 0.55, "radius": 14.0, "border": 1.0, "border_color": Color(0, 0, 0, 0.4), "pad_x": 10, "pad_y": 10})
	_fit(_centre(backdrop, 480.0), frame)
	if bool(planet.get("named", false)) and planet.get("planetName") != null:
		_letter(backdrop, frame, String(planet["planetName"]), planet.get("sectorNumber"))
	else:
		_naming(backdrop, frame, api, planet)


static func _parchment(frame: PanelContainer) -> VBoxContainer:
	for child in frame.get_children():
		frame.remove_child(child)
		child.queue_free()
	var card := PanelContainer.new()
	# .sv-welcome-card: the web's own parchment picture, cover-fit, with its inset shade.
	GalaxyPaint.box(card, {"top": Color("d9c49c"), "picture": load("res://textures/parchment.jpg"), "radius": 8.0, "inset": 60.0, "inset_color": Color(0.235, 0.118, 0.039, 0.5), "pad_x": 26, "pad_y": 28})
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 0)
	card.add_child(column)
	frame.add_child(card)
	return column


static func _gap(column: VBoxContainer, height: float) -> void:
	var gap := Control.new()
	gap.custom_minimum_size.y = height
	column.add_child(gap)


static func _flourish(column: VBoxContainer, below: float) -> void:
	# flourishSvg(): the web's inline drawing, as wide as the card's text column.
	var image := Image.new()
	image.load_svg_from_string('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 12" width="800" height="96" fill="#2a1a0d"><path d="M0 6 L60 6" stroke="#2a1a0d" stroke-width="0.8" fill="none"/><path d="M60 6 Q66 0 72 6 Q78 12 84 6" fill="none" stroke="#2a1a0d" stroke-width="0.8"/><circle cx="88" cy="6" r="1.4"/><path d="M92 6 L98 6" stroke="#2a1a0d" stroke-width="0.8"/><path d="M98 3 L100 6 L98 9 Z"/></svg>')
	var mark := TextureRect.new()
	mark.texture = ImageTexture.create_from_image(image)
	mark.expand_mode = TextureRect.EXPAND_FIT_HEIGHT_PROPORTIONAL
	mark.stretch_mode = TextureRect.STRETCH_SCALE
	column.add_child(mark)
	_gap(column, below)


static func _naming(backdrop: Control, frame: PanelContainer, api: GalaxyApi, planet: Dictionary) -> void:
	var column := _parchment(frame)
	var heading := K.text("NAME YOUR WORLD", 20, Color("1a0f06"), true)
	heading.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(heading)
	_gap(column, 6)
	_flourish(column, 16)
	var copy := K.text("Before the Court can recognize your victory, your new dominion needs a name.", 13, Color("3a2418"))
	copy.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(copy)
	_gap(column, 18)
	var form := K.row()
	form.alignment = FlowContainer.ALIGNMENT_CENTER
	var input := LineEdit.new()
	input.placeholder_text = "Name your planet"
	input.max_length = 40
	input.custom_minimum_size = Vector2(200, 40)
	input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	input.add_theme_color_override("font_color", INK)
	input.add_theme_color_override("font_placeholder_color", Color(INK, 0.55))
	for state: String in ["normal", "focus"]:
		input.add_theme_stylebox_override(state, K.box(Color(1, 0.984, 0.941, 0.55), Color(0.42, 0.227, 0.118, 0.4), 6, 10, 10))
	form.add_child(input)
	var problem := K.text("", 12, Color("7d231b"), true)
	problem.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	problem.visible = false
	var send := func() -> void:
		var planet_name := input.text.strip_edges()
		if planet_name == "":
			return
		api.post("/hq/galaxy/planets/%s/name" % String(planet.get("seasonId", "")).uri_encode(), {"planetName": planet_name}, func(code: int, reply: Variant) -> void:
			if code >= 200 and code < 300 and reply is Dictionary and reply.get("ok") == true:
				var stored: Variant = reply["planet"].get("planetName") if reply.get("planet") is Dictionary else null
				_letter(backdrop, frame, String(stored) if stored != null else planet_name, planet.get("sectorNumber"))
				return
			problem.visible = true
			problem.text = String(reply["error"]) if code != 0 and reply is Dictionary and reply.get("error") != null else "Could not name your planet. Try again.")
	var submit := _cta("Name it →", send)
	submit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	form.add_child(submit)
	input.text_submitted.connect(func(_text: String) -> void: send.call())
	column.add_child(form)
	_gap(column, 12)
	column.add_child(problem)


static func _letter(backdrop: Control, frame: PanelContainer, planet_name: String, sector_number: Variant) -> void:
	var column := _parchment(frame)
	var kicker := K.text("BY DECREE OF THE IMPERIAL COURT", 13, Color("7d231b"), true)
	kicker.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(kicker)
	_gap(column, 6)
	_flourish(column, 20)
	var where := "Sector #%03d" % int(sector_number) if sector_number != null else "the Frontier"
	var body := "To the Duke of Planet %s,\n\nThe Court extends its congratulations on your victory in %s.\n\nYour achievement has secured your place among the Empire's recognized dominions and opened another passage toward the frontier.\n\nThe Court is pleased to see your administration prosper. We trust that your continued efforts will prove equally valuable to the Empire and to the interests of the Senate.\n\nYour work has been noticed.\n\nServe well, and you will find the Empire a generous ally." % [planet_name, where]
	var letter := K.text(body, 14, INK)
	letter.add_theme_constant_override("line_spacing", 7)
	column.add_child(letter)
	_gap(column, 20)
	var slanted := FontVariation.new()
	slanted.base_font = ThemeDB.fallback_font
	slanted.variation_transform = Transform2D(Vector2(1, 0), Vector2(0.25, 1), Vector2.ZERO)
	var signature := K.text("The Imperial Court", 22, INK)
	signature.add_theme_font_override("font", slanted)
	signature.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	column.add_child(signature)
	_gap(column, 22)
	column.add_child(_cta("To your new world →", func() -> void:
		mark_seen(WELCOME_ID)
		backdrop.queue_free()))
