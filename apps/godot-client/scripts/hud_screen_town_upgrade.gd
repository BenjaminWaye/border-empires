class_name HudScreenTownUpgrade
extends RefCounted
## The left panel's Upgrade block (.v2t-grow-wrap in client-hud-v2-town.ts):
## the button (gold, unless the upgrade goes into, or the town already is,
## Unruly), its cost, why it is greyed, and the warning when the upgraded
## town would be short of sedative biota (upgradeBiotaWarning in
## client-hud-v2-town-biota-fix.ts, from HudScreenTownUpgradeRules), then
## what biota is, the fix and where it is (upgradeBiotaFixHtml) when the town
## is not already short. For a while after an upgrade lands, its result shows
## above the button (townTierUpgradeNote).

const K := preload("res://scripts/hud_screen_town_kit.gd")
const T := preload("res://scripts/hud_screen_town_text.gd")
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


## The biota outlook at the town's next tier (HudScreenTownUpgradeRules.forecast); {} when supplied or no upgrade is offered.
func shortfall() -> Dictionary:
	var town: Variant = session.tile(index).get("town")
	var upgrade: Variant = town.get("nextPopulationTierUpgrade") if town is Dictionary else null
	if not (upgrade is Dictionary) or not bool(upgrade.get("available", false)):
		return {}
	return HudScreenTownUpgradeRules.forecast(BuildCatalogState.new(session), index, String(upgrade.get("targetTier", "")))


## upgradeBiotaWarning: less than now, no more than now, or only part of the new tier's gain, for manpower and Coin;
## when only the shared sites are short, which town goes Unruly is not known.
static func warning(current: String, target: String, current_supply: Dictionary, short: Dictionary) -> String:
	if short["kind"] == "shared":
		return "Biota short by %d after the upgrade: a town may go Unruly" % short["short_by"]
	var label := T.tier_label(target)
	var cap := func(tier: String) -> float: return float(T.manpower(tier, "GRASS", false).get("cap", 0))
	var coin := func(tier: String) -> float: return float(COIN_BY_TIER.get(tier, 1.0))
	var manpower := _effect(cap, current, _share(current_supply), target, _share(short))
	var gold := _effect(coin, current, _share(current_supply), target, _share(short))
	var words := func(effect: String, what: String) -> String:
		return "less %s than now" % what if effect == "less" else ("no more %s than now" % what if effect == "same" else "only part of a %s's extra %s" % [label, what])
	var text: String = words.call(manpower, "manpower and Coin").replace("no more manpower and Coin", "no more manpower or Coin") if manpower == gold else "%s and %s" % [words.call(gold, "Coin"), words.call(manpower, "manpower")]
	return "Will be Unruly as a %s (%d of %d sedative biota): %s until supplied" % [label, short["received"], short["needed"], text]


static func _share(supply: Dictionary) -> float:
	var needed := int(supply.get("needed", 0))
	return 1.0 if needed <= 0 else minf(1.0, float(supply.get("received", 0)) / needed)


static func _effect(value: Callable, now_tier: String, now_share: float, after_tier: String, after_share: float) -> String:
	var base: float = value.call("TOWN")
	var now: float = base + (float(value.call(now_tier)) - base) * now_share
	var after: float = base + (float(value.call(after_tier)) - base) * after_share
	return "less" if after < now - 1e-6 else ("same" if after <= now + 1e-6 else "part")


## The Upgrade block; null when the town offers no upgrade and has no fresh result. `extras` gives the biota steps, fix and where button.
func build(action: Dictionary, extras: HudScreenTownExtras, biota: Dictionary, alerted: bool) -> Control:
	var landed := HudScreenTownUpgradeConfirm.note(index, session.now_ms())
	if action.is_empty() and landed == "":
		return null
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 6)
	if landed != "":
		box.add_child(K.spectral(landed, 13, HudKit.GOLD_HI, true))
	if not action.is_empty():
		_offer(box, action, extras, biota, alerted)
	return K.pad(box, [4, 12, 4, 12] if phone else [6, 18, 6, 18])


func _offer(box: VBoxContainer, action: Dictionary, extras: HudScreenTownExtras, biota: Dictionary, alerted: bool) -> void:
	var short := shortfall()
	var unruly := not short.is_empty() or alerted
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
		var target := String(session.tile(index).get("town", {}).get("nextPopulationTierUpgrade", {}).get("targetTier", ""))
		box.add_child(K.spectral(warning(tier, target, biota, short), size, HudKit.AMBER, true))
		if not alerted and short["kind"] == "town":
			var steps := extras.steps(biota)
			box.add_child(K.spectral(extras.explainer(), 13, HudKit.TAN, true))
			var made := extras.fix(steps)
			if not made.is_empty():
				box.add_child(extras.fix_button(made))
			var where := extras.where_button(steps, made)
			if where != null:
				box.add_child(where)
