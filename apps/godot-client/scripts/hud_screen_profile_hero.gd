class_name HudScreenProfileHero
extends RefCounted
## The profile's crest card (.v2p-hero in client-hud-v2-profile.ts): the
## emblem with "Edit crest", the name, "Your empire", the rank, badges and
## Share profile (client-public-house-share.ts).

const PUBLIC_ORIGIN := "https://play.borderempires.com"


static func build(s: HudScreenProfile) -> Control:
	var frame := PanelContainer.new()
	var edge := HudKit.box(HudKit.INK, HudKit.EDGE, 0)
	edge.content_margin_left = 25
	edge.content_margin_right = 25
	edge.content_margin_top = 33
	edge.content_margin_bottom = 33
	frame.add_theme_stylebox_override("panel", edge)
	var column := HudKit.column(12)
	frame.add_child(column)
	column.add_child(crest_button(s))
	var named := HudKit.label(s.own_name(), HudKit.title_font, 28, HudKit.GOLD_HI)
	HudKit.track(named, 1.68)
	named.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	if named.get_theme_font("font").get_string_size(named.text, HORIZONTAL_ALIGNMENT_LEFT, -1, 28).x <= 260.0:
		column.add_child(inset(HudScreenRanksTight.of(named, 37), 6))
	else:
		named.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
		named.custom_minimum_size.x = 40
		column.add_child(inset(named, 6))
	var rel := PanelContainer.new()
	var chip := HudKit.box(Color.TRANSPARENT, HudKit.GILT, 0)
	chip.content_margin_left = 11
	chip.content_margin_right = 11
	chip.content_margin_top = 4
	chip.content_margin_bottom = 4
	rel.add_theme_stylebox_override("panel", chip)
	rel.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var rel_text := HudKit.mono("YOUR EMPIRE", HudKit.GOLD, 11)
	HudKit.track(rel_text, 0.88)
	rel.add_child(HudScreenRanksTight.of(rel_text, 16))
	column.add_child(rel)
	column.add_child(inset(rank(s), 8))
	var holdings: Variant = s.holdings()
	var badges := HFlowContainer.new()
	badges.alignment = FlowContainer.ALIGNMENT_CENTER
	badges.add_theme_constant_override("h_separation", 6)
	badges.add_theme_constant_override("v_separation", 6)
	if holdings is Dictionary and not holdings["planets"].is_empty():
		badges.add_child(HudScreenProfileParts.badge("Duke · holds a planet", HudKit.GOLD, HudKit.GOLD_HI))
	if not s.state.truce_breaks.is_empty():
		badges.add_child(HudScreenProfileParts.badge("Oathbreaker ×%d" % s.state.truce_breaks.size(), HudKit.RED, HudKit.RED_HI))
	if badges.get_child_count() > 0:
		column.add_child(badges)
	share_block(s, column)
	return frame


static func inset(node: Control, top: int) -> Control:
	var wrap := MarginContainer.new()
	wrap.add_theme_constant_override("margin_top", top)
	wrap.add_child(node)
	return wrap


## The emblem with "Edit crest" under it; opens the Crest screen.
static func crest_button(s: HudScreenProfile) -> Control:
	var button := Button.new()
	button.flat = true
	button.focus_mode = Control.FOCUS_NONE
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.tooltip_text = "Change your name, colour and crest"
	button.custom_minimum_size = Vector2(116, 140)
	button.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	for style: String in ["normal", "hover", "pressed", "focus"]:
		button.add_theme_stylebox_override(style, StyleBoxEmpty.new())
	button.pressed.connect(s.host.open.bind("Crest"))
	var crest := PanelContainer.new()
	var face := HudKit.box(s.own_color(), HudKit.GOLD_HI, 0, 18)
	face.set_border_width_all(2)
	face.shadow_color = Color(0, 0, 0, 0.55)
	face.shadow_size = 30
	face.shadow_offset = Vector2(0, 16)
	crest.add_theme_stylebox_override("panel", face)
	crest.size = Vector2(116, 116)
	crest.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var ring := StyleBoxFlat.new()
	ring.draw_center = false
	ring.border_color = Color(HudKit.GOLD_HI, 0.12)
	ring.set_border_width_all(6)
	ring.set_corner_radius_all(24)
	ring.anti_aliasing = true
	crest.draw.connect(func() -> void:
		ring.border_color.a = 0.3 if button.is_hovered() else 0.12
		crest.draw_style_box(ring, Rect2(Vector2(-6, -6), crest.size + Vector2(12, 12))))
	button.mouse_entered.connect(crest.queue_redraw)
	button.mouse_exited.connect(crest.queue_redraw)
	var texture := SocialKit.crest_texture(s.state.crest_of(s.session.self_id), 78)
	if texture != null:
		var glyph := TextureRect.new()
		glyph.texture = texture
		glyph.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		glyph.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		glyph.custom_minimum_size = Vector2(78, 78)
		glyph.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		glyph.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		glyph.mouse_filter = Control.MOUSE_FILTER_IGNORE
		crest.add_child(glyph)
	else:
		var trimmed := s.own_name().strip_edges()
		var letter := HudKit.label(trimmed.left(1).to_upper() if trimmed != "" else "?", HudKit.title_font, 56, Color.html(SocialKit.CREST_INK))
		letter.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		letter.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		letter.mouse_filter = Control.MOUSE_FILTER_IGNORE
		crest.add_child(letter)
	button.add_child(crest)
	var change := HudScreenRanksTight.mono_label("EDIT CREST", HudKit.GOLD, 11)
	HudKit.track(change, 1.1)
	change.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	change.position = Vector2(0, 124)
	change.size = Vector2(116, 16)
	change.mouse_filter = Control.MOUSE_FILTER_IGNORE
	button.add_child(change)
	return button


## "#10 / RANK" between two rules (.v2p-rank).
static func rank(s: HudScreenProfile) -> Control:
	var entry := s.entry()
	var frame := PanelContainer.new()
	var rules := HudKit.box(Color.TRANSPARENT, HudKit.LINE, 0)
	rules.set_border_width_all(0)
	rules.border_width_top = 1
	rules.border_width_bottom = 1
	rules.content_margin_left = 28
	rules.content_margin_right = 28
	rules.content_margin_top = 13
	rules.content_margin_bottom = 13
	frame.add_theme_stylebox_override("panel", rules)
	frame.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var column := HudKit.column(4)
	var figure_label := HudKit.label("#%d" % int(entry["rank"]) if entry.has("rank") else "—", HudKit.title_font, 40, HudKit.TEXT)
	figure_label.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	column.add_child(HudScreenRanksTight.of(figure_label, 40))
	var word := HudKit.mono("RANK" if entry.has("rank") else "UNRANKED", HudKit.MUTED, 10)
	HudKit.track(word, 1.4)
	word.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	column.add_child(HudScreenRanksTight.of(word, 15))
	frame.add_child(column)
	return frame


static func action(text: String, tip: String, disabled: bool, on_press: Callable) -> Button:
	var button := HudKit.plain_button(HudKit.WELL, HudKit.GILT, HudKit.GOLD, 6)
	button.text = text.to_upper()
	button.tooltip_text = tip
	button.disabled = disabled
	button.custom_minimum_size = Vector2(0, 42)
	button.add_theme_font_override("font", HudKit.title_font)
	button.add_theme_font_size_override("font_size", 13)
	HudKit.track(button, 1.3)
	button.add_theme_color_override("font_color", HudKit.TEXT)
	button.add_theme_color_override("font_hover_color", HudKit.GOLD_HI)
	button.add_theme_color_override("font_pressed_color", HudKit.GOLD_HI)
	button.add_theme_color_override("font_disabled_color", HudKit.MUTED)
	button.pressed.connect(on_press)
	return button


## Share profile / Stop sharing, the note and the link (shareHtml).
static func share_block(s: HudScreenProfile, column: VBoxContainer) -> void:
	var busy := String(s.share["pending"]) != ""
	var block := HudKit.column(8)
	block.add_child(action("Making link…" if s.share["pending"] == "share" else "Share profile", "Share a public web page of your House's contests, rating, charges and records", busy, share_start.bind(s)))
	if s.share["on"] or s.share["pending"] == "stop":
		block.add_child(action("Stopping…" if s.share["pending"] == "stop" else "Stop sharing", "Take your public House page down. The old link stops working", busy, share_stop.bind(s)))
	if String(s.share["note"]) != "":
		var said := HudKit.mono(String(s.share["note"]).to_upper(), HudKit.MUTED, 11)
		HudKit.track(said, 0.88)
		said.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		said.autowrap_mode = TextServer.AUTOWRAP_WORD
		said.custom_minimum_size.x = 40
		block.add_child(said)
	if String(s.share["link"]) != "":
		var link := HudKit.mono(String(s.share["link"]), HudKit.GOLD, 11)
		link.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		link.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
		link.custom_minimum_size.x = 40
		block.add_child(link)
	column.add_child(inset(block, 14))


static func share_done(s: HudScreenProfile, pending: String, note: String) -> void:
	s.share["pending"] = pending
	s.share["note"] = note
	s.host.refresh()


## POST /hq/public-profile/link makes (on first use) the public page's id.
static func share_start(s: HudScreenProfile) -> void:
	if s.api.token == "":
		share_done(s, "", "Sign in to share")
		return
	share_done(s, "share", "")
	s.api.post("/hq/public-profile/link", null, func(_code: int, reply: Variant) -> void:
		if reply is Dictionary and reply.get("ok") == true and reply.get("publicId") is String:
			s.share["on"] = true
			s.share["link"] = "%s/house.html?h=%s" % [PUBLIC_ORIGIN, String(reply["publicId"]).uri_encode()]
			DisplayServer.clipboard_set(String(s.share["link"]))
			share_done(s, "", "Link copied")
		elif reply is Dictionary and String(reply.get("error", "")) == "account_required":
			share_done(s, "", "Save your account to share")
		else:
			share_done(s, "", "Couldn't make the link. Try again"))


static func share_stop(s: HudScreenProfile) -> void:
	if s.api.token == "":
		share_done(s, "", "Sign in to stop sharing")
		return
	share_done(s, "stop", "")
	s.api.delete("/hq/public-profile/link", func(_code: int, reply: Variant) -> void:
		if reply is Dictionary and reply.get("ok") == true:
			s.share["on"] = false
			s.share["link"] = ""
			share_done(s, "", "Sharing stopped")
		else:
			share_done(s, "", "Couldn't stop sharing. Try again"))
