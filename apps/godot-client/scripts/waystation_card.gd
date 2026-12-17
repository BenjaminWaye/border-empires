class_name WaystationCard
extends FullscreenCard
## "WAYSTATION ACTIVATED" (client-waystation-activation.ts): the rig hero
## with the tile's coordinates, the ✕, one line of what the waystation did
## and the reward line; a Jump button for a revealed town or the town that
## got the population; the TECH reward's line opens that Manifest.

const RESOURCE := {"FOOD": "Food", "TITANIUM": "Titanium", "CRYSTAL": "Crystal", "UMBRITE": "Umbrite"}
## Shared config: WAYSTATION_VISION_REVEAL_TTL_MS, WAYSTATION_POP_BURST,
## WAYSTATION_MANPOWER_GRANT.
const VISION_MINUTES := 5
const POP_BURST := 5000
const MANPOWER_GRANT := 1000

## buildWaystationActivationInfo's fields, plus "jump" and "view_tech"
## Callables (either may be absent).
var info := {}


static func make(card_info: Dictionary) -> WaystationCard:
	var card := WaystationCard.new()
	card.info = card_info
	return card


## The "why am I seeing this" line, or "" when nothing was granted.
static func narrative(i: Dictionary) -> String:
	match String(i.get("grantedEffect", "")):
		"VISION":
			return "Scouts stationed at the waystation spotted a nearby settlement and are watching it for a few minutes. It stays on your maps after they leave." if bool(i.get("revealedTown", false)) \
				else "Scouts stationed at the waystation are surveying the surrounding land for a few minutes and charting it for you."
		"POPULATION":
			var town := String(i.get("grantedTownName", ""))
			return "The waystation's populace has thrown in with your empire, packing up and moving %s." % ("into " + town if town != "" else "into your nearest town")
		"TECH":
			return "Waystation engineers shared their research findings with your scholars." if String(i.get("grantedTechName", "")) != "" else ""
		"RESOURCE_TILE":
			return "The waystation is gone, leaving a resource site on the same ground." if RESOURCE.has(String(i.get("grantedResource", ""))) else ""
		"RESOURCE_SLOT":
			return "The waystation's stockpiles and storage rigs were folded into your empire's supply lines." if RESOURCE.has(String(i.get("grantedResource", ""))) else ""
		"GOLD":
			if float(i.get("grantedGold", 0)) == 0.0:
				return ""
			match String(i.get("grantedGoldTier", "")):
				"LARGE": return "The waystation's vaults were stacked with coin, and every last piece of it now flows into your treasury."
				"MEDIUM": return "The waystation's quartermaster opened the strongbox and sent its contents to your treasury."
			return "The waystation's quartermaster handed over a purse of coin for your treasury."
		"MANPOWER":
			return "The waystation's militia have enlisted in your ranks, swelling your forces beyond their usual limit."
	return ""


## The reward line, or "" when nothing was granted.
static func modifier(i: Dictionary) -> String:
	match String(i.get("grantedEffect", "")):
		"VISION":
			return "Revealed: %s for %d min" % ["nearby town" if bool(i.get("revealedTown", false)) else "surrounding tiles", VISION_MINUTES]
		"POPULATION":
			return "+%s Population" % FlowKit.number(POP_BURST)
		"TECH":
			var tech := String(i.get("grantedTechName", ""))
			return "Unlocked: " + tech if tech != "" else ""
		"RESOURCE_TILE":
			var site := String(RESOURCE.get(String(i.get("grantedResource", "")), ""))
			return "Discovered: %s site" % site if site != "" else ""
		"RESOURCE_SLOT":
			var slot := String(RESOURCE.get(String(i.get("grantedResource", "")), ""))
			return "+1 %s Resource Slot" % slot if slot != "" else ""
		"GOLD":
			var gold := float(i.get("grantedGold", 0))
			return "+%s Coin" % FlowKit.number(gold) if gold != 0.0 else ""
		"MANPOWER":
			return "+%s Manpower (can exceed your cap)" % FlowKit.number(float(i.get("grantedManpower", MANPOWER_GRANT)))
	return ""


static func jump_label(i: Dictionary) -> String:
	var effect := String(i.get("grantedEffect", ""))
	if effect == "VISION" and bool(i.get("revealedTown", false)):
		return "Jump to Location"
	if effect == "POPULATION" and i.has("grantedTownX") and i.has("grantedTownY"):
		return "Jump to Town"
	return ""


func _build() -> void:
	max_width = 420.0
	dim_closes = false  # as the web: the backdrop child takes the click, not the overlay
	var narrow := get_viewport_rect().size.x <= 420.0
	var strip := FullscreenCard.hero(FullscreenCardArt.WAYSTATION, 120.0 if narrow else 140.0, "Waystation Activated")
	pin_bottom(strip, shadowed(text("(%d, %d)" % [int(info.get("x", 0)), int(info.get("y", 0))], 12.5, META, 600), 0.7), 12)
	column.add_child(strip)
	var body := VBoxContainer.new()
	body.add_theme_constant_override("separation", 10)
	body.add_child(wrapped(narrative(info), 14, BODY))
	var line := modifier(info)
	var view_tech: Variant = info.get("view_tech")
	if String(info.get("grantedEffect", "")) == "TECH" and String(info.get("grantedTechId", "")) != "" and view_tech is Callable:
		# .waystation-activation-modifier-link: the line, underlined, opens the Manifest.
		var link := LinkButton.new()
		link.text = line
		link.underline = LinkButton.UNDERLINE_MODE_ALWAYS
		link.focus_mode = Control.FOCUS_NONE
		link.add_theme_font_override("font", font(800))
		link.add_theme_font_size_override("font_size", 15)
		link.add_theme_color_override("font_color", POSITIVE)
		link.add_theme_color_override("font_hover_color", Color("c8f5c0"))
		link.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		var tech_id := String(info["grantedTechId"])
		link.pressed.connect(press(func() -> void:
			(view_tech as Callable).call(tech_id)
			dismiss()))
		body.add_child(link)
	else:
		body.add_child(wrapped(line, 15, POSITIVE, 800, 1.3))
	var label := jump_label(info)
	var jump: Variant = info.get("jump")
	if label != "" and jump is Callable:
		body.add_child(_jump_button(label, func() -> void:
			(jump as Callable).call()
			dismiss()))
	column.add_child(padded(body, 22, 18, 22, 22))
	add_close()


## .waystation-activation-jump-btn: 10/18 padding, radius 12, a warm wash.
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
