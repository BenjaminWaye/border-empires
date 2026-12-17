class_name HudScreenTownUpgrade
extends RefCounted
## The left panel's Upgrade block (.v2t-grow-wrap in client-hud-v2-town.ts):
## the button (gold, unless the upgrade goes into, or the town already is,
## Unruly), its cost, why it is greyed, and the warning when the upgraded
## town would be short of sedative biota (upgradeBiotaWarning in
## client-hud-v2-town-biota-fix.ts, from nextTierBiotaShortfall in
## client-town-biota-forecast.ts: the simulation's allocateBiotaSlots re-run
## with this town at its next tier), then what biota is, the fix and where
## it is (upgradeBiotaFixHtml) when the town is not already short.

const K := preload("res://scripts/hud_screen_town_kit.gd")
const T := preload("res://scripts/hud_screen_town_text.gd")
## BIOTA_SLOTS_BY_TIER (frontier-resource-effects.ts).
const BIOTA_BY_TIER := {"SETTLEMENT": 0, "TOWN": 0, "CITY": 1, "GREAT_CITY": 3, "METROPOLIS": 6}
const SLOTS_PER_SITE := 2  # BIOTA_SLOTS_PER_SITE
## townPopulationMultiplier (server-game-constants.ts).
const COIN_BY_TIER := {"CITY": 1.25, "GREAT_CITY": 1.75, "METROPOLIS": 2.1}

var screen: HudScreenTown
var session: LiveSession
var index := -1
var phone := false


func _init(owner: HudScreenTown, at: int, compact: bool) -> void:
	screen = owner
	session = owner.session
	index = at
	phone = compact


## The town's supply at its next tier when it would fall short, {received, needed}; {} when not, or unknown.
func shortfall() -> Dictionary:
	var town: Variant = session.tile(index).get("town")
	var upgrade: Variant = town.get("nextPopulationTierUpgrade") if town is Dictionary else null
	if not (upgrade is Dictionary) or not bool(upgrade.get("available", false)):
		return {}
	var target := String(upgrade.get("targetTier", ""))
	var needed := int(BIOTA_BY_TIER.get(target, 0))
	var breakdown: Variant = session.player.get("manpowerBreakdown")
	var list: Variant = breakdown.get("biotaTowns") if breakdown is Dictionary else null
	if needed <= 0 or not (list is Array):
		return {}
	var key := "%d,%d" % [index % session.world.width, index / session.world.width]
	var own: Dictionary = {}
	for entry: Variant in list:
		if entry is Dictionary and String(entry.get("tileKey", "")) == key:
			own = entry
	if own.is_empty():
		return {}
	var local := int(own.get("local", 0))
	if local >= int(own.get("needed", 0)) and local > 0:
		return {}
	# allocateBiotaSlots: oldest first (list order), each town's own Vivaria first, then the sites' slots.
	var drawn := 0
	for entry: Variant in list:
		drawn += int(entry.get("received", 0)) - int(entry.get("local", 0))
	var slots: Dictionary = session.player.get("resourceSlots", {}) if session.player.get("resourceSlots") is Dictionary else {}
	var sites := int(slots.get("bonusSupply", {}).get("supply", {}).get("LUXURY_BIOTA", 0)) if slots.get("bonusSupply") is Dictionary else 0
	var remaining := maxi(maxi(0, sites) * SLOTS_PER_SITE, drawn)
	for entry: Variant in list:
		var need := needed if String(entry.get("tileKey", "")) == key else int(entry.get("needed", 0))
		if need <= 0:
			continue
		var vivaria := mini(need, int(entry.get("local", 0)))
		var from_sites := mini(need - vivaria, remaining)
		remaining -= from_sites
		if String(entry.get("tileKey", "")) == key:
			var received := vivaria + from_sites
			return {"received": received, "needed": need, "target": target} if received < need else {}
	return {}


## upgradeBiotaWarning: less than now, no more than now, or only part of the new tier's gain, for manpower and Coin.
func warning(current: String, current_supply: Dictionary, short: Dictionary) -> String:
	var target := String(short["target"])
	var label := T.tier_label(target)
	var cap := func(tier: String) -> float: return float(T.manpower(tier, "GRASS", false).get("cap", 0))
	var coin := func(tier: String) -> float: return float(COIN_BY_TIER.get(tier, 1.0))
	var manpower := _effect(cap, current, _share(current_supply), target, _share(short))
	var gold := _effect(coin, current, _share(current_supply), target, _share(short))
	var words := func(effect: String, what: String) -> String:
		return "less %s than now" % what if effect == "less" else ("no more %s than now" % what if effect == "same" else "only part of a %s's extra %s" % [label, what])
	var text: String = words.call(manpower, "manpower and Coin").replace("no more manpower and Coin", "no more manpower or Coin") if manpower == gold else "%s and %s" % [words.call(gold, "Coin"), words.call(manpower, "manpower")]
	return "Will be Unruly as a %s (%d of %d sedative biota): %s until supplied" % [label, short["received"], short["needed"], text]


func _share(supply: Dictionary) -> float:
	var needed := int(supply.get("needed", 0))
	return 1.0 if needed <= 0 else minf(1.0, float(supply.get("received", 0)) / needed)


func _effect(value: Callable, now_tier: String, now_share: float, after_tier: String, after_share: float) -> String:
	var base: float = value.call("TOWN")
	var now: float = base + (float(value.call(now_tier)) - base) * now_share
	var after: float = base + (float(value.call(after_tier)) - base) * after_share
	return "less" if after < now - 1e-6 else ("same" if after <= now + 1e-6 else "part")


## The Upgrade block; null when the town offers no upgrade. `extras` gives the biota steps, fix and where button.
func build(action: Dictionary, extras: HudScreenTownExtras, biota: Dictionary, alerted: bool) -> Control:
	if action.is_empty():
		return null
	var short := shortfall()
	var unruly := not short.is_empty() or alerted
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 6)
	# Same look as before, but never the gold button when the upgrade goes into (or the town is) Unruly.
	var node := K.label_button(String(action["label"]), HudKit.title_font, 13, HudKit.TEXT if unruly else Color("120f0b"), HudKit.WELL if unruly else HudKit.GOLD, HudKit.GILT if unruly else HudKit.GOLD, HudKit.GOLD if unruly else HudKit.GOLD_HI)
	node.custom_minimum_size = Vector2(0, 40)
	node.disabled = bool(action.get("disabled", false))
	node.pressed.connect(screen.run_action.bind("grow_town"))
	box.add_child(node)
	box.add_child(K.mono(String(action.get("detail", "")), 11, HudKit.TAN))
	if node.disabled:
		box.add_child(K.mono(String(action.get("reason", "")), 11, HudKit.AMBER))
	var size := 12
	if not short.is_empty():
		var tier := String(session.tile(index).get("town", {}).get("populationTier", "TOWN"))
		box.add_child(K.spectral(warning(tier, biota, short), size, HudKit.AMBER, true))
		if not alerted:
			var steps := extras.steps(biota)
			box.add_child(K.spectral(extras.explainer(), 13, HudKit.TAN, true))
			var made := extras.fix(steps)
			if not made.is_empty():
				box.add_child(extras.fix_button(made))
			var where := extras.where_button(steps, made)
			if where != null:
				box.add_child(where)
	return K.pad(box, [4, 12, 4, 12] if phone else [6, 18, 6, 18])

