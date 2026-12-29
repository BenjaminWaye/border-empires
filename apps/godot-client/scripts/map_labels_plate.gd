class_name MapLabelsPlate
extends RefCounted
## One town nameplate: what it says (client-town-nameplate-model.ts) and the
## node that shows it (client-town-nameplates.ts + .css): a HUD v2 panel in
## miniature, flat ink, square corners, 1 px edge, the owner colour as a line
## along the bottom, the status in a small round bubble on the left.

const GROWTH_EPSILON := 0.001
const TIER_RANK := {"SETTLEMENT": 0, "TOWN": 1, "CITY": 2, "GREAT_CITY": 3, "METROPOLIS": 4}
const NAME_MAX_W := 150.0
const NAME_CHAR_W := 9.0
const PLATE_H := 32.0
const UNGARRISONED_TAG := "Not garrisoned"
const UNGARRISONED_TAG_W := 106.0
const UNFED_TAG := "Unfed"
const UNFED_TAG_W := 46.0
const FIX_CHAR_W := 7.0
const FIX_PAD_W := 22.0
## A capture mark after the plate, or the arrow on a "Not garrisoned ›" tag; captured plates rank first.
const CAPTURE_MARK_W := 24.0
const CAPTURE_TAG_ARROW_W := 12.0
const CAPTURE_MARK_RANK := 40
const CAPTURE_ICON := "simple/town-capture-report.svg"
const STATUS_ICON := {
	"ungarrisoned": "gold-96.png", "plots": "gold-96.png", "unfed": "food-96.png",
	"unruly": "resources/luxury-biota-96.png", "upgrade": "simple/town-upgrade.svg",
	"war": "simple/town-war.svg", "captured": "simple/town-captured-fist.svg",
}
const STRUCK := ["ungarrisoned", "plots", "unfed", "unruly"]
const INK := Color(15 / 255.0, 13 / 255.0, 10 / 255.0, 0.94)
const EDGE_OWN := Color("#8a6f35")
const EDGE_RIVAL := Color("#5a4828")
const NAME_OWN := Color("#ece2cc")
const NAME_RIVAL := Color("#a8997c")
const NAME_NEUTRAL := Color("#8f846d")
const POP := Color("#a8997c")
const POP_GROWING := Color("#8fd99a")
const POP_PAUSED := Color("#e0a845")
const AMBER := Color("#f0b04f")
const SHADOW := Color(0, 0, 0, 0.55)

static var _neutral_font: FontVariation


## townNameplateFor: {} when the tile shows no plate. `state` is the
## shared MapLabelsPlateState (null: no garrisons planned, plots, captures or fix).
static func model(tile: Dictionary, index: int, width: int, me: String, now_ms: float, state: MapLabelsPlateState) -> Dictionary:
	var town: Variant = tile.get("town")
	var tier := ""
	var name := ""
	if town is Dictionary:
		tier = String(town.get("populationTier", "SETTLEMENT"))
		name = String(town.get("name", ""))
	elif tile.has("townType"):
		tier = String(tile.get("townPopulationTier", "SETTLEMENT"))
		name = String(tile.get("townName", ""))
	else:
		return {}
	if String(tile.get("terrain", "")) != "LAND" or bool(tile.get("fogged", false)) or String(tile.get("visibilityState", "VISIBLE")) == "FOGGED":
		return {}
	var x := index % width
	var y := index / width
	var owner := String(tile.get("ownerId", ""))
	var own := me != "" and owner == me
	var status := own_status(tile, town, index, x, y, now_ms, state) if own else ""
	var population := -1
	if own and town is Dictionary and (town.get("population") is float or town.get("population") is int):
		population = int(round(float(town["population"])))
	var growth := ""
	if population >= 0:
		var blocker := growth_blocker(town, now_ms) if town is Dictionary else ""
		if status in ["ungarrisoned", "unfed", "war", "captured"] or (town is Dictionary and town.get("isFed") == false) or blocker in ["Nearby war", "Recently captured"]:
			growth = "paused"
		elif town is Dictionary and float(town.get("populationGrowthPerMinute", 0.0)) > GROWTH_EPSILON:
			growth = "growing"
	# captureMarkFor: an ungarrisoned town's tag becomes the button, any other gets a mark.
	var capture := ""
	if own and state != null and state.captures.has(index):
		capture = "tag" if status == "ungarrisoned" else "mark"
	var fix := state.fix_label() if status == "unfed" and state != null else ""
	return {
		"name": name if name != "" else "Town %d, %d" % [x, y],
		"owner": owner, "own": own, "status": status, "population": population, "growth": growth,
		"capture": capture, "fix": fix,
		"rank": (20 if own else 0) + (10 if status != "" else 0) + (5 if owner != "" else 0) + int(TIER_RANK.get(tier, 0)) + (CAPTURE_MARK_RANK if capture != "" else 0),
	}


## Same gates as the tile menu, in the web's order: not garrisoned (unless
## a garrison is on its way), unfed, plots to garrison, unruly, war, capture,
## upgrade.
static func own_status(tile: Dictionary, town: Variant, index: int, x: int, y: int, now_ms: float, state: MapLabelsPlateState) -> String:
	if not (town is Dictionary):
		return ""
	var held := String(tile.get("ownershipState", ""))
	if held == "FRONTIER" and not bool(tile.get("fogged", false)) and not (state != null and state.garrisoning.has("%d,%d" % [x, y])):
		return "ungarrisoned"
	var settled := held == "SETTLED"
	var settled_tier := String(town.get("populationTier", "SETTLEMENT")) != "SETTLEMENT"
	if settled and settled_tier and town.get("isFed") == false and float(town.get("goldPerMinute", 0.0)) <= 0.001 and float(town.get("populationGrowthPerMinute", 0.0)) <= 0.001:
		return "unfed"
	if settled and state != null and state.has_plots(tile, index):
		return "plots"
	if state != null and state.unruly.has("%d,%d" % [x, y]):
		return "unruly"
	var blocker := growth_blocker(town, now_ms)
	if blocker == "Nearby war":
		return "war"
	if blocker == "Recently captured":
		return "captured"
	var upgrade: Variant = town.get("nextPopulationTierUpgrade")
	if settled and settled_tier and upgrade is Dictionary and upgrade.get("available") == true:
		return "upgrade"
	return ""


## townGrowthBlocker.
static func growth_blocker(town: Dictionary, now_ms: float) -> String:
	if float(town.get("captureShockUntil", 0.0)) > now_ms:
		return "Recently captured"
	if float(town.get("nearbyWarPausedUntil", 0.0)) > now_ms:
		return "Nearby war"
	for modifier: Variant in town.get("growthModifiers", []):
		if modifier is Dictionary and float(modifier.get("deltaPerMinute", 0.0)) < 0.0:
			var label := String(modifier.get("label", ""))
			return "" if label == "Long time peace" else label
	return ""


## 940, 9.8k, 48k, 1.4M.
static func format_population(population: int) -> String:
	if population < 1000:
		return str(population)
	if population < 10000:
		return ("%.1f" % (population / 1000.0)).trim_suffix(".0") + "k"
	if population < 999500:
		return "%dk" % int(round(population / 1000.0))
	return ("%.1f" % (population / 1000000.0)).trim_suffix(".0") + "M"


## Upper-bound footprint in CSS px at scale 1, for the overlap cull.
static func footprint(plate: Dictionary) -> float:
	var status := String(plate["status"])
	var capture := String(plate.get("capture", ""))
	var fix := String(plate.get("fix", ""))
	return (CAPTURE_MARK_W if capture == "mark" else (CAPTURE_TAG_ARROW_W if capture == "tag" else 0.0)) \
		+ (FIX_PAD_W + (fix.length() + 2) * FIX_CHAR_W if fix != "" else 0.0) + 22.0 + minf(NAME_MAX_W, String(plate["name"]).length() * NAME_CHAR_W) + (22.0 if status != "" else 0.0) \
		+ (0.0 if int(plate["population"]) < 0 else 40.0) + (12.0 if String(plate["growth"]) != "" else 0.0) \
		+ (UNGARRISONED_TAG_W if status == "ungarrisoned" else 0.0) + (UNFED_TAG_W if status == "unfed" else 0.0)


## Builds the plate's node. The root is sized to its content; the caller
## places it by its bottom centre. on_fix / on_capture run when the unfed fix
## button or the capture mark is tapped (the only parts that take taps).
static func build(plate: Dictionary, owner_color: Color, on_fix := Callable(), on_capture := Callable()) -> Control:
	var own: bool = plate["own"]
	var status := String(plate["status"])
	var root := Control.new()
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", -6)
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	root.add_child(row)
	if status != "":
		row.add_child(_badge(status))
	var body := PanelContainer.new()
	body.mouse_filter = Control.MOUSE_FILTER_IGNORE
	body.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	body.custom_minimum_size.y = 24.0 if own else 21.0
	var style := StyleBoxFlat.new()
	style.bg_color = INK
	style.border_color = EDGE_OWN if own else EDGE_RIVAL
	style.set_border_width_all(1)
	style.content_margin_left = 12.0 if status != "" else 10.0
	style.content_margin_right = 10.0
	style.content_margin_bottom = 1.0
	style.shadow_color = SHADOW
	style.shadow_size = 4
	style.shadow_offset = Vector2(0, 4)
	body.add_theme_stylebox_override("panel", style)
	body.draw.connect(func() -> void:
		# box-shadow: inset 0 -2px 0 owner colour, inside the 1 px edge.
		body.draw_rect(Rect2(1.0, body.size.y - 3.0, body.size.x - 2.0, 2.0), owner_color))
	row.add_child(body)
	root.set_meta("body", body)
	var inner := HBoxContainer.new()
	inner.add_theme_constant_override("separation", 7)
	inner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	body.add_child(inner)
	inner.add_child(_name(String(plate["name"]), own, String(plate["owner"]) == ""))
	if int(plate["population"]) >= 0:
		inner.add_child(_population(int(plate["population"]), String(plate["growth"])))
	var capture := String(plate.get("capture", ""))
	if capture == "tag":
		var tag := _tag(UNGARRISONED_TAG + " ›", Color("#1c1206"), AMBER)
		MapLabelsPlateParts.tappable(tag, on_capture, "Capture report")
		inner.add_child(tag)
	elif status == "ungarrisoned":
		inner.add_child(_tag(UNGARRISONED_TAG, Color("#1c1206"), AMBER))
	elif status == "unfed":
		inner.add_child(_tag(UNFED_TAG, Color("#fff4ec"), Color("#c2412c")))
		if String(plate.get("fix", "")) != "":
			inner.add_child(MapLabelsPlateParts.fix_button(String(plate["fix"]), on_fix))
	if capture == "mark":
		var mark := MapLabelsPlateParts.capture_mark(CAPTURE_ICON, on_capture)
		row.add_child(mark)
	root.size = row.get_combined_minimum_size()
	row.size = root.size
	return root


static func _name(text: String, own: bool, neutral: bool) -> Label:
	var font: Font = HudKit.title_font
	if neutral:
		# font-style: italic on Cinzel, which has no italic face: the browser slants it.
		if _neutral_font == null:
			_neutral_font = FontVariation.new()
			_neutral_font.base_font = HudKit.title_font
			_neutral_font.variation_transform = Transform2D(Vector2(1, 0), Vector2(0.2, 1), Vector2.ZERO)
		font = _neutral_font
	var color := NAME_OWN if own else (NAME_NEUTRAL if neutral else NAME_RIVAL)
	var label := HudKit.label(text, font, 12 if own else 11, color)
	HudKit.track(label, 0.72 if own else 0.63)
	label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	label.clip_text = true
	# max-width 150px with an ellipsis; measured with the tracked face.
	var width := minf(NAME_MAX_W, label.get_theme_font("font").get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, 12 if own else 11).x + 1.0)
	label.custom_minimum_size = Vector2(width, 0)
	label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	label.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


static func _population(population: int, growth: String) -> HBoxContainer:
	var color := POP_GROWING if growth == "growing" else (POP_PAUSED if growth == "paused" else POP)
	var box := HBoxContainer.new()
	box.add_theme_constant_override("separation", 3)
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var label := HudKit.label(format_population(population), HudKit.mono_font, 11, color)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_child(label)
	if growth != "":
		var mark := Control.new()
		mark.custom_minimum_size = Vector2(8, 8)
		mark.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		mark.mouse_filter = Control.MOUSE_FILTER_IGNORE
		mark.draw.connect(func() -> void:
			var s := mark.size.x / 10.0
			if growth == "growing":
				mark.draw_colored_polygon(PackedVector2Array([Vector2(5, 1.5) * s, Vector2(9, 8.5) * s, Vector2(1, 8.5) * s]), color)
			else:
				mark.draw_rect(Rect2(Vector2(2, 1.5) * s, Vector2(2.2, 7) * s), color)
				mark.draw_rect(Rect2(Vector2(5.8, 1.5) * s, Vector2(2.2, 7) * s), color))
		box.add_child(mark)
	return box


static func _tag(text: String, ink: Color, fill: Color) -> Label:
	var label := HudKit.label(text.to_upper(), HudKit.mono_bold_font, 10, ink)
	HudKit.track(label, 0.38)
	var style := StyleBoxFlat.new()
	style.bg_color = fill
	style.content_margin_left = 5
	style.content_margin_right = 5
	style.content_margin_top = 2
	style.content_margin_bottom = 2
	label.add_theme_stylebox_override("normal", style)
	label.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


static func _badge(status: String) -> Panel:
	var badge := Panel.new()
	badge.custom_minimum_size = Vector2(28, 28)
	badge.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	badge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	badge.z_index = 1
	var style := StyleBoxFlat.new()
	style.bg_color = Color("#16130e")
	style.border_color = AMBER if status == "ungarrisoned" else EDGE_OWN
	style.set_border_width_all(1)
	style.set_corner_radius_all(14)
	style.anti_aliasing = true
	style.shadow_color = SHADOW
	style.shadow_size = 4
	style.shadow_offset = Vector2(0, 4)
	if status == "ungarrisoned":
		# The amber ring: box-shadow 0 0 0 2px rgba(240,176,79,.35).
		badge.draw.connect(func() -> void: badge.draw_arc(Vector2(14, 14), 15.0, 0.0, TAU, 32, Color(AMBER, 0.35), 2.0, true))
	badge.add_theme_stylebox_override("panel", style)
	var icon := HudKit.icon(String(STATUS_ICON[status]), 17)
	icon.position = Vector2(5.5, 5.5)
	icon.size = Vector2(17, 17)
	badge.add_child(icon)
	if status in STRUCK:
		var slash := Control.new()
		slash.position = icon.position
		slash.size = icon.size
		slash.mouse_filter = Control.MOUSE_FILTER_IGNORE
		slash.draw.connect(func() -> void:
			var k := 17.0 / 24.0
			slash.draw_line(Vector2(5, 19) * k, Vector2(19, 5) * k, Color("#2a0805"), 5.0 * k, true)
			slash.draw_line(Vector2(5, 19) * k, Vector2(19, 5) * k, Color("#e5412c"), 2.8 * k, true))
		badge.add_child(slash)
	return badge
