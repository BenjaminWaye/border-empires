class_name AmbientLayers
extends Node3D
## The ambient map layers (web-ui-map.md section 3b, rows M24-M28, M36-M37,
## M41-M45, M49, M54-M55): smoke, dust, crews, tints, range rings, badges,
## clues and fields drawn over the live map. One hook in live_game.gd adds
## them all; each layer is its own ambient_*.gd file and keeps its own costs.

var game: LiveGame
var layers := {}


## Hook: live_game.gd setup, after the orders hub is set up.
static func attach(live: LiveGame) -> AmbientLayers:
	var root := AmbientLayers.new()
	root.game = live
	root.name = "AmbientLayers"
	live.add_child(root)
	for entry: Array in [
		["smoke", AmbientVillageSmoke.new()],
		["dust", AmbientBorderDust.new()],
		["tint", AmbientFrontierTint.new()],
		["shield", AmbientAetherShield.new()],
		["rings", AmbientRangeRings.new()],
		["badges", AmbientBadges.new()],
		["crew", AmbientExpandCrew.new()],
		["clues", AmbientProspectClue.new()],
		["relics", AmbientRelicHints.new()],
		["orders", AmbientOrderMarks.new()],
		["charges", ChargeMarks.new()],
	]:
		root.add_child(entry[1])
		entry[1].call("setup", live)
		root.layers[entry[0]] = entry[1]
	AmbientTestInject.attach(live)
	return root


var _stats_clock := 0.0


## --ambient-stats: test flag, prints what each layer draws every 3 s.
func _process(delta: float) -> void:
	if not game.host._args.has("ambient-stats"):
		set_process(false)
		return
	_stats_clock += delta
	if _stats_clock < 3.0:
		return
	_stats_clock = 0.0
	var parts := PackedStringArray()
	for key: String in layers:
		var node: Node = layers[key]
		var count := 0
		for child: Node in node.find_children("*", "MultiMeshInstance3D", true, false):
			count += (child as MultiMeshInstance3D).multimesh.instance_count
		parts.append("%s %d" % [key, count])
	var towns := PackedStringArray()
	for index: int in game.session.town_tiles.keys().slice(0, 6):
		var state := game.session.tile(index)
		towns.append("%d,%d %s %s g=%s" % [index % game.world.width, index / game.world.width, state.get("ownerId", "-"), state.get("ownershipState", "-"), state.get("town", {}).get("populationGrowthPerMinute", "?")])
	print("ambient: ", " · ".join(parts), " | towns ", towns)
