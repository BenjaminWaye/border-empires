class_name HudScreenAfc
extends HudScreenBase
## AFC Upgrades (web: the "AFC" bubble, which hosts the "Campaign Loadout"
## panel of client-afc-upgrades.ts in the screen frame): progress, the scout
## drone's charges, installed upgrades, and the current tier's choices as
## cards that open their detail with the Install button.

const TRICKLE := ["TITANIUM", "UMBRITE", "CRYSTAL"]

var _open_id := ""
var _later_open := {}
var _pending := ""
var _pick: HudScreenAfcPick
## Kept across redraws, like the web's rememberAfcFormInputs.
var recruit_coin := 1.0
var court_target := ""
var _scroll: ScrollContainer
var _scroll_at := 0
var _wired := false


func title() -> String:
	return "AFC Upgrades"


func hint() -> String:
	return "Your landing base · upgrades for coin"


func fills() -> bool:
	return true


func max_width() -> float:
	return 0.0


func listens() -> Array:
	return ["tech", "player"]


func interval() -> float:
	return 15.0


func opened() -> void:
	_scroll = null
	_scroll_at = 0
	# A pick left open when the screen closed is a cancelled one.
	if _pick != null and is_instance_valid(_pick):
		_pick.get_parent().queue_free()
		_pick = null
		_pending = ""
	if _wired:
		return
	_wired = true
	session.raw.connect(func(type: String, body: Dictionary) -> void:
		if type.begins_with("SCOUT_") and body.get("charges") is Dictionary:
			host.refresh()
		if type == "TRUCE_UPDATE":
			host.refresh()
		if type == "DOMAIN_UPDATE" or type == "INIT" or type == "ERROR":
			_pending = ""
			host.refresh())


func _held() -> Array:
	return as_array(session.player.get("domainIds"))


func _catalog() -> Array:
	return session.domain_catalog.filter(func(upgrade: Variant) -> bool: return upgrade is Dictionary)


## A field the server sends on INIT or with a player update.
func _field(key: String) -> Variant:
	return session.player.get(key, session.init.get(key))


func _roman(tier: int) -> String:
	return HudScreenManifestData.roman(tier)


## The lowest tier still open (currentTier); 0 when every tier is filled.
func _current_tier() -> int:
	var chosen := {}
	for upgrade: Dictionary in _catalog():
		if upgrade.get("id") in _held():
			chosen[int(upgrade.get("tier", 0))] = true
	var remaining: Array = _catalog().filter(func(upgrade: Dictionary) -> bool: return not chosen.has(int(upgrade.get("tier", 0))))
	var open: Array = remaining.filter(func(upgrade: Dictionary) -> bool: return upgrade.get("id") in session.domain_choices)
	var best := 0
	for upgrade: Dictionary in (open if not open.is_empty() else remaining):
		var tier := int(upgrade.get("tier", 0))
		best = tier if best == 0 else mini(best, tier)
	return best


func _ready_count(choices: Array) -> int:
	return HudScreenAfcText.ready_count(session, choices, _pending, session.afc.ruleset, session.afc.install_allowed)


func _can_install(upgrade: Dictionary) -> bool:
	return upgrade.get("id") in session.domain_choices and _ready_count([upgrade.get("id")]) > 0


func build(body: VBoxContainer) -> void:
	if _scroll != null and is_instance_valid(_scroll):
		_scroll_at = _scroll.scroll_vertical
	var phone := host.is_phone()
	var frame := HudScreenAfcKit.edged(Color(0.059, 0.051, 0.039) if phone else HudScreenAfcKit.PANEL, HudKit.GILT, 0, 0)
	frame.size_flags_vertical = Control.SIZE_EXPAND_FILL
	# #side-panel box-shadow: 0 12px 40px rgba(0,0,0,.5), inset 0 0 0 1px brass at .1.
	var face: StyleBoxFlat = frame.get_theme_stylebox("panel")
	face.shadow_color = Color(0, 0, 0, 0.5)
	face.shadow_size = 20
	face.shadow_offset = Vector2(0, 12)
	face.set_content_margin_all(1)
	var inset := HudScreenAfcKit.edged(Color.TRANSPARENT, Color(0.851, 0.678, 0.322, 0.1), 0, 0)
	inset.size_flags_vertical = Control.SIZE_EXPAND_FILL
	frame.add_child(inset)
	# On a phone the web panel runs edge to edge (the frame's body is inset 8).
	var bleed := MarginContainer.new()
	bleed.size_flags_vertical = Control.SIZE_EXPAND_FILL
	bleed.add_theme_constant_override("margin_left", -8 if phone else 0)
	bleed.add_theme_constant_override("margin_right", -8 if phone else 0)
	bleed.add_child(frame)
	body.add_child(bleed)
	var column := HudKit.column(0)
	inset.add_child(column)
	var head := MarginContainer.new()
	head.add_theme_constant_override("margin_left", 15)
	head.add_theme_constant_override("margin_top", 15)
	head.add_theme_constant_override("margin_right", 15)
	head.add_child(HudKit.label("Campaign Loadout", HudKit.title_font, 23 if phone else 24, HudScreenAfcKit.BRASS_100))
	column.add_child(head)
	_scroll = ScrollContainer.new()
	_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	HudKit.thin_scrollbar(_scroll.get_v_scroll_bar())
	column.add_child(_scroll)
	var pad := MarginContainer.new()
	pad.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for side: Array in [["margin_left", 16], ["margin_top", 8], ["margin_right", 16], ["margin_bottom", 16]]:
		pad.add_theme_constant_override(side[0], side[1])
	_scroll.add_child(pad)
	var page := HudKit.column(12)
	pad.add_child(page)
	var catalog := _catalog()
	var tiers := {}
	for upgrade: Dictionary in catalog:
		tiers[int(upgrade.get("tier", 0))] = true
	var chosen: Array = catalog.filter(func(upgrade: Dictionary) -> bool: return upgrade.get("id") in _held())
	chosen.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return int(a.get("tier", 0)) < int(b.get("tier", 0)))
	var tier := _current_tier()
	var options: Array = catalog.filter(func(upgrade: Dictionary) -> bool: return int(upgrade.get("tier", 0)) == tier and upgrade.get("id") in session.domain_choices) if tier > 0 else []
	var complete := not tiers.is_empty() and tier == 0
	page.add_child(_summary(tiers.size(), chosen.size(), tier, complete))
	if not chosen.is_empty():
		page.add_child(_history(chosen, complete))
	var actions := HudScreenAfcActions.build(self)
	if actions != null:
		page.add_child(actions)
	if tier > 0:
		var current := HudKit.column(4)
		var lead := MarginContainer.new()
		lead.add_theme_constant_override("margin_top", 4)
		lead.add_child(HudKit.label("Upgrade %s · Choose one" % _roman(tier) if not options.is_empty() else "Next: Upgrade %s" % _roman(tier), HudKit.title_font, 16, HudScreenAfcKit.BRASS_100))
		current.add_child(lead)
		if options.is_empty():
			current.add_child(HudScreenAfcKit.text("Continue progressing your Manifest to unlock your next upgrade choice.", 12, HudScreenAfcKit.SOFT))
		page.add_child(current)
	if not options.is_empty():
		page.add_child(_options(options, phone))
	var later: Array = tiers.keys().filter(func(ahead: int) -> bool: return tier > 0 and (ahead > tier or (ahead == tier and options.is_empty())))
	later.sort()
	if not later.is_empty():
		page.add_child(_later(catalog, later))
	var at := _scroll_at
	var scroll := _scroll
	(func() -> void:
		if is_instance_valid(scroll):
			scroll.scroll_vertical = at).call_deferred()


## .afc-upgrade-summary: progress, the "N ready" pill, and the scout line.
func _summary(tier_count: int, installed: int, tier: int, complete: bool) -> Control:
	var panel := HudScreenAfcKit.edged(Color.TRANSPARENT, HudScreenAfcKit.BRASS_700, 0, 0, [false, false, false, true])
	(panel.get_theme_stylebox("panel") as StyleBoxFlat).content_margin_bottom = 12
	var column := HudKit.column(8)
	panel.add_child(column)
	var row := HudKit.row(8)
	if complete:
		var check := HudKit.label("✓", HudKit.body_regular_font, 10, HudScreenAfcKit.BRASS_300)
		check.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		check.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		var ring := HudScreenAfcKit.edged(Color.TRANSPARENT, HudScreenAfcKit.BRASS_300, 8, 0)
		ring.custom_minimum_size = Vector2(15, 15)
		ring.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		ring.add_child(check)
		row.add_child(ring)
	var progress := HudKit.label("%d of %d upgrades installed" % [installed, tier_count] if tier_count > 0 else "Loading upgrade choices", HudKit.body_regular_font, 12, HudScreenAfcKit.BRASS_300)
	progress.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(progress)
	if tier > 0:
		var count := _ready_count(session.domain_choices)
		var pill := HudScreenAfcKit.edged(Color.TRANSPARENT, HudScreenAfcKit.BRASS_700, 4, 4)
		var style: StyleBoxFlat = pill.get_theme_stylebox("panel")
		style.content_margin_left = 8
		style.content_margin_right = 8
		pill.add_child(HudKit.label("%d ready" % count if count > 0 else "None ready", HudKit.body_regular_font, 16, HudScreenAfcKit.BRASS_100))
		row.add_child(pill)
	column.add_child(row)
	# Charges arrive on SCOUT_DRONE messages; until then the web shows the
	# full default (scoutChargesMax / scoutChargesReady: "8/8").
	column.add_child(HudKit.label("Scout drone · %s" % HudScreenAfcText.scout_status(session.afc.charges, session.now_ms()), HudKit.body_regular_font, 13, HudScreenAfcKit.SCOUT))
	return panel


## .afc-upgrade-history: one row per installed upgrade.
func _history(chosen: Array, complete: bool) -> Control:
	var column := HudKit.column(8)
	if not complete:
		column.add_child(HudKit.label("Installed upgrades", HudKit.body_regular_font, 12, HudScreenAfcKit.SOFT))
	var list := HudKit.column(0)
	var resource: Variant = _field("chosenTrickleResource")
	for i in chosen.size():
		var upgrade: Dictionary = chosen[i]
		var item := HudScreenAfcKit.edged(Color.TRANSPARENT, HudScreenAfcKit.BRASS_700, 0, 0, [false, i > 0, false, false])
		var style: StyleBoxFlat = item.get_theme_stylebox("panel")
		style.content_margin_top = 10
		style.content_margin_bottom = 10
		var row := HudKit.row(12)
		var tier := HudKit.label("Tier %s" % _roman(int(upgrade.get("tier", 0))), HudKit.body_regular_font, 12, HudScreenAfcKit.BRASS_300)
		tier.custom_minimum_size.x = 44
		tier.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		row.add_child(tier)
		var words := HudKit.column(0)
		words.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		words.add_child(HudScreenAfcKit.text(String(upgrade.get("name", "")), 13, HudScreenAfcKit.PARCHMENT, HudScreenAfcKit.bold_font))
		var benefit := HudScreenAfcText.benefit(upgrade)
		if as_dict(upgrade.get("effects")).get("chosenResourceSlotGrant") is float and resource is String and resource != "":
			benefit += " · %s" % resource
		words.add_child(HudScreenAfcKit.text(benefit, 12, HudScreenAfcKit.SOFT))
		row.add_child(words)
		item.add_child(row)
		list.add_child(item)
	column.add_child(list)
	return column


## .afc-upgrade-later: the tiers still ahead, to read and plan by. Nothing here
## can be installed.
func _later(catalog: Array, tiers: Array) -> Control:
	var column := HudKit.column(8)
	column.add_child(HudKit.label("Later upgrades", HudKit.body_regular_font, 12, HudScreenAfcKit.SOFT))
	for tier: int in tiers:
		var choices: Array = catalog.filter(func(upgrade: Dictionary) -> bool: return int(upgrade.get("tier", 0)) == tier)
		var shown: bool = _later_open.get(tier, false)
		var stack := HudKit.column(4)
		var head := HudScreenTownKit.label_button("%s  Upgrade %s · %d choices" % ["▾" if shown else "▸", _roman(tier), choices.size()], HudKit.body_font, 14, HudScreenAfcKit.BRASS_100, Color.TRANSPARENT, HudScreenAfcKit.BRASS_700, HudScreenAfcKit.BRASS_300)
		head.custom_minimum_size.y = 44
		head.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		head.pressed.connect(func() -> void:
			_later_open[tier] = not shown
			host.refresh())
		stack.add_child(head)
		if shown:
			for upgrade: Dictionary in choices:
				stack.add_child(HudScreenAfcKit.text(String(upgrade.get("name", "")), 13, HudScreenAfcKit.PARCHMENT, HudScreenAfcKit.bold_font))
				stack.add_child(HudScreenAfcKit.text(HudScreenAfcText.benefit(upgrade), 12, HudScreenAfcKit.SOFT))
		column.add_child(stack)
	return column


## .afc-upgrade-options: two columns with the open card's detail beside them
## on a desktop; one column with the detail under its card on a phone.
func _options(options: Array, phone: bool) -> Control:
	var open: Dictionary = {}
	for upgrade: Dictionary in options:
		if upgrade.get("id") == _open_id:
			open = upgrade
	if phone:
		var column := HudKit.column(8)
		for upgrade: Dictionary in options:
			var expanded: bool = upgrade.get("id") == _open_id
			var option := HudScreenAfcKit.edged(Color.TRANSPARENT, HudScreenAfcKit.BRASS_300 if expanded else HudScreenAfcKit.BRASS_700, 5, 1)
			var stack := HudKit.column(0)
			stack.add_child(_card(upgrade, expanded, 72.0, Color.TRANSPARENT))
			if expanded:
				stack.add_child(_detail(upgrade, true))
			option.add_child(stack)
			column.add_child(option)
		return column
	var width := host.body_width() - 34.0
	var unit := (width - 16.0) / 3.4 if not open.is_empty() else (width - 8.0) / 2.0
	var row := HudKit.row(8)
	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	grid.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	for upgrade: Dictionary in options:
		var expanded: bool = upgrade.get("id") == _open_id
		var card := _card(upgrade, expanded, 132.0, HudScreenAfcKit.BRASS_300 if expanded else HudScreenAfcKit.BRASS_700)
		card.custom_minimum_size.x = floorf(unit)
		grid.add_child(card)
	row.add_child(grid)
	if not open.is_empty():
		var detail := _detail(open, false)
		detail.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		detail.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		row.add_child(detail)
	return row


## .afc-upgrade-card: name with "+" / "−" / "✓ Installed", and the benefit line.
func _card(upgrade: Dictionary, expanded: bool, min_height: float, border: Color) -> PanelContainer:
	var id := String(upgrade.get("id", ""))
	var card := PanelContainer.new()
	card.add_theme_stylebox_override("panel", HudScreenAfcKit.wash())
	card.custom_minimum_size.y = min_height
	card.mouse_filter = Control.MOUSE_FILTER_PASS
	card.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	if border.a > 0.0:
		var rim := HudKit.box(Color.TRANSPARENT, border, 0, 4)
		rim.draw_center = false
		card.draw.connect(func() -> void: card.draw_style_box(rim, Rect2(Vector2.ZERO, card.size)))
	var column := HudKit.column(8)
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var branch := String(upgrade.get("branch", ""))
	if branch != "":
		var category := String(upgrade.get("category", ""))
		var kind := "Active ability" if category == "active" else ("On installation" if category == "installation" else "Ongoing")
		column.add_child(HudScreenAfcKit.text("%s · %s" % [String(HudScreenAfcText.STYLES.get(branch, branch)), kind], 10, HudScreenAfcKit.BRASS_300))
	var top := HudKit.row(12)
	top.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var name := HudScreenAfcKit.text(String(upgrade.get("name", "")), 14, HudScreenAfcKit.BRASS_100, HudScreenAfcKit.bold_font)
	name.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	top.add_child(name)
	var mark := HudKit.label("✓ Installed" if id in _held() else ("−" if expanded else "+"), HudKit.body_regular_font, 16, HudScreenAfcKit.PARCHMENT)
	mark.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	mark.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top.add_child(mark)
	column.add_child(top)
	var benefit := HudScreenAfcKit.text(HudScreenAfcText.benefit(upgrade), 12, HudScreenAfcKit.SOFT)
	benefit.size_flags_vertical = Control.SIZE_EXPAND_FILL
	benefit.vertical_alignment = VERTICAL_ALIGNMENT_TOP
	column.add_child(benefit)
	card.add_child(column)
	var pressed_at := [Vector2.INF]
	card.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
			if event.pressed:
				pressed_at[0] = event.global_position
			elif pressed_at[0].distance_to(event.global_position) < 10.0:
				_open_id = "" if _open_id == id else id
				host.refresh())
	return card


## .afc-upgrade-detail: what it does, its price, why it can't be installed
## yet, and Install upgrade.
func _detail(upgrade: Dictionary, phone: bool) -> PanelContainer:
	var id := String(upgrade.get("id", ""))
	var held := _held()
	var owned := id in held
	var pending := _pending == id
	var panel := HudScreenAfcKit.edged(HudScreenAfcKit.IRON, HudScreenAfcKit.BRASS_700, 0 if phone else 4, 12, [not phone, true, not phone, not phone])
	var column := HudKit.column(12)
	panel.add_child(column)
	column.add_child(HudScreenAfcKit.text(String(upgrade.get("name", "")), 16, HudScreenAfcKit.PARCHMENT, HudKit.title_font))
	column.add_child(HudScreenAfcKit.text(HudScreenAfcText.benefit(upgrade), 12, HudScreenAfcKit.BRASS_100))
	column.add_child(HudScreenAfcKit.text(String(upgrade.get("description", "")), 12, HudScreenAfcKit.PARCHMENT))
	var grant: Variant = as_dict(upgrade.get("effects")).get("chosenResourceSlotGrant")
	var resource: Variant = _field("chosenTrickleResource")
	if owned and (grant is float or grant is int) and resource is String and resource != "":
		column.add_child(HudScreenAfcKit.text("Installed allocation: %s." % resource, 12, HudScreenAfcKit.PARCHMENT))
	var same_tier: Dictionary = {}
	for other: Dictionary in _catalog():
		if int(other.get("tier", 0)) == int(upgrade.get("tier", 0)) and other.get("id") in held:
			same_tier = other
	for link: Variant in as_array(HudScreenManifestData.tables().get("synergies", {}).get(id)):
		var partner: Dictionary = {}
		for other: Dictionary in _catalog():
			if other.get("id") == link.get("withId"):
				partner = other
		if partner.is_empty():
			continue
		var status := "not chosen yet"
		if partner.get("id") in held:
			status = "✓ you have it"
		else:
			for other: Dictionary in _catalog():
				if int(other.get("tier", 0)) == int(partner.get("tier", 0)) and other.get("id") != partner.get("id") and other.get("id") in held:
					status = "you picked %s instead" % other.get("name", "")
		var synergy := HudScreenAfcKit.text("Works with %s (Tier %s): %s %s" % [partner.get("name", ""), _roman(int(partner.get("tier", 0))), link.get("text", ""), status], 10, HudScreenAfcKit.PARCHMENT)
		synergy.modulate.a = 0.9
		column.add_child(synergy)
	var preview: Variant = session.afc.previews.get(id)
	if preview is String and preview != "":
		column.add_child(HudScreenAfcKit.text("%s Holdings are checked again when installed." % preview, 12, HudScreenAfcKit.BRASS_100))
	var needs_tech := String(upgrade.get("requiresTechId", ""))
	var tech_name := needs_tech
	for tech: Variant in session.tech_catalog:
		if tech is Dictionary and tech.get("id") == needs_tech:
			tech_name = String(tech.get("name", needs_tech))
	column.add_child(HudScreenAfcKit.text(HudScreenAfcText.cost(upgrade, tech_name), 12, HudScreenAfcKit.BRASS_100))
	var available := _can_install(upgrade)
	var reason := ""
	if not same_tier.is_empty():
		reason = "Upgrade %s is installed: %s." % [_roman(int(upgrade.get("tier", 0))), same_tier.get("name", "")]
	elif not (id in session.domain_choices):
		reason = "Complete earlier upgrade tiers to reach this choice."
	elif needs_tech != "" and not (needs_tech in as_array(session.player.get("techIds"))):
		reason = "Requires %s." % tech_name
	elif session.afc.install_allowed is bool and not session.afc.install_allowed:
		reason = "An active owned AFC is required to install an upgrade."
	elif _pending != "":
		reason = "Confirming the current installation..."
	elif not available and not pending:
		reason = "The listed resources are not yet available."
	if reason != "":
		column.add_child(HudScreenAfcKit.text(reason, 12, HudScreenAfcKit.SOFT))
	var install := HudScreenAfcKit.button("Installed" if owned else ("Installing…" if pending else "Install upgrade"))
	install.disabled = not available or _pending != ""
	install.mouse_default_cursor_shape = Control.CURSOR_ARROW if install.disabled else Control.CURSOR_POINTING_HAND
	install.pressed.connect(func() -> void: _install(upgrade))
	column.add_child(install)
	column.add_child(HudScreenAfcKit.text("One choice per tier. Installing closes the other choices at this tier for this campaign.", 12, HudScreenAfcKit.SOFT))
	return panel


## chooseDomainFromUi: a grant of a chosen resource asks which one first.
func _install(upgrade: Dictionary) -> void:
	var id := String(upgrade.get("id", ""))
	if _pending != "" or id in _held() or not _can_install(upgrade):
		return
	var grant: Variant = as_dict(upgrade.get("effects")).get("chosenResourceSlotGrant")
	if (grant is float or grant is int) and float(grant) > 0.0:
		# The pick holds the install like a pending one (pendingDomainUnlockId).
		_pending = id
		host.refresh()
		_pick = HudScreenAfcPick.open(host, String(upgrade.get("name", "")), TRICKLE, int(grant))
		_pick.done.connect(func(resource: String) -> void:
			_pick = null
			if resource == "":
				_pending = ""
				session._note("Domain pick cancelled — no resource selected.", "tech")
				host.refresh()
				return
			_send(upgrade, resource))
		return
	_send(upgrade, "")


func _send(upgrade: Dictionary, resource: String) -> void:
	var id := String(upgrade.get("id", ""))
	_pending = id
	var fields := {"domainId": id}
	if resource != "":
		fields["chosenTrickleResource"] = resource
	session.command("CHOOSE_DOMAIN", fields)
	host.refresh()
