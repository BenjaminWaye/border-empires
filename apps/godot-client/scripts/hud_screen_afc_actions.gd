class_name HudScreenAfcActions
extends RefCounted
## What some installed upgrades let the player do from the AFC screen
## (client-afc-actions.ts renderAfcActions / bindAfcActions /
## handleAfcActionClick): the installation outcome, Orbital recruitment,
## Orbital drop, Court armistice, Counterphase emitter and Resonance hijack.
## Commands are the web's: RECRUIT_ANCILLARIES, FORCE_TRUCE,
## SUPPRESS_AETHER_TOWER and HIJACK_AETHER_TOWER.

const PICK_TOWER := "Select a visible hostile Aether Tower on the map."


## .afc-upgrade-actions, or null when there is nothing to show. `screen`
## keeps the typed amount and picked House across redraws
## (rememberAfcFormInputs).
static func build(screen: HudScreenAfc) -> Control:
	var session := screen.session
	var held: Array = HudScreenBase.as_array(session.player.get("domainIds"))
	var now := session.now_ms()
	var parts := HudKit.column(16)
	if session.afc.outcome != "":
		parts.add_child(HudScreenAfcKit.text(session.afc.outcome, 12, HudScreenAfcKit.BRASS_100))
	if "afc-exchequer-4" in held:
		parts.add_child(_recruit(screen))
	if "afc-dominion-3" in held:
		var box := _box("Orbital drop")
		box.get_child(0).add_child(_line("Free AFC ready · tap explored land, then Call down free AFC" if call_downs_left(screen) > 0 else "Free AFC landed"))
		parts.add_child(box)
	if "afc-chancery-4" in held:
		parts.add_child(_court(screen, now))
	if "afc-oracle-4" in held:
		parts.add_child(_suppress(screen))
	if "afc-oracle-5" in held:
		parts.add_child(_hijack(screen, now))
	if parts.get_child_count() == 0:
		parts.free()
		return null
	return parts


## afcCallDownChargesForState: free AFCs granted by installed upgrades less
## those already called down.
static func call_downs_left(screen: HudScreenAfc) -> int:
	var held: Array = HudScreenBase.as_array(screen.session.player.get("domainIds"))
	var granted := 0
	for upgrade: Variant in screen.session.domain_catalog:
		if upgrade is Dictionary and upgrade.get("id") in held:
			var charges: Variant = HudScreenBase.as_dict(upgrade.get("effects")).get("afcCallDownCharges")
			if charges is float or charges is int:
				granted += int(charges)
	return maxi(0, granted - screen.session.afc.call_downs_used)


static func _recruit(screen: HudScreenAfc) -> Control:
	var gold := float(screen.session.player.get("gold", 0))
	var box := _box("Orbital recruitment")
	var column: VBoxContainer = box.get_child(0)
	column.add_child(_line("1 Coin buys 5 manpower. Paid recruits can exceed your normal pool cap."))
	var amount := SpinBox.new()
	amount.min_value = 1
	amount.max_value = maxf(1.0, floorf(gold))
	amount.step = 1
	amount.allow_greater = true
	amount.value = screen.recruit_coin
	# The input's border holds both the number and its arrows, as on the web:
	# the edge goes on a frame round the SpinBox, the text keeps 8px padding.
	_field_look(amount.get_line_edit())
	var bare := StyleBoxEmpty.new()
	bare.set_content_margin_all(8)
	for state: String in ["normal", "focus", "hover", "read_only"]:
		amount.get_line_edit().add_theme_stylebox_override(state, bare)
	amount.custom_minimum_size.y = 42
	amount.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	amount.value_changed.connect(func(value: float) -> void: screen.recruit_coin = value)
	var edge := PanelContainer.new()
	var edge_style := HudKit.box(HudScreenAfcKit.IRON, HudScreenAfcKit.BRASS_700, 0, 0)
	edge_style.content_margin_right = 4
	edge_style.content_margin_left = 0
	edge_style.content_margin_top = 1
	edge_style.content_margin_bottom = 1
	edge.add_theme_stylebox_override("panel", edge_style)
	edge.add_child(amount)
	column.add_child(_labelled("Coin to spend", edge))
	var send := HudScreenAfcKit.button("Recruit ancillaries")
	send.disabled = gold < 1.0
	send.pressed.connect(func() -> void:
		var coin := int(amount.get_line_edit().text.to_int())
		# The web form's own checks: a whole number from 1 to the coin held.
		if coin < 1 or coin > int(floorf(float(screen.session.player.get("gold", 0)))):
			return
		screen.session.command("RECRUIT_ANCILLARIES", {"coin": coin}))
	column.add_child(send)
	return box


static func _court(screen: HudScreenAfc, now: float) -> Control:
	var session := screen.session
	var box := _box("Court armistice")
	var column: VBoxContainer = box.get_child(0)
	column.add_child(_line("A binding 12h truce. Attacks already in flight finish. Recharges 48h after use."))
	var remaining := maxf(0.0, session.afc.forced_truce_until - now)
	if remaining > 0.0:
		column.add_child(_line("Ready in %dh" % int(ceil(remaining / 3600000.0))))
	var allies: Array = HudScreenBase.as_array(session.social.get("allies"))
	var truced := {}
	for truce: Variant in HudScreenBase.as_array(session.social.get("activeTruces")):
		if truce is Dictionary and float(truce.get("endsAt", 0)) > now:
			truced[String(truce.get("otherPlayerId", ""))] = true
	var targets: Array = []
	if session.territory != null:
		for id: Variant in session.territory.ids:
			var player_id := String(id)
			if player_id != session.self_id and not player_id.begins_with("barbarian-") and not (player_id in allies) and not truced.has(player_id):
				targets.append(player_id)
	var pick := OptionButton.new()
	pick.add_item("Select a House")
	pick.set_item_metadata(0, "")
	for player_id: String in targets:
		pick.add_item(session.name_of(player_id))
		pick.set_item_metadata(pick.item_count - 1, player_id)
		if player_id == screen.court_target:
			pick.select(pick.item_count - 1)
	if pick.get_selected_metadata() != screen.court_target:
		screen.court_target = ""
	_field_look(pick)
	pick.custom_minimum_size.y = 44
	pick.item_selected.connect(func(index: int) -> void: screen.court_target = String(pick.get_item_metadata(index)))
	column.add_child(_labelled("House", pick))
	var send := HudScreenAfcKit.button("Impose armistice")
	send.disabled = remaining > 0.0 or targets.is_empty()
	send.pressed.connect(func() -> void:
		if screen.court_target != "":
			session.send("FORCE_TRUCE", {"targetPlayerId": screen.court_target}))
	column.add_child(send)
	return box


## The selected map tile when it shows another House's Aether Tower, else {}.
static func _hostile_tower(screen: HudScreenAfc) -> Dictionary:
	var index := int(screen.game.host.get("selected")) if screen.game != null and screen.game.host != null else -1
	if index < 0:
		return {}
	var tile := screen.session.tile(index)
	if tile.is_empty() or bool(tile.get("fogged", false)) or String(tile.get("ownerId", "")) == screen.session.self_id or not (tile.get("observatory") is Dictionary):
		return {}
	var width: int = screen.session.world.width
	return {"x": index % width, "y": index / width, "tower": tile["observatory"]}


static func _suppress(screen: HudScreenAfc) -> Control:
	var box := _box("Counterphase emitter")
	var column: VBoxContainer = box.get_child(0)
	column.add_child(_line("Suppress a hostile tower for 5 minutes. Uses one shot of a tower in range."))
	var target := _hostile_tower(screen)
	if not target.is_empty() and String(target["tower"].get("status", "")) == "active":
		column.add_child(_tower_button(screen, "SUPPRESS_AETHER_TOWER", "Suppress tower at %d, %d", target))
	else:
		column.add_child(_line(PICK_TOWER))
	return box


static func _hijack(screen: HudScreenAfc, now: float) -> Control:
	var box := _box("Resonance hijack")
	var column: VBoxContainer = box.get_child(0)
	column.add_child(_line("Seize a hostile tower that has no shot left or is suppressed. Uses one shot of a tower in range and takes 10 minutes; your casting tower is revealed while it runs. Once per 24h."))
	var target := _hostile_tower(screen)
	var tower: Dictionary = target.get("tower", {})
	var open := String(tower.get("status", "")) == "active" and (float(tower.get("suppressedUntil", 0)) > now or float(tower.get("cooldownUntil", 0)) > now)
	var ready := maxf(0.0, screen.session.afc.hijack_ready_at - now)
	var hint := ""
	if target.is_empty():
		hint = PICK_TOWER
	elif not open:
		hint = "This tower still has a shot left. Wait until it fires its last shot, or suppress it with Counterphase."
	elif ready > 0.0:
		hint = "Ready again in %dh." % int(ceil(ready / 3600000.0))
	if hint != "":
		column.add_child(_line(hint))
	else:
		column.add_child(_tower_button(screen, "HIJACK_AETHER_TOWER", "Hijack tower at %d, %d", target))
	return box


static func _tower_button(screen: HudScreenAfc, type: String, words: String, target: Dictionary) -> Button:
	var button := HudScreenAfcKit.button(words % [int(target["x"]), int(target["y"])])
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.pressed.connect(func() -> void: screen.session.command(type, {"x": int(target["x"]), "y": int(target["y"])}))
	return button


## .afc-upgrade-actions form / section: a bordered box with its heading.
static func _box(heading: String) -> PanelContainer:
	var box := HudScreenAfcKit.edged(Color.TRANSPARENT, HudScreenAfcKit.BRASS_700, 5, 12)
	var column := HudKit.column(8)
	column.add_child(HudScreenAfcKit.text(heading, 14, HudScreenAfcKit.BRASS_100, HudKit.title_font))
	box.add_child(column)
	return box


static func _line(words: String) -> Label:
	return HudScreenAfcKit.text(words, 12, HudScreenAfcKit.PARCHMENT)


## label { display: grid; gap: 6px; font-size: 12px }
static func _labelled(words: String, field: Control) -> VBoxContainer:
	var column := HudKit.column(6)
	column.add_child(_line(words))
	column.add_child(field)
	return column


## input, select: iron fill, brass edge, 8px padding, parchment text.
static func _field_look(field: Control) -> void:
	for state: String in ["normal", "focus", "hover", "pressed", "read_only"]:
		field.add_theme_stylebox_override(state, HudKit.box(HudScreenAfcKit.IRON, HudScreenAfcKit.BRASS_700, 8, 0))
	field.add_theme_font_override("font", HudKit.body_regular_font)
	field.add_theme_font_size_override("font_size", 12)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		field.add_theme_color_override(key, HudScreenAfcKit.PARCHMENT)
