class_name HudScreenAfcState
extends RefCounted
## The AFC fields the web keeps per session (client-afc-state.ts
## applyAfcStateMessage, plus the scout drone's charges from
## client-scout-drone-state.ts), held by LiveSession so they stay current while
## the AFC screen is closed. Times are server times; compare with
## LiveSession.now_ms(), which carries the server clock offset (the web turns
## server times into local ones instead, which comes to the same).

const OUTCOME_TYPES := ["INIT", "PLAYER_UPDATE", "TECH_UPDATE", "DOMAIN_UPDATE", "TRUCE_UPDATE"]

var ruleset := ""
## Unknown (null) until the server says; then true or false.
var install_allowed: Variant = null
var outcome := ""
var previews := {}
var forced_truce_until := 0.0
var hijack_ready_at := 0.0
var free_forts_used := 0
var call_downs_used := 0
## {max, refillMs, usedAt} from SCOUT_DRONE / SCOUT_CHARGE_GRANTED; empty
## until the first one (the web then shows the full default, 8/8).
var charges := {}


func take(type: String, body: Dictionary) -> void:
	if type.begins_with("SCOUT_") and body.get("charges") is Dictionary:
		var raw: Dictionary = body["charges"]
		if _number(raw.get("max")) and _number(raw.get("refillMs")) and raw.get("usedAt") is Array:
			charges = {"max": float(raw["max"]), "refillMs": float(raw["refillMs"]), "usedAt": (raw["usedAt"] as Array).filter(_number)}
		return
	if not (type in OUTCOME_TYPES):
		return
	if type == "INIT" and body.get("player") is Dictionary:
		_apply(body["player"])
	_apply(body)


func _apply(payload: Dictionary) -> void:
	if payload.get("afcUpgradeRuleset") == "afc-v1":
		ruleset = "afc-v1"
	if payload.get("afcUpgradeInstallAllowed") is bool:
		install_allowed = payload["afcUpgradeInstallAllowed"]
	if _number(payload.get("forcedTruceCooldownUntil")):
		forced_truce_until = float(payload["forcedTruceCooldownUntil"])
	var campaign: Variant = payload.get("afcCampaign")
	if campaign is Dictionary:
		if _number(campaign.get("hijackReadyAt")):
			hijack_ready_at = float(campaign["hijackReadyAt"])
		if _number(campaign.get("freeFortsUsed")):
			free_forts_used = int(campaign["freeFortsUsed"])
		if _number(campaign.get("callDownsUsed")):
			call_downs_used = int(campaign["callDownsUsed"])
	var seen: Variant = payload.get("afcInstallationPreviews")
	if seen is Dictionary:
		previews = {}
		for key: Variant in seen:
			if seen[key] is String and previews.size() < 2:
				previews[String(key)] = seen[key]
	var result: Variant = payload.get("afcInstallationOutcome")
	if result is Dictionary:
		if _number(result.get("deliveredPopulation")):
			outcome = "%d population delivered to your core towns." % int(result["deliveredPopulation"])
		elif _number(result.get("fallbackFoodSlots")) and int(result["fallbackFoodSlots"]) == 1:
			outcome = "No eligible deposit: orbital supplies provide 1 additional FOOD slot."
		elif _number(result.get("deliveredBuildings")):
			outcome = "%d %s boosting buildings delivered." % [int(result["deliveredBuildings"]), String(result.get("resource", "resource"))]
		else:
			outcome = ""


static func _number(value: Variant) -> bool:
	return (value is float or value is int) and is_finite(float(value))
