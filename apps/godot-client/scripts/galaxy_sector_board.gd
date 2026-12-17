class_name GalaxySectorBoard
extends RefCounted
## This sector's public board (GET /sector/board): feeds the HUD's sector line
## ("Sector #001 · Imperial Sector", shared sectorTitle in
## packages/shared/src/hosted-sector/sector-identity.ts) with the real number.

const KEY := "board"
const IMPERIAL_SECTOR_NAME := "Imperial Sector"


static func attach(api: GalaxyApi, hud: Node) -> void:
	var clock: Variant = hud.get("_clock")
	if not (clock is Control) or clock.get_child_count() == 0 or clock.get_child(0).get_child_count() == 0:
		return
	var label := clock.get_child(0).get_child(0) as Label
	if label == null:
		return
	api.changed.connect(func(key: String) -> void:
		if key != KEY or api.code(KEY) != 200 or api.body(KEY).get("ok") != true or not is_instance_valid(label):
			return
		var number: Variant = api.body(KEY).get("sectorNumber")
		label.text = IMPERIAL_SECTOR_NAME if number == null else "Sector #%03d · %s" % [int(number), IMPERIAL_SECTOR_NAME])
	api.need(KEY, "/sector/board", 0.0, false)
