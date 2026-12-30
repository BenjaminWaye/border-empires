class_name HudScreenAfcText
extends RefCounted
## The wording the web AFC panel takes from other client modules: an upgrade's
## benefit line (formatDomainBenefitSummary, client-effect-summary-label.ts),
## its price (formatDomainCost), how many upgrades are ready
## (readyAfcUpgradeCount) and the scout drone's charge clock.

const RESOURCES := ["FOOD", "TITANIUM", "CRYSTAL", "UMBRITE"]
const SCOUT_MAX := 8
const SCOUT_REFILL_MS := 4.0 * 60.0 * 60000.0
const STYLES := {"vanguard": "Vanguard · Conquest", "bastion": "Bastion · Defense", "dominion": "Dominion · Expansion", "exchequer": "Exchequer · Core economy", "oracle": "Oracle · Aether intelligence", "chancery": "Chancery · Diplomacy"}
## key -> [wording, text]. "up": +N% over 1; "down": -N% under 1 (cheaper is
## minus); "add": the number; "points": N x 100; "first": a count.
const NUMBERS := {
	"musterMaxTilesAdd": ["add", "Muster flags at once +%s"],
	"dockGoldOutputMult": ["up_plus", "Dock income +%s%%"],
	"dockConnectionBonusPerLink": ["points", "Connected dock income +%s%% per link"],
	"manufactoryCrystalUpkeepMult": ["cut", "Manufactory crystal upkeep -%s%%"],
	"firstTownsFoodSlotWaiverCount": ["add", "First %s towns need 1 fewer FOOD slot"],
	"settlementSpeedMult": ["up", "Garrison speed %s%%"],
	"developmentProcessCapacityAdd": ["add", "Development slots +%s"],
	"abilityCooldownMult": ["down", "All ability cooldowns %s%%"],
	"sabotageCooldownMult": ["down", "Sabotage cooldown %s%%"],
	"newSettlementDefenseMult": ["up", "Newly garrisoned tile defense %s%%"],
	"townFoodUpkeepMult": ["down", "Town food upkeep %s%%"],
	"townGoldOutputMult": ["up", "Town coin output %s%%"],
	"firstThreeTownsGoldOutputMult": ["up", "First 3 towns coin %s%%"],
	"firstThreeTownsPopulationGrowthMult": ["up", "First 3 towns growth %s%%"],
	"manufactoryIncomeBonusAdd": ["points", "Manufactory income +%s pts"],
	"manufactoryCapBonusAdd": ["points", "Manufactory coin cap +%s pts"],
	"manufactoryBonusMult": ["up", "Manufactory bonus %s%%"],
	"incubationEngineBonusMult": ["up", "Incubation Engine growth %s%%"],
	"incubationEngineCapBonusAddPctPoints": ["points", "Incubation Engine growth +%s pts"],
	"populationGrowthMult": ["up", "Population growth %s%%"],
	"populationIncomeMult": ["up", "Town income from population %s%%"],
	"growthPauseDurationMult": ["down", "War growth pause %s%%"],
	"buildCapacityAdd": ["signed", "Build capacity %s"],
	"harvestCapMult": ["up", "Harvest cap %s%%"],
	"fortDefenseMult": ["up", "Fort defense %s%%"],
	"fortBuildGoldCostMult": ["down", "Fort cost %s%%"],
	"fortBuildSpeedMult": ["up", "Fort build speed %s%%"],
	"fortBuildManpowerCostMult": ["down", "Fort manpower cost %s%%"],
	"relayBeaconBuildManpowerCostMult": ["down", "Relay Beacon manpower cost %s%%"],
	"structureBuildManpowerCostMult": ["down", "Building manpower cost %s%%"],
	"fortTitaniumSlotWaiverCount": ["add", "First %s Forts need no TITANIUM slot"],
	"settledDefenseNearFortMult": ["up", "Garrisoned defense near forts %s%%"],
	"attackVsBarbariansMult": ["up", "Attack vs Insurgents %s%%"],
	"outpostAttackMult": ["up", "Outpost attack %s%%"],
	"outpostUmbriteSlotWaiverCount": ["add", "First %s Siege Batteries need no UMBRITE slot"],
	"outpostGoldUpkeepMult": ["down", "Outpost coin upkeep %s%%"],
	"outpostDeploymentSpeedMult": ["up", "Outpost deployment speed %s%%"],
	"revealCapacityBonus": ["add", "Reveal capacity +%s"],
	"visionRadiusBonus": ["add", "Empire vision radius +%s"],
	"townVisionRadiusBonus": ["add", "Town vision radius +%s"],
	"outpostVisionRadiusBonus": ["add", "Light/Siege Battery vision radius +%s"],
	"observatoryRangeBonus": ["add", "Aether Tower range +%s"],
	"observatoryProtectionRadiusBonus": ["add", "Aether Tower protection radius +%s"],
	"observatoryCastRadiusBonus": ["add", "Aether Tower cast radius +%s"],
	"settledDefenseMult": ["up", "Garrisoned defense %s%%"],
	"attackVsSettledMult": ["up", "Attack vs garrisoned %s%%"],
	"attackVsFortsMult": ["up", "Attack vs forts %s%%"],
	"economicStructureBuildSpeedMult": ["up", "Economic build speed %s%%"],
	"populationCapFirst3TownsMult": ["up", "First 3 towns pop cap %s%%"],
	"observatoryVisionBonus": ["add", "Aether Tower vision +%s"],
	"observatoryShotsMult": ["add", "Aether Tower shots ×%s"],
}


static func _plain(value: float) -> String:
	return str(int(value)) if is_equal_approx(value, roundf(value)) else str(value)


static func _whole(value: float) -> String:
	return str(int(round(value)))


static func effect_label(key: String, value: Variant) -> String:
	var fixed: Dictionary = HudScreenManifestData.tables().get("effectLabels", {})
	if value is bool:
		return String(fixed.get(key, "")) if value and key != "dockRoutesVisible" else ("Shows dock routes" if value and key == "dockRoutesVisible" else "")
	if key == "revealResource" and value is String and value != "":
		return "Reveals %s%s" % [value.substr(0, 1).to_upper(), value.substr(1).to_lower()]
	if key == "resourceOutputMult" and value is Dictionary:
		var parts := PackedStringArray()
		for pair: Array in [["farm", "Farm"], ["fish", "Fish"], ["titanium", "Titanium"], ["crystal", "Crystal"], ["umbrite", "Umbrite"]]:
			var amount: Variant = value.get(pair[0])
			if (amount is float or amount is int) and not is_equal_approx(float(amount), 1.0):
				parts.append("%s output +%s%%" % [pair[1], _whole((float(amount) - 1.0) * 100.0)])
		return " | ".join(parts)
	if not (value is float or value is int):
		return ""
	var number := float(value)
	match key:
		"allTownsFoodSlotWaiverPerTown":
			return "Every town needs %s fewer FOOD slot%s" % [_plain(number), "" if is_equal_approx(number, 1.0) else "s"]
		"connectedTownStepBonusAdd":
			var points := int(round(number * 100.0))
			return "Connected-city income +%d pts per linked city (max +%d pts)" % [points, points * 3]
		"attackResolveSpeedReduceMs":
			return "Attacks resolve %ds faster" % int(round(number / 1000.0))
		"chosenResourceSlotGrant":
			return "Pick one on confirm: +%s free slot of chosen resource" % _plain(number) if number > 0.0 else ""
	if not NUMBERS.has(key):
		return ""
	var form: Array = NUMBERS[key]
	var shown := _plain(number)
	match String(form[0]):
		"up":
			shown = ("+" if number > 1.0 else "") + _whole((number - 1.0) * 100.0)
		"up_plus":
			shown = _whole((number - 1.0) * 100.0)
		"down":
			shown = ("-" if number < 1.0 else "+") + _whole(absf((1.0 - number) * 100.0))
		"cut":
			shown = _whole((1.0 - number) * 100.0)
		"points":
			shown = _whole(number * 100.0)
		"signed":
			shown = ("+" if number >= 0.0 else "") + _plain(number)
	return String(form[1]) % shown


## formatDomainBenefitSummary.
static func benefit(upgrade: Dictionary) -> String:
	var summary := String(upgrade.get("mechanicalSummary", ""))
	if summary != "":
		return summary
	var effects: Variant = upgrade.get("effects")
	var lines := PackedStringArray()
	if effects is Dictionary:
		var combined := ""
		if effects.get("observatoryRangeBonus") is float or effects.get("observatoryRangeBonus") is int:
			combined = "Aether Tower range +%s" % _plain(float(effects["observatoryRangeBonus"]))
		elif effects.has("observatoryProtectionRadiusBonus") and effects.has("observatoryCastRadiusBonus") and effects["observatoryProtectionRadiusBonus"] == effects["observatoryCastRadiusBonus"]:
			combined = "Aether Tower range +%s" % _plain(float(effects["observatoryCastRadiusBonus"]))
		var inserted := false
		for key: String in effects:
			if combined != "" and key in ["observatoryRangeBonus", "observatoryProtectionRadiusBonus"] and not inserted:
				lines.append(combined)
				inserted = true
				continue
			if combined != "" and key == "observatoryCastRadiusBonus":
				continue
			var label := effect_label(key, effects[key])
			if label != "":
				lines.append(label)
	return " | ".join(lines) if not lines.is_empty() else "Passive unlock"


## formatDomainCost over the checklist the web builds on every refresh
## (refreshLiveTechRequirements: "Requires <tech>", "Coin 40", "TITANIUM 20").
static func cost(upgrade: Dictionary, tech_name: String) -> String:
	var needs := HudScreenBase.as_dict(upgrade.get("requirements"))
	var gold := float(needs.get("gold", 0))
	var resources := HudScreenBase.as_dict(needs.get("resources"))
	var free := gold == 0.0 and resources.values().all(func(amount: Variant) -> bool: return not amount)
	if String(upgrade.get("mechanicalSummary", "")) != "" and free:
		return "Free · included with your Manifest tier"
	var checklist := PackedStringArray(["Requires %s" % tech_name])
	if gold > 0.0:
		checklist.append("Coin %s" % HudScreenBase.num(gold))
	for key: String in RESOURCES:
		if float(resources.get(key, 0)) > 0.0:
			checklist.append("%s %s" % [key, HudScreenBase.num(float(resources[key]))])
	var bits := PackedStringArray()
	var pattern := RegEx.create_from_string("(?i)coin|gold|food|titanium|crystal|umbrite")
	for label: String in checklist:
		if pattern.search(label) != null:
			bits.append(label)
	return " · ".join(bits) if not bits.is_empty() else "Cost not listed"


## readyAfcUpgradeCount, with `choices` the ids on offer.
static func ready_count(session: LiveSession, choices: Array, pending: String, ruleset: String, install_allowed: Variant) -> int:
	if String(session.player.get("id", "")) == "" or pending != "":
		return 0
	var held := HudScreenBase.as_array(session.player.get("domainIds"))
	var techs := HudScreenBase.as_array(session.player.get("techIds"))
	var chosen := {}
	for upgrade: Variant in session.domain_catalog:
		if upgrade is Dictionary and upgrade.get("id") in held:
			chosen[int(upgrade.get("tier", 0))] = true
	if ruleset == "afc-v1" or held.any(func(id: Variant) -> bool: return String(id).begins_with("afc-")):
		if install_allowed is bool and not install_allowed:
			return 0
		var unlocked := 0
		for tech: Variant in session.tech_catalog:
			if tech is Dictionary and tech.get("id") in techs:
				unlocked = maxi(unlocked, mini(5, int(tech.get("tier", 0))))
		var next := 0
		for tier in range(1, 6):
			if not chosen.has(tier):
				next = tier
				break
		if next == 0 or next > unlocked:
			return 0
		var offered := false
		for upgrade: Variant in session.domain_catalog:
			if upgrade is Dictionary and String(upgrade.get("id", "")).begins_with("afc-") and int(upgrade.get("tier", 0)) == next and upgrade.get("id") in choices:
				offered = true
		if not offered:
			return 0
		var open := 0
		for tier in range(1, unlocked + 1):
			if not chosen.has(tier):
				open += 1
		return open
	var ready := {}
	var gold := float(session.player.get("gold", 0))
	var stock := HudScreenBase.as_dict(session.player.get("strategicResources"))
	for upgrade: Variant in session.domain_catalog:
		if not (upgrade is Dictionary) or chosen.has(int(upgrade.get("tier", 0))) or not (upgrade.get("id") in choices):
			continue
		var needs_tech := String(upgrade.get("requiresTechId", ""))
		if needs_tech != "" and not (needs_tech in techs):
			continue
		var needs := HudScreenBase.as_dict(upgrade.get("requirements"))
		if gold < float(needs.get("gold", 0)):
			continue
		var short := false
		var resources := HudScreenBase.as_dict(needs.get("resources"))
		for key: String in resources:
			if float(stock.get(key, 0)) < float(resources[key] if resources[key] != null else 0):
				short = true
		if not short:
			ready[int(upgrade.get("tier", 0))] = true
	return ready.size()


## "5/8 · +1 in 3h 58m", or "8/8" (scoutChargeStatus).
static func scout_status(charges: Dictionary, now_ms: float) -> String:
	var cap := int(charges.get("max", SCOUT_MAX))
	var refill := float(charges.get("refillMs", SCOUT_REFILL_MS))
	var live: Array = HudScreenBase.as_array(charges.get("usedAt")).filter(func(at: Variant) -> bool: return now_ms - float(at) < refill)
	live.sort()
	var ready := maxi(0, cap - live.size())
	if ready >= cap or live.is_empty():
		return "%d/%d" % [ready, cap]
	return "%d/%d · +1 in %s" % [ready, cap, scout_clock(float(live[0]) + refill - now_ms)]


static func scout_clock(ms: float) -> String:
	var total := maxi(1, int(ceil(ms / 1000.0)))
	if total < 60:
		return "%ds" % total
	var minutes := total / 60
	if minutes < 10:
		return "%dm %02ds" % [minutes, total % 60]
	var whole := int(ceil(total / 60.0))
	if whole < 60:
		return "%dm" % whole
	return "%dh %02dm" % [whole / 60, whole % 60]
