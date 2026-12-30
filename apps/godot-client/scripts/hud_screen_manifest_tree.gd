class_name HudScreenManifestTree
extends Control
## The Manifest tree (.v2m-tree): a band per lane, a column per tier, cards
## joined by connector lines. Laid out and drawn to the web's own pixel
## figures (manifestLayout and the .v2m-* rules in client-hud-v2-screens.css).

signal picked(id: String)
signal lane_toggled(branch: String)

const CARD_W := 240.0
const CARD_H := 36.0
const COL_GAP := 16.0
const LEFT := 120.0
const ROW := 42.0
const TOP := 34.0
const BAND_PAD := 8.0
const CLOSED_H := 34.0
const MAX_CARD_ICONS := 2

const BAND_DARK := Color(0, 0, 0, 0.3)
const BAND_LIGHT := Color(1, 0.941, 0.824, 0.04)
const BAND_EDGE := Color(0.353, 0.282, 0.157, 0.6)
const SHADE := Color(0, 0, 0, 0.35)
const SEG := {"locked": Color(0.29, 0.247, 0.173), "path": HudKit.GOLD, "owned": HudKit.GREEN}
const FILL := {"owned": Color(0.184, 0.353, 0.2, 0.96), "available": Color(0.173, 0.29, 0.42, 0.96), "locked": Color(0.114, 0.098, 0.075)}
const RIM := {"owned": HudKit.GREEN, "available": HudKit.BLUE, "locked": HudKit.LINE}
const ICON_RIM := {"structure": HudKit.GOLD, "ability": Color(0.498, 0.769, 0.839), "resource": Color(0.788, 0.698, 0.416)}
const ICON_SIZE := {"structure": 20, "ability": 18, "resource": 16}
const AVAILABLE_HI := Color(0.624, 0.757, 0.918)

static var name_font: FontFile = load("res://fonts/spectral-latin-600-normal.woff2")
static var _hatch: Texture2D

var techs: Array = []
var owned: Array = []
var choices: Array = []
var closed: Array = []
var selected := ""
var afc_tier := 0
var plan := {}
var _pressed := Vector2.INF


func _init() -> void:
	mouse_filter = Control.MOUSE_FILTER_PASS
	size_flags_horizontal = Control.SIZE_EXPAND_FILL
	resized.connect(queue_redraw)


func show_tree(catalog: Array, owned_ids: Array, choice_ids: Array, closed_lanes: Array, selected_id: String) -> void:
	techs = catalog.filter(func(tech: Variant) -> bool: return tech is Dictionary)
	owned = owned_ids
	choices = choice_ids
	closed = closed_lanes
	selected = selected_id
	afc_tier = 0
	for tech: Dictionary in techs:
		if tech.get("id") in owned:
			afc_tier = maxi(afc_tier, int(tech.get("tier", 0)))
	plan = layout(techs, owned, closed, choices)
	custom_minimum_size = Vector2(plan["width"], plan["height"])
	queue_redraw()


static func col_x(tier: int) -> float:
	return LEFT + (tier - 1) * (CARD_W + COL_GAP)


## manifestLayout: one band per lane, a column per tier, children ordered
## under their parents.
static func layout(catalog: Array, owned_ids: Array, closed_lanes: Array, choice_ids: Array) -> Dictionary:
	var by_id := {}
	var tiers := 1
	for tech: Dictionary in catalog:
		by_id[String(tech.get("id", ""))] = tech
		tiers = maxi(tiers, int(tech.get("tier", 1)))
	var lane_defs: Array = HudScreenManifestData.LANES.duplicate()
	if catalog.any(func(tech: Dictionary) -> bool: return HudScreenManifestData.lane_of(tech) == "other"):
		lane_defs.append(["other", "Other"])
	var nodes := {}
	var lanes: Array = []
	var by_name := func(a: Dictionary, b: Dictionary) -> bool: return String(a.get("name", "")).nocasecmp_to(String(b.get("name", ""))) < 0
	var y := TOP
	for lane: Array in lane_defs:
		var items: Array = catalog.filter(func(tech: Dictionary) -> bool: return HudScreenManifestData.lane_of(tech) == lane[0])
		if items.is_empty():
			continue
		var sorted := items.duplicate()
		sorted.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
			return int(a.get("tier", 0)) < int(b.get("tier", 0)) if int(a.get("tier", 0)) != int(b.get("tier", 0)) else by_name.call(a, b))
		var pips: Array = sorted.map(func(tech: Dictionary) -> String: return HudScreenManifestData.state_of(tech, owned_ids, choice_ids))
		var row := {"branch": lane[0], "name": lane[1], "y": y, "closed": lane[0] in closed_lanes, "owned": pips.count("owned"), "available": pips.count("available"), "total": items.size(), "pips": pips}
		if row["closed"]:
			row["height"] = CLOSED_H
			lanes.append(row)
			y += CLOSED_H + 4.0
			continue
		var rows := 0
		for tier in range(1, tiers + 1):
			var column: Array = items.filter(func(tech: Dictionary) -> bool: return int(tech.get("tier", 0)) == tier)
			var parent_y := func(tech: Dictionary) -> float:
				var total := 0.0
				var count := 0
				for parent: Variant in HudScreenManifestData.prereqs(tech):
					if nodes.has(parent):
						total += nodes[parent].y
						count += 1
				return total / count if count > 0 else 0.0
			var same_tier_parent := func(tech: Dictionary) -> String:
				for parent: Variant in HudScreenManifestData.prereqs(tech):
					if by_id.has(parent) and int(by_id[parent].get("tier", 0)) == tier:
						return String(parent)
				return ""
			var ordered: Array = column.filter(func(tech: Dictionary) -> bool: return same_tier_parent.call(tech) == "")
			ordered.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
				var ay: float = parent_y.call(a)
				var by: float = parent_y.call(b)
				return ay < by if not is_equal_approx(ay, by) else by_name.call(a, b))
			for child: Dictionary in column:
				var parent: String = same_tier_parent.call(child)
				if parent == "":
					continue
				var at := -1
				for i in ordered.size():
					if String(ordered[i].get("id", "")) == parent:
						at = i
				ordered.insert(ordered.size() if at < 0 else at + 1, child)
			for i in ordered.size():
				nodes[String(ordered[i].get("id", ""))] = Vector2(col_x(tier), y + BAND_PAD + i * ROW)
			rows = maxi(rows, ordered.size())
		row["height"] = rows * ROW + BAND_PAD * 2.0 - 6.0
		lanes.append(row)
		y += row["height"] + 4.0
	var segments: Array = []
	var line := func(x: float, top: float, w: float, h: float, tone: String) -> void:
		segments.append([Rect2(round(x), round(top), maxf(2.0, round(w)), maxf(2.0, round(h))), tone])
	for tech: Dictionary in catalog:
		var id := String(tech.get("id", ""))
		if not nodes.has(id):
			continue
		var b: Vector2 = nodes[id]
		for parent_id: Variant in HudScreenManifestData.prereqs(tech):
			if not nodes.has(parent_id) or not by_id.has(parent_id):
				continue
			var a: Vector2 = nodes[parent_id]
			var tone := "locked"
			if parent_id in owned_ids:
				tone = "owned" if id in owned_ids else "path"
			var ay := a.y + CARD_H / 2.0
			var by := b.y + CARD_H / 2.0
			if int(by_id[parent_id].get("tier", 0)) == int(tech.get("tier", 0)):
				line.call(a.x + CARD_W, ay, 8, 2, tone)
				line.call(a.x + CARD_W + 8.0, minf(ay, by), 2, absf(by - ay) + 2.0, tone)
				line.call(b.x + CARD_W, by, 8, 2, tone)
				continue
			var mx := b.x - 12.0
			line.call(a.x + CARD_W, ay, mx - (a.x + CARD_W), 2, tone)
			line.call(mx, minf(ay, by), 2, absf(by - ay) + 2.0, tone)
			line.call(mx, by, b.x - mx, 2, tone)
	return {"lanes": lanes, "nodes": nodes, "segments": segments, "tiers": tiers, "width": col_x(tiers) + CARD_W + 4.0, "height": y + 8.0}


## .v2m-tree is centred in its scroller (margin: 0 auto).
func origin() -> Vector2:
	return Vector2(maxf(0.0, floorf((size.x - float(plan.get("width", 0.0))) * 0.5)), 0)


func _draw() -> void:
	if plan.is_empty():
		return
	var at := origin()
	draw_set_transform(at)
	for tier in range(1, int(plan["tiers"]) + 1):
		var x := col_x(tier)
		draw_rect(Rect2(x, 27, CARD_W, 1), HudKit.EDGE)
		text(self, HudKit.title_font, 15, HudScreenManifestData.roman(tier), Rect2(x, 0, CARD_W, 21), HudKit.GOLD)
		var count := techs.filter(func(tech: Dictionary) -> bool: return int(tech.get("tier", 0)) == tier).size()
		var open := tier <= afc_tier
		var label := ("AFC %s ✓" if open else "Opens AFC %s") % HudScreenManifestData.roman(tier)
		text(self, HudKit.mono_font, 11, "%s · %d" % [label, count], Rect2(x, 3, CARD_W, 16), HudKit.GREEN if open else HudKit.TAN, HORIZONTAL_ALIGNMENT_RIGHT)
	# .v2m-band:nth-of-type(2n): the tier heads and closed-lane summaries are divs too.
	var div := int(plan["tiers"])
	for lane: Dictionary in plan["lanes"]:
		div += 1
		var y: float = lane["y"]
		draw_rect(Rect2(0, y, plan["width"], lane["height"]), BAND_LIGHT if div % 2 == 0 else BAND_DARK)
		draw_rect(Rect2(0, y, plan["width"], 1), BAND_EDGE)
		text(self, HudKit.mono_bold_font, 10, "▸" if lane["closed"] else "▾", Rect2(8, y + 5, 10, 24), HudKit.GOLD)
		text(self, HudKit.title_font, 13, lane["name"], Rect2(24, y + 5, 96, 24), HudKit.GOLD, HORIZONTAL_ALIGNMENT_LEFT, 1)
		if lane["closed"]:
			div += 1
			_summary(lane, y + 5.0)
	for segment: Array in plan["segments"]:
		draw_rect(segment[0], SEG[segment[1]])
	for tech: Dictionary in techs:
		var id := String(tech.get("id", ""))
		if plan["nodes"].has(id):
			_card(tech, plan["nodes"][id])
	draw_set_transform(Vector2.ZERO)


## .v2m-lane-sum: "1 / 6 commissioned", "3 available" and a pip per Manifest.
func _summary(lane: Dictionary, y: float) -> void:
	var x := 130.0
	var box := Rect2(x, y, 400, 24)
	for part: Array in [[str(lane["owned"]), HudKit.GREEN_HI, true], [" / %d commissioned" % lane["total"], HudKit.TAN, false], ["", HudKit.TAN, false], [str(lane["available"]), AVAILABLE_HI, true], [" available", HudKit.TAN, false], ["", HudKit.TAN, false]]:
		if part[0] == "":
			box.position.x += 14.0
			continue
		var font: Font = HudKit.mono_bold_font if part[2] else HudKit.mono_font
		text(self, font, 11, part[0], box, part[1])
		box.position.x += font.get_string_size(part[0], HORIZONTAL_ALIGNMENT_LEFT, -1, 11).x
	for state: String in lane["pips"]:
		pip(self, Vector2(box.position.x, y + 6.5), state)
		box.position.x += 14.0


func _card(tech: Dictionary, at: Vector2) -> void:
	var state := HudScreenManifestData.state_of(tech, owned, choices)
	var rect := Rect2(at, Vector2(CARD_W, CARD_H))
	frame(self, rect, FILL[state], RIM[state])
	if String(tech.get("id", "")) == selected:
		draw_rect(rect.grow(2), HudKit.GOLD_HI, false, 2.0)
	draw_rect(Rect2(at.x + 1, at.y + 1, 34, 34), SHADE)
	draw_rect(Rect2(at.x + 35, at.y + 1, 1, 34), Color(0, 0, 0, 0.4))
	text(self, HudKit.mono_font, 9, String(HudScreenManifestData.CATEGORY_TAG.get(String(tech.get("manifestCategory", "")), "")), Rect2(at.x + 1, at.y + 1, 34, 34), HudKit.TEXT, HORIZONTAL_ALIGNMENT_CENTER)
	var unlocks := HudScreenManifestData.unlocks(tech)
	var shown: Array = unlocks.slice(0, MAX_CARD_ICONS)
	var slots := shown.size() + (1 if unlocks.size() > MAX_CARD_ICONS else 0)
	var icons_width := slots * 24.0 + maxf(slots - 1, 0) * 2.0 + (12.0 + (2.0 if slots > 0 else 0.0) if state == "owned" else 0.0) + 5.0
	var x := at.x + CARD_W - 1.0 - icons_width
	# 13.5px (.v2m-name): drawn at 27 and halved, as font sizes are whole numbers.
	draw_set_transform(origin() + Vector2(at.x + 42.0, at.y + 1.0), 0.0, Vector2(0.5, 0.5))
	var name_lines := name_block(HudScreenManifestData.short_name(String(tech.get("name", ""))), (x - at.x - 48.0) * 2.0)
	name_lines.draw(get_canvas_item(), Vector2(0, roundf((68.0 - name_lines.get_size().y) * 0.5)), HudKit.TAN if state == "locked" else HudKit.TEXT)
	draw_set_transform(origin())
	for unlock: Dictionary in shown:
		icon(self, Vector2(x, at.y + 6.0), unlock)
		x += 26.0
	if unlocks.size() > MAX_CARD_ICONS:
		frame(self, Rect2(x, at.y + 6.0, 24, 24), SHADE, HudKit.LINE)
		text(self, HudKit.mono_font, 9, "+%d" % (unlocks.size() - MAX_CARD_ICONS), Rect2(x, at.y + 6.0, 24, 24), HudKit.TAN, HORIZONTAL_ALIGNMENT_CENTER)
		x += 26.0
	if state == "owned":
		text(self, HudKit.body_regular_font, 12, "✓", Rect2(x, at.y + 1.0, 12, 34), HudKit.GREEN_HI, HORIZONTAL_ALIGNMENT_CENTER)


## A card's name on up to two lines (.v2m-name), a little smaller on two: on one, long names were cut mid-letter at
## the icons. Sizes are doubled, as the caller halves them.
static func name_block(value: String, width: float) -> TextParagraph:
	var block := _name_block(value, width, 27)
	return block if block.get_line_count() == 1 else _name_block(value, width, 24)


static func _name_block(value: String, width: float, px: int) -> TextParagraph:
	var block := TextParagraph.new()
	block.add_string(value, name_font, px)
	block.width = width
	block.max_lines_visible = 2
	block.line_spacing = -8.0
	block.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	return block


## A filled box with a 1px border inside its edge (CSS border-box).
static func frame(canvas: CanvasItem, rect: Rect2, fill: Color, border: Color) -> void:
	canvas.draw_rect(rect.grow(-1), fill)
	canvas.draw_rect(Rect2(rect.position, Vector2(rect.size.x, 1)), border)
	canvas.draw_rect(Rect2(rect.position.x, rect.end.y - 1, rect.size.x, 1), border)
	canvas.draw_rect(Rect2(rect.position.x, rect.position.y + 1, 1, rect.size.y - 2), border)
	canvas.draw_rect(Rect2(rect.end.x - 1, rect.position.y + 1, 1, rect.size.y - 2), border)


## One line of text centred vertically in `box`, cut to its width when `clip`
## is set. `spacing` is CSS letter-spacing in whole pixels.
static func text(canvas: CanvasItem, font: Font, px: int, value: String, box: Rect2, color: Color, align := HORIZONTAL_ALIGNMENT_LEFT, spacing := 0, clip := false) -> void:
	if value == "":
		return
	var line := TextLine.new()
	var face := font
	if spacing != 0:
		var spaced := FontVariation.new()
		spaced.base_font = font
		spaced.spacing_glyph = spacing
		face = spaced
	line.add_string(value, face, px)
	if clip:
		line.width = box.size.x
		# .v2m-name is a flex box, so the web cuts the name with no ellipsis.
		line.text_overrun_behavior = TextServer.OVERRUN_TRIM_CHAR
	var wide := line.get_line_width()
	var x := box.position.x
	if align == HORIZONTAL_ALIGNMENT_RIGHT:
		x = box.end.x - wide
	elif align == HORIZONTAL_ALIGNMENT_CENTER:
		x = box.position.x + (box.size.x - wide) * 0.5
	line.draw(canvas.get_canvas_item(), Vector2(roundf(x), roundf(box.position.y + (box.size.y - line.get_size().y) * 0.5)), color)


## .v2m-ico: a 24px framed slot holding the unlock's art.
static func icon(canvas: CanvasItem, at: Vector2, unlock: Dictionary) -> void:
	var kind := String(unlock["kind"])
	frame(canvas, Rect2(at, Vector2(24, 24)), SHADE, ICON_RIM[kind])
	var pixels: int = ICON_SIZE[kind]
	var texture := HudScreenManifestData.art(unlock.get("art"), unlock.get("crop"), pixels)
	if texture == null:
		text(canvas, HudKit.mono_bold_font, 8, String(unlock["label"]).substr(0, 2), Rect2(at, Vector2(24, 24)), HudKit.GOLD, HORIZONTAL_ALIGNMENT_CENTER)
		return
	var fit := Vector2(texture.get_size()) * (pixels / maxf(texture.get_width(), texture.get_height()))
	canvas.draw_texture_rect(texture, Rect2(at + (Vector2(24, 24) - fit) * 0.5, fit), false)


## The 11px state mark of the legend and closed lanes: a ticked box, a hollow
## ring, a hatched box.
static func pip(canvas: CanvasItem, at: Vector2, state: String) -> void:
	var rect := Rect2(at, Vector2(11, 11))
	match state:
		"owned":
			frame(canvas, rect, Color(0.184, 0.353, 0.2), HudKit.GREEN)
			text(canvas, HudKit.mono_bold_font, 9, "✓", rect, Color(0.91, 0.961, 0.894), HORIZONTAL_ALIGNMENT_CENTER)
		"available":
			canvas.draw_arc(at + Vector2(5.5, 5.5), 4.5, 0.0, TAU, 24, HudKit.BLUE, 2.0, true)
		_:
			if _hatch == null:
				var image := Image.create(9, 9, false, Image.FORMAT_RGBA8)
				for y in 9:
					for x in 9:
						image.set_pixel(x, y, Color(0.42, 0.369, 0.286) if (x - y + 90) % 4 == 3 else Color(0.165, 0.141, 0.106))
				_hatch = ImageTexture.create_from_image(image)
			frame(canvas, rect, Color.TRANSPARENT, HudKit.EDGE)
			canvas.draw_texture(_hatch, at + Vector2(1, 1))


func _hit(point: Vector2) -> Dictionary:
	var local := point - origin()
	for lane: Dictionary in plan.get("lanes", []):
		if Rect2(4, lane["y"] + 5.0, 116, 24).has_point(local):
			return {"lane": lane["branch"]}
	for id: String in plan.get("nodes", {}):
		if Rect2(plan["nodes"][id], Vector2(CARD_W, CARD_H)).has_point(local):
			return {"node": id}
	return {}


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion:
		mouse_default_cursor_shape = Control.CURSOR_ARROW if _hit(event.position).is_empty() else Control.CURSOR_POINTING_HAND
	if not (event is InputEventMouseButton) or event.button_index != MOUSE_BUTTON_LEFT:
		return
	if event.pressed:
		_pressed = event.global_position
		return
	# A drag scrolls the tree; only a tap picks.
	if _pressed.distance_to(event.global_position) > 10.0:
		return
	var hit := _hit(event.position)
	if hit.has("lane"):
		lane_toggled.emit(hit["lane"])
	elif hit.has("node"):
		picked.emit(hit["node"])


func _get_tooltip(at_position: Vector2) -> String:
	var hit := _hit(at_position)
	if hit.has("node"):
		for tech: Dictionary in techs:
			if String(tech.get("id", "")) == hit["node"]:
				return String(tech.get("name", ""))
	return ""
