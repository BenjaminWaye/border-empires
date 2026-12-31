class_name WaystationCard
extends FullscreenCard
## The Waystation reward card (client-waystation-activation.ts): pictures of
## what was found on a dimmed map, an amount at most; pressing one opens its
## name, one short line and what can be done with it (owner, 2026-12-28).

const RESOURCE := {"FOOD": "Food", "TITANIUM": "Titanium", "CRYSTAL": "Crystal", "UMBRITE": "Umbrite"}
const ART := {"GOLD": "gold-96.png", "FOOD": "food-96.png", "TITANIUM": "resources/titanium-96.png", "CRYSTAL": "resources/crystal-96.png", "UMBRITE": "resources/umbrite-96.png",
	"MANPOWER": "simple/military.svg", "POPULATION": "simple/towns.svg", "TECH": "simple/manifest.svg", "VISION": "simple/lens.svg"}
## Shared config: WAYSTATION_VISION_REVEAL_TTL_MS, WAYSTATION_POP_BURST,
## WAYSTATION_MANPOWER_GRANT.
const VISION_MINUTES := 5
const POP_BURST := 5000
const MANPOWER_GRANT := 1000
## Room kept under the pictures, so opening the details moves nothing.
const ABOUT_HEIGHT := 132.0

## An action on one reward took the player away with the other unread
## (WaystationWatch brings the card back). `looking`: to the map, not a screen.
signal left_unread(looking: bool)

static var _finds := {}

## buildWaystationActivationInfo's fields, plus "jump" and "view_tech"
## Callables, "find": a look found here (WaystationWatch), and "read": which
## details were opened, by the reward's "keep". Each may be absent.
var info := {}
var _row := HBoxContainer.new()
var _about := PanelContainer.new()
var _medals: Array[WaystationMedal] = []


static func make(card_info: Dictionary) -> WaystationCard:
	var card := WaystationCard.new()
	card.info = card_info
	return card


## The looks a waystation can hold (tools/export-waystation-finds.mts).
static func finds() -> Dictionary:
	if _finds.is_empty():
		_finds = JSON.parse_string(FileAccess.get_file_as_string("res://data/waystation_finds.json"))
	return _finds


## The reward: {name, line, art, amount, action}, or {} when nothing was granted.
static func reward(i: Dictionary) -> Dictionary:
	var effect := String(i.get("grantedEffect", ""))
	var resource := String(RESOURCE.get(String(i.get("grantedResource", "")), ""))
	var out := {"art": ART.get(effect, ""), "amount": "", "action": ""}
	match effect:
		"VISION":
			var town := bool(i.get("revealedTown", false))
			out.merge({"name": "A town, spotted" if town else "The land around, charted", "line": "In sight for %d min, then it stays on your map." % VISION_MINUTES})
			out["action"] = "Go there" if town else ""
		"POPULATION":
			var town_name := String(i.get("grantedTownName", ""))
			out.merge({"name": "+%s Population" % FlowKit.number(POP_BURST), "line": "Moved to %s." % (town_name if town_name != "" else "your nearest town")})
			out["amount"] = "+" + FlowKit.number(POP_BURST)
			out["action"] = "Go there" if i.has("grantedTownX") and i.has("grantedTownY") else ""
		"TECH":
			if String(i.get("grantedTechName", "")) == "":
				return {}
			out.merge({"name": String(i["grantedTechName"]), "line": "Commissioned at no cost."})
			out["action"] = "Open" if String(i.get("grantedTechId", "")) != "" else ""
		"RESOURCE_TILE", "RESOURCE_SLOT":
			if resource == "":
				return {}
			var site := effect == "RESOURCE_TILE"
			out.merge({"name": "%s site" % resource if site else "+1 %s slot" % resource, "line": "Where the waystation stood." if site else "Added to your supply."})
			out["art"] = ART[String(i["grantedResource"])]
			out["amount"] = "" if site else "+1"
		"GOLD":
			var gold := float(i.get("grantedGold", 0))
			if gold == 0.0:
				return {}
			out.merge({"name": "+%s Coin" % FlowKit.number(gold), "line": "Added to your treasury."})
			out["amount"] = "+" + FlowKit.number(gold)
		"MANPOWER":
			out["amount"] = "+" + FlowKit.number(float(i.get("grantedManpower", MANPOWER_GRANT)))
			out.merge({"name": out["amount"] + " Manpower", "line": "Can go over your cap."})
		_:
			return {}
	return out


## A look found here, as a second reward. Crests get no Wear: the crest picker
## here doesn't list the found ones yet.
static func find_reward(find: Dictionary) -> Dictionary:
	var entry: Dictionary = finds().get(String(find.get("cosmeticId", "")), {})
	if entry.is_empty():
		return {}
	return {"name": String(entry["label"]), "line": "Save your empire to keep it." if bool(find.get("guest", false)) else "Yours to keep.", "amount": "",
		"art": "", "keep": true, "action": "Wear" if String(entry["slot"]) != "crest" else ""}


## The found look's picture: a crest in the House colour, or its still.
static func find_texture(find: Dictionary) -> Texture2D:
	var id := String(find.get("cosmeticId", ""))
	var entry: Dictionary = finds().get(id, {})
	if String(entry.get("slot", "")) == "crest":
		var color: Color = find.get("color", Color("38b000"))
		return svg_texture(String(entry["light" if color.srgb_to_linear().get_luminance() > 0.55 else "dark"]).replace("FIELD", "#" + color.to_html(false)), 4.0)
	var path := "res://icons/looks/%s.webp" % id
	if not ResourceLoader.exists(path):
		return null
	var still: Texture2D = load(path)
	if String(entry.get("slot", "")) != "musterFlag":
		return still
	# A standard is tall: its banner fills the disc, the pole and base are left out.
	var banner := AtlasTexture.new()
	var side := still.get_height() * 0.52
	banner.atlas = still
	banner.region = Rect2((still.get_width() - side) * 0.5, still.get_height() * 0.01, side, side)
	return banner


func _build() -> void:
	max_width = 420.0
	use_shadows([] as Array[CardShadow])
	modal.add_theme_stylebox_override("panel", StyleBoxEmpty.new())
	modal.clip_children = CanvasItem.CLIP_CHILDREN_DISABLED  # the rays reach past the pictures
	modal.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.add_theme_constant_override("separation", 14)
	_row.alignment = BoxContainer.ALIGNMENT_CENTER
	_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_row.add_theme_constant_override("separation", 28)
	column.add_child(_row)
	var room := Control.new()
	room.custom_minimum_size.y = ABOUT_HEIGHT
	room.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_about.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	_about.visible = false
	room.add_child(_about)
	column.add_child(room)
	var own := reward(info)
	_add(own, HudKit.icon(String(own.get("art", "")), 124).texture, false)
	if info.get("find") is Dictionary:
		add_find(info["find"])
	if info.has("read") and _unread() != null:
		_toggle(_unread())  # back for the one not read yet
	# The ✕ sits in the screen's corner, not on a card edge.
	var close := add_close()
	_close = null
	close.reparent(self, false)
	close.custom_minimum_size = Vector2(44, 44)
	close.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	close.offset_left = -58
	close.offset_right = -14
	close.offset_top = 14
	close.offset_bottom = 58


## A COSMETIC_FOUND for this tile: its picture joins the reward's.
func add_find(find: Dictionary) -> void:
	info["find"] = find
	var found := find_reward(find)
	if not found.is_empty():
		_add(found, find_texture(find), String(finds()[String(find["cosmeticId"])]["slot"]) != "crest")


func _add(what: Dictionary, texture: Texture2D, fills: bool) -> void:
	var medal := WaystationMedal.make(what, texture, fills)
	_medals.append(medal)
	_row.add_child(medal)
	for each in _medals:
		each.fit(168.0 if _medals.size() == 1 else 140.0)
	medal.button.pressed.connect(press(func() -> void: _toggle(medal)))


## Pressing a picture opens its details in place of the other's; again closes them.
func _toggle(medal: WaystationMedal) -> void:
	var opening := not medal.open
	for each in _medals:
		each.open = opening and each == medal
		each.queue_redraw()
	_about.visible = opening
	for child in _about.get_children():
		child.queue_free()
	if not opening:
		return
	info.get_or_add("read", {})[bool(medal.what.get("keep", false))] = true
	var tone := Color(medal.edge(), 0.45)
	_about.add_theme_stylebox_override("panel", FlowKit.box(Color(16 / 255.0, 11 / 255.0, 6 / 255.0, 0.94), tone, 14))
	var lines := VBoxContainer.new()
	lines.add_theme_constant_override("separation", 4)
	for entry: Array in [[String(medal.what["name"]), 17, INK, 700], [String(medal.what["line"]), 14, BODY, 400]]:
		var line := wrapped(entry[0], entry[1], entry[2], entry[3])
		line.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		lines.add_child(line)
	if String(medal.what["action"]) != "":
		var button := _jump_button(String(medal.what["action"]), _press_action.bind(medal))
		if bool(medal.what.get("keep", false)):
			button.pressed.connect(func() -> void:
				button.text = "Wearing"
				button.disabled = true)
		button.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		lines.add_child(button)
	_about.add_child(padded(lines, 16, 10, 16, 10))


## The first reward whose details were never opened, or null.
func _unread() -> WaystationMedal:
	for each in _medals:
		if not (info.get("read", {}) as Dictionary).has(bool(each.what.get("keep", false))):
			return each
	return null


## Wear leaves the card up ("Go there" was lost with it); Open and Go there
## close it, and it comes back for a reward still unread.
func _press_action(medal: WaystationMedal) -> void:
	_act(medal)
	if bool(medal.what.get("keep", false)):
		return
	dismiss()
	if _unread() != null:
		left_unread.emit(String(medal.what["action"]) == "Go there")


func _act(medal: WaystationMedal) -> void:
	var does: Variant = info.get("jump")
	if bool(medal.what.get("keep", false)):
		does = info["find"].get("wear")
	elif String(info.get("grantedEffect", "")) == "TECH":
		does = info.get("view_tech")
		if does is Callable:
			does = (does as Callable).bind(String(info["grantedTechId"]))
	if does is Callable:
		(does as Callable).call()


## The details' button: 10/18 padding, radius 12, a warm wash.
func _jump_button(label: String, action: Callable) -> Button:
	var button := Button.new()
	button.text = label
	button.focus_mode = Control.FOCUS_NONE
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	button.add_theme_font_override("font", font(800))
	button.add_theme_font_size_override("font_size", 14)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		button.add_theme_color_override(key, Color("ffe6b8"))
	for state: String in ["normal", "hover", "pressed"]:
		var lift := 0.1 if state != "normal" else 0.0
		var face := FlowGradientBox.make(Color(1.0, 214 / 255.0, 148 / 255.0, 0.22 + lift), Color(214 / 255.0, 150 / 255.0, 68 / 255.0, 0.14 + lift * 0.8), Color(1.0, 214 / 255.0, 148 / 255.0, 0.5), 12, 18, 10)
		button.add_theme_stylebox_override(state, face)
	button.pressed.connect(press(action))
	return button
