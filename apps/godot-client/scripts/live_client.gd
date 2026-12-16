class_name LiveClient
extends Node
## One WebSocket to the game server, speaking its JSON messages. Sends AUTH as
## soon as the socket opens; everything the server says comes out of `message`.

signal message(type: String, body: Dictionary)
signal closed(reason: String)

var _socket := WebSocketPeer.new()
var _token := ""
var _authed := false
var _started := false
var _closed := false


func connect_to(url: String, token: String) -> Error:
	_token = token
	# The first message carries the player's whole view of the world.
	_socket.inbound_buffer_size = 64 * 1024 * 1024
	_socket.max_queued_packets = 8192
	_started = true
	return _socket.connect_to_url(url)


func is_open() -> bool:
	return _socket.get_ready_state() == WebSocketPeer.STATE_OPEN


func send(body: Dictionary) -> void:
	if is_open():
		_socket.send_text(JSON.stringify(body))


func _process(_delta: float) -> void:
	if not _started or _closed:
		return
	_socket.poll()
	var state := _socket.get_ready_state()
	if state == WebSocketPeer.STATE_OPEN:
		if not _authed:
			_authed = true
			send({"type": "AUTH", "token": _token})
		while _socket.get_available_packet_count() > 0:
			var parsed: Variant = JSON.parse_string(_socket.get_packet().get_string_from_utf8())
			if parsed is Dictionary and parsed.has("type"):
				message.emit(String(parsed["type"]), parsed)
	elif state == WebSocketPeer.STATE_CLOSED:
		_closed = true
		var reason := _socket.get_close_reason()
		closed.emit(reason if reason != "" else ("connection closed (%d)" % _socket.get_close_code() if _authed else "could not reach the server"))
