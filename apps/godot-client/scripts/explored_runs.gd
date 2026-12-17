class_name ExploredRuns
extends RefCounted
## Decodes the server's explored-memory record for one world.


## Explored memory arrives as alternating run lengths over y * width + x,
## starting with an unexplored run. Returns the explored tile indices, or
## nothing when the record is for a world of another size.
static func decode(record: Variant, width: int, height: int) -> PackedInt32Array:
	var out := PackedInt32Array()
	if not (record is Dictionary) or int(record.get("width", 0)) != width or int(record.get("height", 0)) != height:
		return out
	var cell := 0
	var on := false
	var limit := width * height
	for run: Variant in record.get("runs", []):
		var length := maxi(int(run), 0)
		if on:
			for i in range(cell, mini(cell + length, limit)):
				out.append(i)
		cell += length
		on = not on
	return out
