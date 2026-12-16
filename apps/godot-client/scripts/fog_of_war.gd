class_name FogOfWar
extends RefCounted
## Demo fog of war for the Diorama look: land and sea within REACH tiles of the
## player's territory are explored, the rest lies under the storm. The real
## game sends explored tiles from the server; this stands in for it.

const REACH := 9
const FADE := 4

var explored := PackedByteArray()
var texture: ImageTexture


func build(world: WorldData, territory: Territory, empire: int) -> void:
	var count := world.width * world.height
	var distance := PackedInt32Array()
	distance.resize(count)
	distance.fill(REACH + FADE + 1)
	var queue := PackedInt32Array()
	for index in count:
		if territory.owners[index] == empire:
			distance[index] = 0
			queue.append(index)
	var head := 0
	while head < queue.size():
		var index := queue[head]
		head += 1
		var next := distance[index] + 1
		if next > REACH + FADE:
			continue
		var x := index % world.width
		var y := index / world.width
		for offset in Territory.NEIGHBORS:
			var nx := x + offset.x
			var ny := y + offset.y
			if not world.in_bounds(nx, ny):
				continue
			var neighbor := world.index_of(nx, ny)
			if distance[neighbor] > next:
				distance[neighbor] = next
				queue.append(neighbor)
	explored.resize(count)
	var bytes := PackedByteArray()
	bytes.resize(count)
	for index in count:
		explored[index] = 1 if distance[index] <= REACH else 0
		bytes[index] = int(clampf(1.0 - float(distance[index] - REACH + FADE * 0.5) / FADE, 0.0, 1.0) * 255.0)
	texture = ImageTexture.create_from_image(Image.create_from_data(world.width, world.height, false, Image.FORMAT_R8, bytes))


func is_explored(index: int) -> bool:
	return explored.is_empty() or explored[index] == 1
