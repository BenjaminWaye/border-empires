class_name OrdersSalvageRelic
extends Node
## The relic dialog (O13) and the short "secured" notice
## (client-relic-dialog/relic-capture-dialog.ts and .css,
## relic-capture-garrison.ts). Opened from a relic tile's "View relic
## installation" and, the first time a relic becomes ours, on capture.

const K := preload("res://scripts/orders_select_kit.gd")
const CHIP := Color("1d1913")
const INK := Color("0f0d0a")
const SEEN_FILE := "user://orders_relics.cfg"
const NOTICE_SECONDS := 12.0

var salvage: OrdersSalvage
var session: LiveSession
var world: WorldData
var _dim := ColorRect.new()
var _dialog := PanelContainer.new()
var _scroll := ScrollContainer.new()
var _body := HudKit.column(0)
var _notice := PanelContainer.new()
var _notice_row := HudKit.row(8)
var _notice_until := 0.0
var _owners := {}
var _tile := -1
var _secured := false
var _art := {}


func setup(owner_sheet: OrdersSalvage) -> void:
	salvage = owner_sheet
	session = owner_sheet.session
	world = owner_sheet.world
	var hud: Hud = owner_sheet.select.hud
	_dim.color = Color(0.031, 0.055, 0.067, 0.85)
	_dim.visible = false
	_dim.z_index = 80
	_dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_dialog.add_theme_stylebox_override("panel", HudKit.box(INK, K.EDGE, 0))
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_scroll.add_child(_body)
	_dialog.add_child(_scroll)
	_dim.add_child(_dialog)
	hud.add_child(_dim)
	hud.blockers.append(_dim)
	_notice.visible = false
	_notice.z_index = 90
	var style := HudKit.box(INK, K.EDGE, 12)
	style.content_margin_left = 16
	style.content_margin_right = 16
	_notice.add_theme_stylebox_override("panel", style)
	_notice.add_child(_notice_row)
	hud.add_child(_notice)
	hud.blockers.append(_notice)
	_dim.get_viewport().size_changed.connect(_refit)
	for index: int in session.tiles:
		if session.tiles[index].has("naturalWonder"):
			_owners[index] = String(session.tiles[index].get("ownerId", ""))
	session.tiles_changed.connect(_on_tiles)


func escape() -> bool:
	if not _dim.visible:
		return false
	close()
	return true


func close() -> void:
	_dim.visible = false
	_tile = -1


func _relic(index: int) -> Dictionary:
	var wonder: Variant = session.tile(index).get("naturalWonder")
	if wonder is Dictionary and int(wonder.get("relicVersion", 0)) == 1 and OrdersSalvage.RELICS.has(String(wonder.get("type", ""))):
		return wonder
	return {}


## relicRemainingUses: -1 when the relic has no reserve.
func _remaining(wonder: Dictionary) -> int:
	var capacity := int(OrdersSalvage.RELICS[String(wonder["type"])][4])
	if capacity <= 0:
		return -1
	return clampi(int(floor(float(wonder.get("remainingUses", capacity)))), 0, capacity)


func _reserve_label(wonder: Dictionary) -> String:
	var left := _remaining(wonder)
	if left < 0:
		return ""
	var entry: Array = OrdersSalvage.RELICS[String(wonder["type"])]
	return "Depleted" if left == 0 else "%d/%d %s remaining" % [left, int(entry[4]), entry[5]]


## relicCaptureGarrisonStatus: "", "garrisoned", "on_its_way", "out_of_reach" or "ready".
func garrison_status(index: int) -> String:
	var state := session.tile(index)
	if not state.has("naturalWonder") or String(state.get("ownerId", "")) != session.self_id:
		return ""
	var ownership := String(state.get("ownershipState", ""))
	if ownership == "SETTLED":
		return "garrisoned"
	if ownership != "FRONTIER":
		return ""
	var many: OrdersSelectMany = salvage.select.many
	if many.reason(index) in ["Garrison already in progress", "Garrison already queued"]:
		return "on_its_way"
	return "out_of_reach" if not salvage.select.rows.in_reach(index) and not salvage.select.rows.ignores_reach(state) else "ready"


## Tracks who holds each relic tile in sight; one that becomes ours opens
## the dialog the first time and the short notice after that.
func _on_tiles(indices: PackedInt32Array) -> void:
	for index in indices:
		if index < 0:
			continue
		var state := session.tile(index)
		if not state.has("naturalWonder"):
			_owners.erase(index)
			continue
		var owner := String(state.get("ownerId", ""))
		var known := _owners.has(index)
		var before := String(_owners.get(index, ""))
		_owners[index] = owner
		if known and owner == session.self_id and before != owner and not _relic(index).is_empty() and String(state.get("visibilityState", "VISIBLE")) != "FOGGED":
			_captured(index)


func _captured(index: int) -> void:
	var file := ConfigFile.new()
	file.load(SEEN_FILE)
	var space := "%d:%s" % [world.seed, session.self_id]
	var seen: Array = file.get_value(space, "keys", [])
	var key: String = salvage.select.key(index)
	var first := key not in seen
	if first:
		seen.append(key)
		file.set_value(space, "keys", seen.slice(-9))
		file.save(SEEN_FILE)
	if first and not _dim.visible:
		show_for(index, true)
	else:
		_show_notice(index)


func _show_notice(index: int) -> void:
	var wonder := _relic(index)
	var garrisoned := String(session.tile(index).get("ownershipState", "")) == "SETTLED"
	var reserve := _reserve_label(wonder)
	var detail := "Depleted." if _remaining(wonder) == 0 else ("Garrison to activate." if not garrisoned else ("%s." % reserve if reserve != "" else ""))
	K.clear(_notice_row)
	_notice_row.add_child(HudKit.label("%s secured. %s " % [OrdersSalvage.RELICS[String(wonder["type"])][0], detail], HudKit.body_font, 15, K.TEXT))
	var view_button := _button("View relic", false, 12)
	view_button.pressed.connect(func() -> void:
		_notice.visible = false
		show_for(index, false))
	_notice_row.add_child(view_button)
	_notice.visible = true
	_notice_until = Time.get_ticks_msec() + NOTICE_SECONDS * 1000.0
	_notice.reset_size()
	var view := _notice.get_viewport_rect().size
	_notice.position = Vector2((view.x - _notice.size.x) * 0.5, view.y - _notice.size.y - 24.0)


func _process(_delta: float) -> void:
	if _notice.visible and Time.get_ticks_msec() > _notice_until:
		_notice.visible = false


func _button(text: String, primary: bool, size := 14) -> Button:
	var node := Button.new()
	node.text = text.to_upper()
	node.focus_mode = Control.FOCUS_NONE
	node.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	node.add_theme_font_override("font", HudKit.title_font)
	node.add_theme_font_size_override("font_size", size)
	HudKit.track(node, size * 0.1)
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		var lit := state in ["hover", "pressed"]
		var style := HudKit.box((K.GOLD_HI if lit else K.GOLD) if primary else CHIP, K.GOLD if primary or lit else K.EDGE, 8 if size > 12 else 6)
		style.content_margin_left = 28 if size > 12 else 12
		style.content_margin_right = style.content_margin_left
		node.add_theme_stylebox_override(state, style)
	var ink := INK if primary else K.TEXT
	node.add_theme_color_override("font_color", ink)
	node.add_theme_color_override("font_hover_color", INK if primary else K.GOLD_HI)
	node.add_theme_color_override("font_pressed_color", INK if primary else K.GOLD_HI)
	if size > 12:
		node.custom_minimum_size.y = 44
	return node


func _text(text: String, font: Font, size: int, color: Color, line := 1.5) -> Label:
	return K.wrapped(text, font, size, color, line)


func _eyebrow(text: String, color := K.GOLD) -> Label:
	var label := _text(text.to_upper(), HudKit.mono_font, 11, color)
	HudKit.track(label, 1.54)
	return label


func _padded(node: Control, left: int, top: int, right: int, bottom: int) -> MarginContainer:
	var margin := MarginContainer.new()
	for side: Array in [["left", left], ["top", top], ["right", right], ["bottom", bottom]]:
		margin.add_theme_constant_override("margin_" + String(side[0]), int(side[1]))
	margin.add_child(node)
	return margin


func _rule() -> ColorRect:
	var line := ColorRect.new()
	line.color = K.LINE
	line.custom_minimum_size = Vector2(1, 1)
	return line


func _artwork(type: String, width: float) -> Control:
	var file := "armour-works-v1.jpg" if type == "WARPRESS" else "installation-atlas-v1.jpg"
	if not _art.has(file):
		_art[file] = load("res://textures/relic/" + file)
	var rect := TextureRect.new()
	rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	rect.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var source: Texture2D = _art[file]
	if type == "WARPRESS":
		rect.texture = source
		rect.custom_minimum_size = Vector2(width, width / 1.5)
	else:
		var entry: Array = OrdersSalvage.RELICS[type]
		var cell := Vector2(source.get_size()) / 3.0
		var atlas := AtlasTexture.new()
		atlas.atlas = source
		atlas.region = Rect2(cell * Vector2(float(entry[6]), float(entry[7])), cell)
		rect.texture = atlas
		rect.custom_minimum_size = Vector2(width, width)
	return rect


## Opens the dialog for the relic on a tile. `secured` is the capture card.
func show_for(index: int, secured: bool) -> void:
	if _relic(index).is_empty():
		return
	_tile = index
	_secured = secured
	_dim.visible = true
	_refit()


func _refit() -> void:
	if not _dim.visible or _tile < 0:
		return
	var wonder := _relic(_tile)
	if wonder.is_empty():
		close()
		return
	var type := String(wonder["type"])
	var entry: Array = OrdersSalvage.RELICS[type]
	var view := _dim.get_viewport_rect().size
	var wide := view.x >= 760.0
	var narrow := view.x <= 480.0
	var width := minf(980.0, view.x - 48.0) if wide else minf(720.0, view.x - 24.0)
	var side := 18 if narrow else 26
	var garrison := garrison_status(_tile)
	var depleted := _remaining(wonder) == 0
	var active := not depleted and garrison == "garrisoned"
	K.clear(_body)
	# Header: eyebrow, close, name, installation.
	var head := HudKit.column(0)
	var top := HudKit.row(8)
	var eyebrow := _eyebrow("Relic secured" if _secured else "Concordance installation")
	top.add_child(eyebrow)
	var shut := _button("×", false, 12)
	shut.add_theme_font_size_override("font_size", 22)
	shut.custom_minimum_size = Vector2(36, 36)
	shut.pressed.connect(close)
	top.add_child(shut)
	head.add_child(top)
	var name := _text(String(entry[0]).to_upper(), HudKit.title_font, int(clampf(view.x * 0.034, 20.0, 28.0)), K.GOLD_HI, 1.2)
	HudKit.track(name, 1.5)
	head.add_child(name)
	head.add_child(K.gap(2))
	head.add_child(_text(String(entry[1]), HudKit.body_font, 16, K.SOFT))
	_body.add_child(_padded(head, side, 16 if narrow else 22, 16, 16))
	_body.add_child(_rule())
	# Figure and copy: side by side from 760px.
	var figure := HudKit.column(0)
	var art_width := floorf(width * 0.54) - 1.0 if wide else minf(width - 2.0, 390.0)
	figure.add_child(_artwork(type, art_width))
	var caption := _text("Surface access structure · buried installation · illustrative section", HudKit.mono_font, 10, K.MUTED, 1.4)
	caption.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	figure.add_child(_padded(caption, 14, 7, 14, 7))
	var well := PanelContainer.new()
	well.add_theme_stylebox_override("panel", HudKit.box(K.WELL, Color.TRANSPARENT, 0))
	figure.alignment = BoxContainer.ALIGNMENT_CENTER
	well.add_child(figure)
	var copy := HudKit.column(0)
	copy.alignment = BoxContainer.ALIGNMENT_CENTER
	copy.add_child(_text(String(entry[2]), HudKit.body_font, 16, K.TEXT))
	copy.add_child(K.gap(14))
	var status := "Depleted" if depleted else ("Installation active" if active else "Garrison to activate")
	var benefit := "The surviving reserve is exhausted. This site cannot provide another reserve this campaign." if depleted else (String(entry[3]) if active else "")
	var dormant := not depleted and not active
	if dormant and garrison == "on_its_way":
		status = "Garrison on its way"
	elif dormant and garrison == "out_of_reach":
		status = "Outside your reach"
		benefit = "Extend your reach to garrison it."
	var amber := Color("e0a845")
	var effect := HudKit.column(6)
	effect.add_child(_eyebrow(status, amber if depleted else K.GOLD))
	if benefit != "":
		effect.add_child(_text(benefit, HudKit.body_font, 16, K.TEXT))
	var bonus: Variant = wonder.get("resourceBonus")
	if active and bonus is Dictionary:
		effect.add_child(_text("Recovered supply: +%d %s capacity, available to a holder who has revealed that resource." % [int(bonus.get("amount", 0)), String(bonus.get("resource", ""))], HudKit.body_font, 16, K.TEXT))
	if active and _reserve_label(wonder) != "":
		effect.add_child(_text(_reserve_label(wonder), HudKit.mono_font, 12, K.GOLD_HI))
	if dormant:
		# A dormant relic's panel holds only its status: plain text, no box.
		copy.add_child(effect)
	else:
		var boxed := PanelContainer.new()
		var style := HudKit.box(CHIP, amber if depleted else K.EDGE, 10)
		style.content_margin_left = 14
		style.content_margin_right = 14
		boxed.add_theme_stylebox_override("panel", style)
		boxed.add_child(effect)
		copy.add_child(boxed)
	copy.add_child(K.gap(13))
	copy.add_child(_text("The installation remains part of the planet. Taking it from another House does not replenish its reserves.", HudKit.body_font, 13, K.MUTED))
	var middle := BoxContainer.new()
	middle.vertical = not wide
	middle.add_theme_constant_override("separation", 0)
	middle.add_child(well)
	if wide:
		well.custom_minimum_size.x = floorf(width * 0.54)
		middle.add_child(_rule())
	else:
		middle.add_child(_rule())
	var copy_pad := _padded(copy, 24 if wide else side, 24 if wide else (14 if narrow else 16), 24 if wide else side, 24 if wide else 0)
	copy_pad.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	middle.add_child(copy_pad)
	_body.add_child(middle)
	if wide:
		_body.add_child(_rule())
	# Footer: Garrison now (when it can start), Continue.
	var foot := HudKit.row(10)
	foot.alignment = BoxContainer.ALIGNMENT_END
	var ready := dormant and garrison == "ready"
	if ready:
		var now_button := _button("Garrison now", true)
		now_button.pressed.connect(garrison_now)
		foot.add_child(now_button)
	var done := _button("Continue →", not ready)
	if ready:
		done.add_theme_color_override("font_color", K.GOLD)
		for state: String in ["normal", "hover", "pressed"]:
			var ghost := HudKit.box(Color.TRANSPARENT, K.GOLD, 8)
			ghost.content_margin_left = 28
			ghost.content_margin_right = 28
			done.add_theme_stylebox_override(state, ghost)
	done.pressed.connect(close)
	foot.add_child(done)
	_body.add_child(_padded(foot, side, 16 if wide else 8, side, 16 if narrow else 20))
	_dialog.custom_minimum_size = Vector2.ZERO
	_scroll.custom_minimum_size = Vector2(width, 0)
	_fit.call_deferred(width)
	get_tree().create_timer(0.05).timeout.connect(_fit.bind(width))


func _fit(width: float) -> void:
	if not _dim.visible:
		return
	var view := _dim.get_viewport_rect().size
	var height := minf(_body.get_combined_minimum_size().y, view.y * 0.94)
	_scroll.custom_minimum_size = Vector2(width, height)
	_dialog.size = Vector2(width, height)
	_dialog.position = ((view - _dialog.size) * 0.5).floor()


## "Garrison now" (also the test step `relic_garrison`): only when a
## Garrison could start now; centres on the relic and sends it.
func garrison_now() -> void:
	var index := _tile
	if index < 0 or garrison_status(index) != "ready":
		return
	close()
	salvage.select.orders.fly_to(index)
	salvage.select.orders.game.actions.run(index, "settle")
