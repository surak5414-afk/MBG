"""Zero-dependency Python 3.13 asyncio HTTP + RFC 6455 WebSocket server for Mallu Battlegrounds."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import mimetypes
import os
import socket
import struct
import sys
from pathlib import Path
from typing import Dict, Optional, Set, Tuple
from urllib.parse import unquote, urlsplit

from game.characters import scan_characters
from game.engine import DT, GameEngine
from game.map_data import export_map
from game.weapons import HEAL_ITEMS, MAX_ARMOR, MAX_HP, MELEE_STATS, WEAPONS

ROOT = Path(__file__).resolve().parent
PUBLIC_DIR = ROOT / "public"
CHARS_DIR = ROOT / "characters"
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("audio/mpeg", ".mp3")
mimetypes.add_type("audio/ogg", ".ogg")
mimetypes.add_type("audio/wav", ".wav")
mimetypes.add_type("audio/mp4", ".m4a")
mimetypes.add_type("application/javascript", ".js")


def get_lan_ips() -> list[str]:
    ips: list[str] = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        primary = s.getsockname()[0]
        s.close()
        if primary and not primary.startswith("127."):
            ips.append(primary)
    except Exception:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127.") and ip not in ips:
                ips.append(ip)
    except Exception:
        pass
    return ips or ["127.0.0.1"]


def _is_benign_net_error(exc: BaseException | None) -> bool:
    if exc is None:
        return False
    if isinstance(exc, (ConnectionResetError, ConnectionAbortedError, BrokenPipeError, asyncio.IncompleteReadError)):
        return True
    if isinstance(exc, OSError) and getattr(exc, "winerror", None) in (10053, 10054, 10058, 121):
        return True
    return False


class WSClient:
    def __init__(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
        self.reader = reader
        self.writer = writer
        self.player_id: Optional[str] = None
        self.closed = False
        self._lock = asyncio.Lock()

    async def send_text(self, text: str) -> None:
        if self.closed:
            return
        payload = text.encode("utf-8")
        await self._send_frame(0x1, payload)

    async def send_json(self, obj: Dict) -> None:
        await self.send_text(json.dumps(obj, separators=(",", ":")))

    async def _send_frame(self, opcode: int, payload: bytes) -> None:
        if self.closed:
            return
        length = len(payload)
        header = bytearray([0x80 | opcode])
        if length < 126:
            header.append(length)
        elif length < 65536:
            header.append(126)
            header.extend(struct.pack("!H", length))
        else:
            header.append(127)
            header.extend(struct.pack("!Q", length))
        async with self._lock:
            try:
                self.writer.write(bytes(header) + payload)
                await self.writer.drain()
            except Exception:
                self.closed = True

    async def read_message(self) -> Optional[str]:
        chunks = bytearray()
        is_text = True
        while not self.closed:
            try:
                head = await self.reader.readexactly(2)
            except (asyncio.IncompleteReadError, ConnectionError, OSError):
                return None
            b1, b2 = head[0], head[1]
            fin = (b1 & 0x80) != 0
            opcode = b1 & 0x0F
            masked = (b2 & 0x80) != 0
            length = b2 & 0x7F

            if length == 126:
                ext = await self.reader.readexactly(2)
                length = struct.unpack("!H", ext)[0]
            elif length == 127:
                ext = await self.reader.readexactly(8)
                length = struct.unpack("!Q", ext)[0]

            if length > 4 * 1024 * 1024:
                return None

            mask = await self.reader.readexactly(4) if masked else b""
            data = await self.reader.readexactly(length) if length > 0 else b""
            if masked:
                data = bytes(b ^ mask[i & 3] for i, b in enumerate(data))

            if opcode == 0x8:  # Close
                await self._send_frame(0x8, b"")
                self.closed = True
                return None
            if opcode == 0x9:  # Ping
                await self._send_frame(0xA, data)
                continue
            if opcode == 0xA:  # Pong
                continue
            if opcode == 0x1:
                is_text = True
                chunks.extend(data)
            elif opcode == 0x0:
                chunks.extend(data)
            else:
                continue

            if fin and is_text:
                return chunks.decode("utf-8", errors="replace")
        return None

    async def close(self) -> None:
        if not self.closed:
            self.closed = True
            try:
                self.writer.close()
                await self.writer.wait_closed()
            except Exception:
                pass


class MBGServer:
    def __init__(self, host: str = "0.0.0.0", port: int = 8080):
        self.host = host
        self.port = port
        self._chars_cache = scan_characters(CHARS_DIR)
        self.engine = GameEngine(self.get_characters)
        self.clients: Set[WSClient] = set()
        self.map_data = export_map()

    def get_characters(self, rescan: bool = False):
        if rescan or not self._chars_cache:
            self._chars_cache = scan_characters(CHARS_DIR)
        return self._chars_cache

    async def broadcast(self, obj: Dict) -> None:
        if not self.clients:
            return
        payload = json.dumps(obj, separators=(",", ":"))
        dead = []
        for c in list(self.clients):
            if c.closed:
                dead.append(c)
                continue
            await c.send_text(payload)
        for c in dead:
            self.clients.discard(c)

    async def game_loop(self) -> None:
        loop = asyncio.get_running_loop()
        next_tick = loop.time()
        last_lobby_sig = ""
        tick_count = 0
        while True:
            now = loop.time()
            sleep_for = next_tick - now
            if sleep_for > 0:
                await asyncio.sleep(sleep_for)
            next_tick = max(next_tick + DT, loop.time())

            try:
                if self.engine.phase == "lobby":
                    snap = self.engine.lobby_snapshot()
                    sig = json.dumps(snap, sort_keys=True)
                    if sig != last_lobby_sig:
                        last_lobby_sig = sig
                        await self.broadcast({"t": "lobby", **snap})
                    tick_count = 0
                else:
                    last_lobby_sig = ""
                    self.engine.step()
                    tick_count += 1
                    # Simulate physics at 30 Hz, broadcast compact delta state at 15 Hz
                    # (cuts tunnel bandwidth massively while keeping events & feel crisp!)
                    if tick_count % 2 == 0 or self.engine.phase == "ended":
                        evs = self.engine.drain_events()
                        force_full = (tick_count == 2) or (tick_count % 450 == 0)
                        snap = self.engine.game_snapshot(evs, force_full=force_full)
                        await self.broadcast(snap)
            except Exception as exc:
                print(f"[tick error] {exc}", file=sys.stderr)

    async def _send_http(
        self,
        writer: asyncio.StreamWriter,
        status: str,
        content_type: str,
        body: bytes,
        extra_headers: Optional[Dict[str, str]] = None,
        head_only: bool = False,
    ) -> None:
        headers = [
            f"HTTP/1.1 {status}",
            f"Content-Type: {content_type}",
            f"Content-Length: {len(body)}",
            "Cache-Control: no-store" if "json" in content_type or "html" in content_type else "Cache-Control: public, max-age=30",
            "Connection: close",
        ]
        if extra_headers:
            for k, v in extra_headers.items():
                headers.append(f"{k}: {v}")
        raw = ("\r\n".join(headers) + "\r\n\r\n").encode("latin-1")
        if not head_only:
            raw += body
        try:
            writer.write(raw)
            await writer.drain()
        except Exception as exc:
            if not _is_benign_net_error(exc):
                raise

    async def _serve_file(
        self,
        writer: asyncio.StreamWriter,
        path: Path,
        headers: Dict[str, str],
        head_only: bool = False,
    ) -> None:
        if not path.is_file():
            await self._send_http(writer, "404 Not Found", "text/plain", b"Not Found", head_only=head_only)
            return
        ctype, _ = mimetypes.guess_type(str(path))
        ctype = ctype or "application/octet-stream"
        size = path.stat().st_size

        # Support Range requests so browsers stream/replay MP3 files smoothly!
        range_hdr = headers.get("range")
        if range_hdr and range_hdr.startswith("bytes="):
            try:
                spec = range_hdr.split("=", 1)[1].split(",")[0].strip()
                start_s, end_s = spec.split("-", 1)
                start = int(start_s) if start_s else 0
                end = int(end_s) if end_s else size - 1
                end = min(end, size - 1)
                if start <= end < size:
                    with path.open("rb") as f:
                        f.seek(start)
                        data = f.read(end - start + 1)
                    await self._send_http(
                        writer,
                        "206 Partial Content",
                        ctype,
                        data,
                        {
                            "Accept-Ranges": "bytes",
                            "Content-Range": f"bytes {start}-{end}/{size}",
                        },
                        head_only=head_only,
                    )
                    return
            except Exception:
                pass

        data = b"" if head_only else path.read_bytes()
        extra = {"Accept-Ranges": "bytes"}
        if head_only:
            headers_out = [
                "HTTP/1.1 200 OK",
                f"Content-Type: {ctype}",
                f"Content-Length: {size}",
                "Accept-Ranges: bytes",
                "Cache-Control: public, max-age=30",
                "Connection: close",
            ]
            try:
                writer.write(("\r\n".join(headers_out) + "\r\n\r\n").encode("latin-1"))
                await writer.drain()
            except Exception as exc:
                if not _is_benign_net_error(exc):
                    raise
            return
        await self._send_http(writer, "200 OK", ctype, data, extra)

    def _safe_resolve(self, base: Path, rel: str) -> Optional[Path]:
        base_r = base.resolve()
        try:
            target = (base_r / rel.lstrip("/")).resolve()
            if str(target).startswith(str(base_r) + os.sep) or target == base_r:
                return target
        except Exception:
            return None
        return None

    async def handle_ws(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter, headers: Dict[str, str]) -> None:
        ws_key = headers.get("sec-websocket-key")
        if not ws_key:
            await self._send_http(writer, "400 Bad Request", "text/plain", b"Missing Sec-WebSocket-Key")
            return
        accept = base64.b64encode(hashlib.sha1((ws_key + WS_GUID).encode("latin-1")).digest()).decode("latin-1")
        resp = (
            "HTTP/1.1 101 Switching Protocols\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
        ).encode("latin-1")
        writer.write(resp)
        await writer.drain()

        sock = writer.get_extra_info("socket")
        peer = writer.get_extra_info("peername")
        peer_ip = peer[0] if peer else "unknown"
        if sock is not None:
            try:
                sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            except Exception:
                pass

        client = WSClient(reader, writer)
        self.clients.add(client)
        print(f"[WS] Connected: {peer_ip}", flush=True)

        try:
            # Send initial lobby snapshot
            await client.send_json({"t": "lobby", **self.engine.lobby_snapshot()})
            while not client.closed:
                raw = await client.read_message()
                if raw is None:
                    break
                try:
                    msg = json.loads(raw)
                except Exception:
                    continue
                mtype = msg.get("t")

                if mtype == "join":
                    if client.player_id is None:
                        self.get_characters(rescan=True)
                        pid = self.engine.join_lobby(msg.get("name", ""), msg.get("charId", ""))
                        client.player_id = pid
                        print(f"[WS] Joined: {msg.get('name', '?')} ({msg.get('charId', '?')}) from {peer_ip}", flush=True)
                        await client.send_json({
                            "t": "joined",
                            "playerId": pid,
                            "lobby": self.engine.lobby_snapshot(),
                        })
                        await self.broadcast({"t": "lobby", **self.engine.lobby_snapshot()})
                    else:
                        self.engine.update_lobby_player(
                            client.player_id,
                            name=msg.get("name"),
                            char_id=msg.get("charId"),
                        )
                        await self.broadcast({"t": "lobby", **self.engine.lobby_snapshot()})

                elif mtype == "profile" and client.player_id:
                    self.engine.update_lobby_player(
                        client.player_id,
                        name=msg.get("name"),
                        char_id=msg.get("charId"),
                        ready=msg.get("ready"),
                    )
                    await self.broadcast({"t": "lobby", **self.engine.lobby_snapshot()})

                elif mtype == "settings" and client.player_id:
                    self.engine.update_lobby_settings(
                        client.player_id,
                        target_players=msg.get("targetPlayers"),
                        fill_bots=msg.get("fillBots"),
                    )
                    await self.broadcast({"t": "lobby", **self.engine.lobby_snapshot()})

                elif mtype == "start" and client.player_id:
                    # Rescan characters so newly dropped MP3s/PNGs are immediately active!
                    self.get_characters(rescan=True)
                    if client.player_id == self.engine.host_id or len(self.engine.lobby_players) == 1:
                        if self.engine.start_match(client.player_id):
                            await self.broadcast({"t": "started", "characters": self.get_characters()})

                elif mtype == "to_lobby" and client.player_id:
                    self.engine.return_to_lobby()
                    await self.broadcast({"t": "lobby", **self.engine.lobby_snapshot()})

                elif mtype == "input" and client.player_id:
                    self.engine.set_input(client.player_id, msg)

                elif mtype == "action" and client.player_id:
                    self.engine.handle_action(client.player_id, str(msg.get("a", "")), msg)

                elif mtype == "ping":
                    await client.send_json({"t": "pong", "ts": msg.get("ts", 0)})

        finally:
            self.clients.discard(client)
            if client.player_id:
                self.engine.leave_lobby(client.player_id)
                await self.broadcast({"t": "lobby", **self.engine.lobby_snapshot()})
            print(f"[WS] Disconnected: {peer_ip}", flush=True)
            await client.close()

    async def handle_client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        peer = writer.get_extra_info("peername")
        peer_ip = peer[0] if peer else "unknown"
        try:
            header_bytes = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=10.0)
        except Exception:
            try:
                writer.close()
            except Exception:
                pass
            return

        # Ignore raw TLS ClientHello packets (e.g., mobile browser trying HTTPS on HTTP port!)
        if header_bytes.startswith(b"\x16\x03"):
            try:
                writer.close()
            except Exception:
                pass
            return

        lines = header_bytes.decode("latin-1", errors="replace").split("\r\n")
        if not lines or not lines[0]:
            writer.close()
            return
        parts = lines[0].split(" ")
        if len(parts) < 2:
            writer.close()
            return
        method, raw_path = parts[0].upper(), parts[1]
        head_only = method == "HEAD"
        headers: Dict[str, str] = {}
        for line in lines[1:]:
            if ":" in line:
                k, v = line.split(":", 1)
                headers[k.strip().lower()] = v.strip()

        url_path = unquote(urlsplit(raw_path).path)

        if headers.get("upgrade", "").lower() == "websocket" or url_path == "/ws":
            try:
                await self.handle_ws(reader, writer, headers)
            except Exception as exc:
                if not _is_benign_net_error(exc):
                    print(f"[WS error] {peer_ip}: {exc}", file=sys.stderr, flush=True)
            return

        try:
            if url_path == "/favicon.ico":
                await self._send_http(writer, "204 No Content", "image/x-icon", b"", head_only=True)
                return

            if url_path == "/api/characters":
                chars = self.get_characters(rescan=True)
                body = json.dumps({"characters": chars}).encode("utf-8")
                await self._send_http(writer, "200 OK", "application/json; charset=utf-8", body, head_only=head_only)
                return

            if url_path == "/api/config":
                body = json.dumps({
                    "weapons": WEAPONS,
                    "melee": MELEE_STATS,
                    "heals": HEAL_ITEMS,
                    "maxHp": MAX_HP,
                    "maxArmor": MAX_ARMOR,
                    "map": self.map_data,
                    "characters": self.get_characters(rescan=True),
                }).encode("utf-8")
                await self._send_http(writer, "200 OK", "application/json; charset=utf-8", body, head_only=head_only)
                return

            if url_path.startswith("/characters/"):
                rel = url_path[len("/characters/"):]
                fpath = self._safe_resolve(CHARS_DIR, rel)
                if fpath is None:
                    await self._send_http(writer, "403 Forbidden", "text/plain", b"Forbidden", head_only=head_only)
                else:
                    await self._serve_file(writer, fpath, headers, head_only=head_only)
                return

            if url_path == "/" or url_path == "":
                url_path = "/index.html"
                print(f"[HTTP] Page loaded by {peer_ip}", flush=True)
            fpath = self._safe_resolve(PUBLIC_DIR, url_path)
            if fpath is None:
                await self._send_http(writer, "403 Forbidden", "text/plain", b"Forbidden", head_only=head_only)
            else:
                await self._serve_file(writer, fpath, headers, head_only=head_only)
        except Exception as exc:
            if not _is_benign_net_error(exc):
                print(f"[HTTP error] {peer_ip} {method} {url_path}: {exc}", file=sys.stderr, flush=True)
        finally:
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:
                pass

    async def start(self) -> None:
        loop = asyncio.get_running_loop()

        def _quiet_exc_handler(lp, context):
            exc = context.get("exception")
            if _is_benign_net_error(exc):
                return
            lp.default_exception_handler(context)

        loop.set_exception_handler(_quiet_exc_handler)

        server = await asyncio.start_server(self.handle_client, self.host, self.port, reuse_address=True)
        ips = get_lan_ips()
        print("=" * 56)
        print("  MALLU BATTLEGROUNDS (MBG) MULTIPLAYER SERVER")
        print("=" * 56)
        print(f"  Local URL : http://127.0.0.1:{self.port}")
        for idx, ip in enumerate(ips):
            label = "LAN URL   " if idx == 0 else "Alt URL   "
            print(f"  {label}: http://{ip}:{self.port}  (share with friends!)")
        print(f"  Characters: {len(self.get_characters(True))} loaded from {CHARS_DIR}")
        print("=" * 56, flush=True)
        asyncio.create_task(self.game_loop())
        async with server:
            await server.serve_forever()


def main() -> None:
    if sys.platform == "win32" and hasattr(asyncio, "WindowsSelectorEventLoopPolicy"):
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    port = int(os.environ.get("PORT", "8080"))
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass
    srv = MBGServer(port=port)
    try:
        asyncio.run(srv.start())
    except OSError as exc:
        print(f"\nCould not start server on port {port}: {exc}")
        print("Close any other running server window or try: python server.py 8081")
    except KeyboardInterrupt:
        print("\nServer stopped.")


if __name__ == "__main__":
    main()
