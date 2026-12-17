class_name OrdersSalvage
extends Node
## O13: the "Ship salvage to the Court" sheet (client-salvage-tribute.ts,
## client-salvage-tribute-sheet.ts and .css) and the relic dialog with its
## recapture notice (client-relic-dialog/relic-capture-dialog.ts and .css,
## relic-capture-garrison.ts; copy from shared relics/relic-catalog.ts).
## Both read the live tile; nothing is sent before the button is pressed.

const K := preload("res://scripts/orders_select_kit.gd")
const SALVAGE_LOADS := 3
const SALVAGE_MANPOWER := 1000.0
const LAST_LOAD := "This is the last load: the field will be depleted, and its Works will no longer give +1% attack and defense."
## type -> [name, installation, description, benefit, reserve, unit, atlas column, atlas row]
const RELICS := {
	"FOUNDRY_HEART": ["Reclamation Works", "Resource recovery plant", "A surviving recovery line can supply a strategic resource already known to your House.", "A shortage-weighted revealed resource: +4 Titanium, +2 Crystal or +1 Umbrite capacity while garrisoned.", 0, "", 0, 0],
	"DEEPWATER_ENGINE": ["Antimatter Drive Works", "Marine propulsion plant", "Ancient marine drives and servicing machinery improve freight and naval deployment.", "Dock income ×2; dock-launched attacks gain +15% strength and resolve 25% faster.", 0, "", 1, 0],
	"CONSCRIPTION_ENGINE": ["Ancillary Vault", "Prepared ancillary reserve", "Banks of ancillary bodies await connection to a House's control.", "Recover 2,000 manpower on first garrison. The vault can only be emptied once.", 1, "reserve", 2, 0],
	"WARPRESS": ["Combat-Suit Factory", "Aether-powered combat-suit works", "A stock of serviceable combat suits and compatible parts survives beneath the ziggurat.", "100 attack deployments gain +50% attack strength while the factory is held and garrisoned.", 100, "deployments", 0, 1],
	"BASTION_FRAME": ["Ancient Field Generator", "Local defensive field array", "A finite bank of charged field cells reinforces nearby garrisons.", "+50% defense on garrisoned land within 6 tiles, for 30 defensive engagements.", 30, "charges", 1, 1],
	"CALCULATING_ENGINE": ["Fabrication Coordinator", "Industrial scheduling core", "The old core coordinates fabrication and ancillary crews across concurrent projects.", "+1 simultaneous Development project while garrisoned.", 0, "", 2, 1],
	"QUICKFORGE": ["Nanofabricator Reserve", "Finite molecular fabrication stock", "Sealed assemblers and fabrication material can subsidize a handful of urgent projects.", "Five construction rush purchases cost up to 40 Coin less each.", 5, "doses", 0, 2],
	"WATCHTOWER_ENGINE": ["Concordance Resonator", "Ancient aether projection array", "A surviving projection and power core operates at a range modern towers cannot match.", "An Aether Tower with 50-tile casting range and no Crystal-slot demand.", 0, "", 1, 2],
	"CARTOGRAPHERS_LENS": ["Subsurface Survey Array", "Geological resonance network", "The array locates recognizable resource signatures beneath unexplored ground.", "Mark already-revealed resource types within 12 tiles without revealing enemy forces or ownership.", 0, "", 2, 2],
}

var select: OrdersSelect
var session: LiveSession
var world: WorldData
var relics := OrdersSalvageRelic.new()
var _dim := ColorRect.new()
var _card := K.card()
var _body := HudKit.column(12)
var _tile := -1
var _shown := {}
var _delivery: Label
var _loads: Label
var _note: Label
var _note_gap: Control
var _go: Button


func setup(hub: OrdersSelect) -> void:
	select = hub
	session = hub.session
	world = hub.world
	_dim.color = Color(0.031, 0.024, 0.016, 0.55)
	_dim.visible = false
	_dim.z_index = 70
	_dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	# Clicking the dimmed backdrop backs out, like Escape.
	_dim.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed:
			close())
	_card.add_child(_body)
	_dim.add_child(_card)
	hub.hud.add_child(_dim)
	hub.hud.blockers.append(_dim)
	_dim.get_viewport().size_changed.connect(_place)
	add_child(relics)
	relics.setup(self)


func escape() -> bool:
	if relics.escape():
		return true
	if not _dim.visible:
		return false
	close()
	return true


func close() -> void:
	_dim.visible = false
	_tile = -1


func show_relic(index: int) -> void:
	relics.show_for(index, false)


## salvageTributeStatus: {} when the tile is not our salvage Works.
func status(index: int) -> Dictionary:
	var state := session.tile(index)
	var works: Variant = state.get("economicStructure")
	var me := session.self_id
	if String(state.get("visibilityState", "VISIBLE")) == "FOGGED" or String(state.get("ownerId", "")) != me or String(state.get("resource", "")) != "PRECURSOR_SALVAGE":
		return {}
	if not (works is Dictionary) or String(works.get("ownerId", "")) != me or String(works.get("type", "")) != "RECLAMATION_WORKS":
		return {}
	var loads := maxi(0, SALVAGE_LOADS - maxi(0, int(floor(float(works.get("salvageLoadsShipped", 0))))))
	var delivered := int(round(clampf(float(session.player.get("manpowerCap", 0)) - float(session.player.get("manpower", 0)), 0.0, SALVAGE_MANPOWER)))
	var reason := ""
	if String(state.get("ownershipState", "")) != "SETTLED" or String(works.get("status", "")) != "active":
		reason = "Reclamation Works must be active and garrisoned"
	elif loads <= 0:
		reason = "This salvage field is empty"
	elif delivered <= 0:
		reason = "Your manpower is already full"
	return {"loads": loads, "delivered": delivered, "reason": reason}


## Opens the sheet for the Works on a tile. False when there is none.
func open(index: int) -> bool:
	var now := status(index)
	if now.is_empty():
		return false
	_tile = index
	_shown = now
	K.clear(_body)
	var head := HudKit.column(4)
	head.add_child(K.title("Ship salvage to the Court"))
	head.add_child(K.subtitle("Reclamation Works · %d, %d" % [index % world.width, index / world.width]))
	_body.add_child(head)
	var lower := HudKit.column(0)
	var facts := HudKit.row(8)
	_delivery = _fact(facts, "Delivery")
	_loads = _fact(facts, "Loads left")
	lower.add_child(facts)
	lower.add_child(K.gap(10))
	_note = K.wrapped("", HudKit.body_font, 12, K.PARCHMENT, 1.45)
	lower.add_child(_note)
	_note_gap = K.gap(12)
	lower.add_child(_note_gap)
	_body.add_child(lower)
	var row := HudKit.row(8)
	var cancel := K.cancel_button()
	cancel.pressed.connect(close)
	row.add_child(cancel)
	_go = _ship_button()
	_go.pressed.connect(ship)
	row.add_child(_go)
	_body.add_child(row)
	_paint()
	_dim.visible = true
	_place.call_deferred()
	get_tree().create_timer(0.05).timeout.connect(_place)
	return true


## .salvage-sheet-facts div: a small boxed figure.
func _fact(parent: Control, name: String) -> Label:
	var box := PanelContainer.new()
	var style := HudKit.box(Color(0, 0, 0, 0.25), Color(0.851, 0.678, 0.322, 0.25), 6, 4)
	style.content_margin_left = 8
	style.content_margin_right = 8
	box.add_theme_stylebox_override("panel", style)
	box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var column := HudKit.column(2)
	var term := HudKit.label(name.to_upper(), HudKit.body_font, 10, K.PARCHMENT_300)
	HudKit.track(term, 0.8)
	column.add_child(term)
	var value := HudKit.label("", HudKit.title_font, 13, K.PARCHMENT)
	column.add_child(value)
	box.add_child(column)
	parent.add_child(box)
	return value


## .salvage-sheet-go: the gold primary button, as wide as its words.
func _ship_button() -> Button:
	var node := K.go_button("Ship 1 load")
	node.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		var fill := K.GOLD_HI if state in ["hover", "pressed"] else K.GOLD
		var style := HudKit.box(Color(fill, 0.45) if state == "disabled" else fill, Color(fill, 0.45) if state == "disabled" else fill, 0, 4)
		style.content_margin_left = 16
		style.content_margin_right = 16
		node.add_theme_stylebox_override(state, style)
	return node


func _paint() -> void:
	var reason := String(_shown["reason"])
	_delivery.text = "+%d manpower" % int(_shown["delivered"])
	_loads.text = "%d of %d" % [int(_shown["loads"]), SALVAGE_LOADS]
	_note.text = reason if reason != "" else (LAST_LOAD if int(_shown["loads"]) == 1 else "")
	_note.visible = _note.text != ""
	_note_gap.visible = _note.visible
	_note.add_theme_color_override("font_color", Color("e9a08a") if reason != "" else K.PARCHMENT)
	_go.disabled = reason != ""
	_place.call_deferred()


## Ship 1 load (also the test step `salvage_go`): re-checks first, and
## shows the new figures instead of spending a load on stale ones.
func ship() -> void:
	if not _dim.visible or _tile < 0:
		return
	var now := status(_tile)
	if now.is_empty():
		close()
		return
	var changed := now != _shown
	_shown = now
	if changed or String(now["reason"]) != "":
		_paint()
		return
	var at := _tile
	close()
	session.tile_command("SHIP_SALVAGE_TO_COURT", at)


## Centred over the dim backdrop, 320 wide.
func _place() -> void:
	if not _dim.visible:
		return
	var view := _dim.get_viewport_rect().size
	var width := minf(320.0, view.x - 32.0)
	_card.size = Vector2(width, 0)
	_card.reset_size()
	_card.size.x = width
	_card.position = ((view - _card.size) * 0.5).floor()
