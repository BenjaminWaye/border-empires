class_name WorldRanges
extends RefCounted

## Mountain-range shaping for WorldData: the range depth field and the ridged
## crags carved into it. Mirrors shaders/terrain_height.gdshaderinc.


## Distance from each point inside a mountain range to the range's edge
## (a chamfer distance transform at RANGE_RES samples per tile). Raising the
## ground by it gives every range one continuous crest along its middle.
static func build_depth(world: WorldData) -> PackedFloat32Array:
	var res := WorldData.RANGE_RES
	var width := world.width
	var w := width * res
	var h := world.height * res
	var field := PackedFloat32Array()
	field.resize(w * h)
	var rows: Array = []
	for ty in world.height:
		var row := PackedInt32Array()
		for tx in width:
			if world.terrain[ty * width + tx] == WorldData.TERRAIN_MOUNTAIN:
				row.append(tx)
		rows.append(row)
		for tx: int in row:
			for sy in res:
				for sx in res:
					field[(ty * res + sy) * w + tx * res + sx] = 1e6
	for y in h:
		for tx: int in rows[y / res]:
			for x in range(tx * res, (tx + 1) * res):
				var i := y * w + x
				var best := field[i]
				if x > 0:
					best = minf(best, field[i - 1] + 1.0)
				if y > 0:
					best = minf(best, field[i - w] + 1.0)
					if x > 0:
						best = minf(best, field[i - w - 1] + 1.414)
					if x < w - 1:
						best = minf(best, field[i - w + 1] + 1.414)
				field[i] = best if x > 0 and y > 0 else 0.5
	for y in range(h - 1, -1, -1):
		var row: PackedInt32Array = rows[y / res]
		for k in range(row.size() - 1, -1, -1):
			var tx := row[k]
			for x in range((tx + 1) * res - 1, tx * res - 1, -1):
				var i := y * w + x
				var best := field[i]
				if x < w - 1:
					best = minf(best, field[i + 1] + 1.0)
				if y < h - 1:
					best = minf(best, field[i + w] + 1.0)
					if x < w - 1:
						best = minf(best, field[i + w + 1] + 1.414)
					if x > 0:
						best = minf(best, field[i + w - 1] + 1.414)
				field[i] = best if x < w - 1 and y < h - 1 else 0.5
	for i in field.size():
		field[i] = maxf(field[i] - 0.5, 0.0) / res
	return field


## Bilinear sample of the range depth, in tiles (matches the GPU).
static func depth(world: WorldData, wx: float, wz: float) -> float:
	var field := world.range_field
	var w := world.width * WorldData.RANGE_RES
	var h := world.height * WorldData.RANGE_RES
	var fx := wx * WorldData.RANGE_RES - 0.5
	var fy := wz * WorldData.RANGE_RES - 0.5
	var tx := fx - floorf(fx)
	var ty := fy - floorf(fy)
	var x0 := posmod(floori(fx), w)
	var x1 := (x0 + 1) % w
	var y0 := posmod(floori(fy), h) * w
	var y1 := (posmod(floori(fy), h) + 1) % h * w
	var top := lerpf(field[y0 + x0], field[y0 + x1], tx)
	var bottom := lerpf(field[y1 + x0], field[y1 + x1], tx)
	return lerpf(top, bottom, ty)


## Ridged multifractal, 0..1: creased noise layered at five sizes, each layer
## strongest on the crests of the one before, so a range breaks into
## sub-peaks, spurs and gullies with knife edges.
static func ridged(world: WorldData, x: float, z: float) -> float:
	var total := 0.0
	var weight := 1.0
	var amplitude := 0.5
	var frequency := 0.075
	for octave in 5:
		var crease := 1.0 - absf(world.smooth_relief(x * frequency + 0.21 + octave * 0.37, z * frequency + 0.83 - octave * 0.19) * 2.0 - 1.0)
		crease *= crease * weight
		total += crease * amplitude
		weight = clampf(crease * 2.2, 0.0, 1.0)
		amplitude *= 0.5
		frequency *= 2.1
	return total
