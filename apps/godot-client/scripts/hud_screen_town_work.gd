class_name HudScreenTownWork
extends RefCounted
## Above the build list, for the selected tile (client-hud-v2-town-work.ts and
## builtCardHtml in client-hud-v2-town.ts): one card per build -- the
## construction going up (progress bar, Rush ◉N, Cancel) and the build waiting
## in the development queue (Queued · #n, Jump to front, Cancel) -- then the
## Built-here card: what stands on the tile, its state, what it gives, its
## upkeep (builtStructureFacts in client-hud-v2-tile-facts.ts). Card buttons
## run the tile's own TileActions rows (rush, cancel_build, queue_front,
## queue_cancel).

const K := preload("res://scripts/hud_screen_town_kit.gd")
const RUSH_GOLD_PER_MANPOWER := 0.5  # RUSH_BUY_GOLD_PER_MANPOWER (shared/rush-buy)
const SERVER_CAP := 20  # DEV_QUEUE_SERVER_CAP
const NANO_RESERVE := 5  # RELIC_DEFINITIONS.QUICKFORGE.reserve
const NANO_DISCOUNT := 40  # RELIC_RULES.nanoDiscount
const QUICKFORGE_DISCOUNT := 40  # QUICKFORGE_RUSH_BUY_DISCOUNT_GOLD
const RUN_EDGE := Color("3fb0a6")
const EDGE_STRONG := Color("8a6f35")
const FIELDS := ["economicStructure", "fort", "siegeBattery", "observatory"]

var screen: HudScreenTown
var session: LiveSession
var index := -1
var phone := false


func _init(owner: HudScreenTown, at: int, compact: bool) -> void:
	screen = owner
	session = owner.session
	index = at
	phone = compact


## [work cards or null, built card or null].
func build() -> Array:
	var tile := session.tile(index)
	var cards := VBoxContainer.new()
	cards.add_theme_constant_override("separation", 8)
	var state := BuildCatalogState.new(session)
	for field: String in FIELDS:
		var standing: Variant = tile.get(field)
		if standing is Dictionary and String(standing.get("status", "")) in ["under_construction", "removing"] and standing.has("completesAt"):
			cards.add_child(_running(field, standing, state))
	var place := _queued_place()
	if place >= 0:
		cards.add_child(_queued(place))
	var work: Control = K.pad(cards, [0, 12, 8, 12] if phone else [0, 18, 12, 18]) if cards.get_child_count() > 0 else null
	return [work, _built(tile, state)]


func _type(field: String, standing: Dictionary) -> String:
	match field:
		"fort":
			return String(standing.get("variant", "FORT"))
		"siegeBattery":
			return String(standing.get("variant", "SIEGE_BATTERY"))
		"observatory":
			return "OBSERVATORY"
	return String(standing.get("type", ""))


func _name(type: String) -> String:
	return String(BuildCatalogState.structure(type).get("name", type.capitalize()))


func _running(field: String, standing: Dictionary, state: BuildCatalogState) -> Control:
	var type := _type(field, standing)
	var ends := float(standing["completesAt"])
	var remaining := maxf(0.0, ends - session.now_ms())
	var started := float(standing.get("startedAt", -1))
	var total := ends - started if started >= 0.0 and ends > started else state.build_ms(type)
	var removing := String(standing.get("status", "")) == "removing"
	var buttons: Array = []
	# Paused by an attack on the tile: the countdown is frozen and the server refuses a rush.
	var paused := not removing and standing.get("pausedAt") != null
	if not removing and not paused:
		var men := state.manpower_cost(type)
		var price := rush_discounted(session, 0 if total <= 0.0 or men <= 0 or remaining <= 0.0 else maxi(1, ceili(minf(remaining, total) / total * men * RUSH_GOLD_PER_MANPOWER)))
		buttons.append(["Rush ◉%d" % price, "rush", false])
	buttons.append(["Cancel removal" if removing else "Cancel", "cancel_build", true])
	var progress := clampf(1.0 - remaining / maxf(total, 1.0), 0.0, 1.0)
	return _card(("Removing %s" if removing else "%s") % _name(type), HudScreenBase.span(remaining) + (" · Paused: ongoing attack" if paused else ""), true, progress, buttons)


## rushBuyLabel's discounts (client-tile-menu-quickforge-rush-buy.ts): a held
## Nanofabricator Reserve with uses left takes RELIC_RULES.nanoDiscount off
## every rush; a legacy Quickforge wonder takes
## QUICKFORGE_RUSH_BUY_DISCOUNT_GOLD off once per UTC day.
static func rush_discounted(live: LiveSession, price: int) -> int:
	if price == 0:
		return price
	var legacy := false
	for tile: Variant in live.tiles.values():
		if not (tile is Dictionary) or tile.get("ownerId") != live.self_id or tile.get("ownershipState") != "SETTLED":
			continue
		var wonder: Variant = tile.get("naturalWonder")
		if not (wonder is Dictionary) or wonder.get("type") != "QUICKFORGE":
			continue
		if int(wonder.get("relicVersion", 0)) == 1:
			var uses: Variant = wonder.get("remainingUses", NANO_RESERVE)
			if (uses is float or uses is int) and is_finite(float(uses)) and float(uses) > 0.0:
				return maxi(0, price - NANO_DISCOUNT)
		else:
			legacy = true
	var last := float(live.player.get("wonderLastFreeRushBuyAt", 0))
	var day_start := floorf(live.now_ms() / 86400000.0) * 86400000.0
	return maxi(0, price - QUICKFORGE_DISCOUNT) if legacy and last < day_start else price


## The selected tile's place in the development queue, server tier then the
## planned tier on this device (BuildCatalogPlan), or -1.
func _queued_place() -> int:
	var key := "%d,%d" % [index % session.world.width, index / session.world.width]
	var queue := BuildCatalogPlan.server_queue(session)
	for i in queue.size():
		if queue[i] is Dictionary and String(queue[i].get("tileKey", "")) == key:
			return i
	var planned := BuildCatalogPlan.of(session).planned_at(key)
	return SERVER_CAP + planned if planned >= 0 else -1


func _queued(place: int) -> Control:
	var queue := BuildCatalogPlan.server_queue(session)
	if place >= queue.size():
		# "Planned · #n": waits on this device until the server's queue has room.
		var plan := BuildCatalogPlan.of(session)
		var item: Dictionary = plan.entries[place - SERVER_CAP]
		var cancel := func() -> void:
			plan.cancel(String(item.get("tileKey", "")))
			screen.host.refresh()
		var to_front := func() -> void:
			plan.front(String(item.get("tileKey", "")))
			screen.game.host.hud.toast("%s moved to the front of the queue." % _entry_name(item))
			screen.host.refresh()
		# Every planned entry sits behind the server's queue, so each can jump to the front.
		return _card(_entry_name(item), "Planned · #%d" % (place - SERVER_CAP + 1), false, -1.0, [["Jump to front", to_front, false], ["Cancel", cancel, true]])
	return _queued_server(queue, place)


func _entry_name(entry: Dictionary) -> String:
	var type := String(entry.get("tier", "")) if String(entry.get("tier", "")) != "" else String(entry.get("structureType", ""))
	return "Garrison" if String(entry.get("kind", "")) == "SETTLE" else _name(type)


func _queued_server(queue: Array, place: int) -> Control:
	var entry: Dictionary = queue[place]
	var name := _entry_name(entry)
	var tier_place := place + 1 if place < SERVER_CAP else place - SERVER_CAP + 1
	var buttons: Array = []
	if place > 0:
		buttons.append(["Jump to front", "queue_front", false])
	buttons.append(["Cancel", "queue_cancel", true])
	return _card(name, "Queued · #%d" % tier_place, false, -1.0, buttons)


## .v2t-job: name and state, the progress bar while running, then its buttons.
func _card(name: String, state: String, running: bool, progress: float, buttons: Array) -> Control:
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 6)
	var head := HBoxContainer.new()
	var title := K.cinzel(name, 14, HudKit.TEXT, 0.56)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(title)
	head.add_child(K.mono(state, 11, HudKit.GREEN_HI if running else HudKit.TAN))
	column.add_child(head)
	if running:
		var track := ColorRect.new()
		track.color = Color("2a241b")
		track.custom_minimum_size = Vector2(0, 4)
		var fill := ColorRect.new()
		fill.color = RUN_EDGE
		track.resized.connect(func() -> void: fill.size = Vector2(track.size.x * progress, 4))
		track.add_child(fill)
		column.add_child(track)
	var acts := HBoxContainer.new()
	acts.add_theme_constant_override("separation", 6)
	for spec: Array in buttons:
		var ghost: bool = spec[2]
		var node := K.label_button(spec[0], HudKit.title_font, 12, HudKit.TAN if ghost else HudKit.TEXT, Color.TRANSPARENT if ghost else HudKit.WELL, HudKit.LINE if ghost else HudKit.GILT, HudKit.GOLD)
		node.custom_minimum_size.y = 40 if phone else 30
		node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		node.pressed.connect(spec[1] if spec[1] is Callable else screen.run_action_on.bind(index, String(spec[1])))
		acts.add_child(node)
	column.add_child(acts)
	return _edged(column, RUN_EDGE if running else EDGE_STRONG)


## A well card with a 3px left edge in `color` (border-left on .v2t-job / .v2t-structure).
func _edged(content: Control, color: Color) -> Control:
	var line := HBoxContainer.new()
	line.add_theme_constant_override("separation", 0)
	var left := ColorRect.new()
	left.color = color
	left.custom_minimum_size = Vector2(3, 0)
	left.mouse_filter = Control.MOUSE_FILTER_IGNORE
	line.add_child(left)
	var card := K.panel(HudKit.WELL, HudKit.LINE, [1, 1, 1, 0])
	card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	card.add_child(K.pad(content, [10, 12, 10, 12]))
	line.add_child(card)
	return line


## The Built-here card: each finished structure on the tile, as label / value facts.
func _built(tile: Dictionary, state: BuildCatalogState) -> Control:
	var facts: Array = []
	var now := session.now_ms()
	var dormant := {}
	var list: Variant = session.player.get("dormantStructures")
	for entry: Variant in list if list is Array else []:
		if entry is Dictionary:
			dormant[String(entry.get("key", ""))] = entry.get("resources", [])
	var key := "%d,%d" % [index % session.world.width, index / session.world.width]
	for field: String in FIELDS:
		var standing: Variant = tile.get(field)
		if not (standing is Dictionary) or String(standing.get("status", "")) in ["under_construction", "removing"]:
			continue
		var type := _type(field, standing)
		facts.append(["Building", _name(type), ""])
		var needs: Array = dormant.get("%s:%s" % [key, field], [])
		var status := String(standing.get("status", "active"))
		if float(standing.get("disabledUntil", 0)) > now:
			facts.append(["State", "Recovering", "warn"])
		elif status == "inactive":
			facts.append(["State", "Off · no upkeep" if String(standing.get("inactiveReason", "")) == "upkeep" else "Off", "warn"])
		elif not needs.is_empty():
			facts.append(["State", "Dormant · needs %s" % HudScreenTownExtras.slot_needs(needs), "warn"])
		else:
			facts.append(["State", "Active", "good"])
		# structureModifiersFor (first MAX_GIVES), or "No … bonus" while dormant; a refinery says what it yields now.
		var mods: Array = BuildCatalogState.data().get("modifiers", {}).get(type, []).slice(0, 2)
		var dormant_now := not needs.is_empty() and status == "active"
		var refinery: Array = BuildCatalogRefinery.new(state).gives(index) if field == "economicStructure" and not dormant_now else []
		if not refinery.is_empty():
			facts.append(["Gives", refinery[0], refinery[1]])
		elif not mods.is_empty():
			var labels := PackedStringArray()
			for m: Array in mods:
				var label := String(m[0]).left(1).to_upper() + String(m[0]).substr(1)
				if dormant_now and not label in labels:
					labels.append(label)
				elif not dormant_now:
					labels.append("%s %s" % [label, m[1]])
			facts.append(["Gives", ("No %s bonus" % " / ".join(labels)) if dormant_now else " · ".join(labels), "warn" if dormant_now else ""])
		var upkeep := "" if type in ["RELAY_BEACON", "OBSERVATORY"] else state.upkeep_suffix(type).trim_prefix(" • Upkeep: ")
		if upkeep != "":
			facts.append(["Upkeep", upkeep, ""])
	if facts.is_empty():
		return null
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 4)
	for fact: Array in facts:
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 12)
		var k := K.mono(String(fact[0]).to_upper(), 11, HudKit.TAN)
		HudKit.track(k, 0.66)
		row.add_child(k)
		var color: Color = {"good": HudKit.GREEN_HI, "warn": HudKit.AMBER}.get(fact[2], HudKit.TEXT)
		var v := K.spectral(String(fact[1]), 13, color, true)
		v.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		row.add_child(v)
		box.add_child(row)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 0)
	column.add_child(K.pad(K.cinzel("Built here", 12, HudKit.GOLD, 1.44), [8, 12, 4, 12] if phone else [14, 18, 6, 18]))
	column.add_child(K.pad(_edged(box, EDGE_STRONG), [0, 12, 8, 12] if phone else [0, 18, 12, 18]))
	return column
