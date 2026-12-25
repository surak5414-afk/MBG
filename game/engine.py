"""Authoritative 30Hz multiplayer game engine for Mallu Battlegrounds."""

from __future__ import annotations

import math
import random
import time
import uuid
from typing import Any, Callable, Dict, List, Optional, Tuple

from .characters import pick_quote
from .map_data import (
    BARREL_SPAWNS,
    MAP_H,
    MAP_W,
    PLAYER_SPAWNS,
    get_map_trees,
    get_map_walls,
    get_surface_at,
)
from .weapons import (
    ARMOR_PICKUP_AMOUNT,
    GRENADE_STATS,
    HEAL_ITEMS,
    LOOT_GUN_WEIGHTS,
    MAX_ARMOR,
    MAX_HP,
    MELEE_STATS,
    MOLOTOV_STATS,
    WEAPONS,
)

TICK_RATE = 30.0
DT = 1.0 / TICK_RATE
BASE_SPEED = 248.0
PLAYER_RADIUS = 20.0
CROUCH_RADIUS = 16.5

BOT_NAMES = [
    "Kuttappan", "Shaji_Pappan", "Parotta_Boy", "Chaya_Master", "Mundu_Ninja",
    "KSRTC_Pilot", "Aashan", "Appooppan", "Kalyani_Fan", "Omanakuttan",
    "Velichappadu", "Saghavu_OP", "Chettan_Pro", "Puttu_Kutti", "Unni_Bhai",
    "Thala_Machan", "Nadan_Sniper", "Gundaa_Rajan", "Pachakari_Don", "Kattan_Kappi",
]

ZONE_PHASES = [
    # (wait_sec, shrink_sec, target_radius, dps)
    (12, 22, 1180, 3),
    (10, 20, 740, 6),
    (9, 18, 400, 10),
    (8, 15, 160, 16),
    (6, 12, 0, 24),
]


def _clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else (hi if v > hi else v)


def _dist(ax: float, ay: float, bx: float, by: float) -> float:
    return math.hypot(bx - ax, by - ay)


def _angle_diff(a: float, b: float) -> float:
    d = (b - a + math.pi) % (2 * math.pi) - math.pi
    return d


def _circle_rect_resolve(cx: float, cy: float, r: float, rx: float, ry: float, rw: float, rh: float) -> Tuple[float, float, bool]:
    nx = _clamp(cx, rx, rx + rw)
    ny = _clamp(cy, ry, ry + rh)
    dx = cx - nx
    dy = cy - ny
    dist_sq = dx * dx + dy * dy
    if dist_sq >= r * r:
        return cx, cy, False
    if dist_sq > 1e-6:
        d = math.sqrt(dist_sq)
        push = r - d
        return cx + (dx / d) * push, cy + (dy / d) * push, True
    # Center inside rect: push out along shallowest axis
    left = cx - rx
    right = rx + rw - cx
    top = cy - ry
    bottom = ry + rh - cy
    m = min(left, right, top, bottom)
    if m == left:
        return rx - r, cy, True
    if m == right:
        return rx + rw + r, cy, True
    if m == top:
        return cx, ry - r, True
    return cx, ry + rh + r, True


def _point_in_rect(px: float, py: float, rx: float, ry: float, rw: float, rh: float) -> bool:
    return rx <= px <= rx + rw and ry <= py <= ry + rh


def _weighted_gun() -> str:
    total = sum(w for _, w in LOOT_GUN_WEIGHTS)
    r = random.uniform(0, total)
    acc = 0.0
    for gid, w in LOOT_GUN_WEIGHTS:
        acc += w
        if r <= acc:
            return gid
    return "ak47"


class GameEngine:
    def __init__(self, get_characters: Callable[[], List[Dict]], map_id: str = "village"):
        self.get_characters = get_characters
        self.map_id = map_id if map_id in ("village", "winter") else "village"
        self.phase = "lobby"  # "lobby" | "playing" | "ended"
        self.target_players = 16
        self.fill_bots = True
        self.host_id: Optional[str] = None
        self.lobby_players: Dict[str, Dict] = {}  # human connected players

        # Active match state
        self.players: Dict[str, Dict] = {}
        self.bullets: List[Dict] = []
        self.projectiles: List[Dict] = []  # grenades, molotovs
        self.fires: List[Dict] = []
        self.loot: List[Dict] = []
        self.props: List[Dict] = []  # destructible crates & barrels
        self.events: List[Dict] = []  # transient SFX/FX/voice events sent per snapshot
        self.kill_feed: List[Dict] = []
        self.results: List[Dict] = []
        self.winner_id: Optional[str] = None
        self.match_time = 0.0
        self.ended_timer = 0.0
        self.tick_num = 0
        self.next_ent_id = 1
        self._last_loot_map: Dict[int, Dict] = {}
        self._last_props_map: Dict[int, Dict] = {}
        self._last_kf_sig = ()

        # Zone state
        self.zone_cx = MAP_W / 2
        self.zone_cy = MAP_H / 2
        self.zone_r = 1900.0
        self.zone_target_cx = MAP_W / 2
        self.zone_target_cy = MAP_H / 2
        self.zone_target_r = 1180.0
        self.zone_phase_idx = 0
        self.zone_state = "waiting"  # waiting | shrinking
        self.zone_timer = 12.0
        self.zone_start_r = 1900.0
        self.zone_start_cx = MAP_W / 2
        self.zone_start_cy = MAP_H / 2
        self.zone_dps = 3.0

    # ---------- Helpers ----------
    def _eid(self) -> int:
        val = self.next_ent_id
        self.next_ent_id += 1
        return val

    def _char_map(self) -> Dict[str, Dict]:
        chars = self.get_characters()
        return {c["id"]: c for c in chars}

    def _get_char(self, char_id: str) -> Dict:
        chars = self.get_characters()
        if not chars:
            return {"id": "default", "name": "Hero", "quotes": {}}
        for c in chars:
            if c["id"] == char_id:
                return c
        return chars[0]

    def _emit(self, ev_type: str, **data: Any) -> None:
        ev = {"type": ev_type}
        ev.update(data)
        self.events.append(ev)

    def _trigger_expr(self, p: Dict, expr: str, duration: float = 1.2) -> None:
        if not p["alive"] and expr != "dead":
            return
        p["expr"] = expr
        p["exprTimer"] = max(p["exprTimer"], duration) if expr in ("kill", "hit", "dead", "win") else duration

    def _say(self, p: Dict, event: str, force: bool = False, custom_text: Optional[str] = None) -> None:
        now = self.match_time
        if not force and now - p.get("lastQuoteTime", -10.0) < 2.2:
            return
        char = self._get_char(p["charId"])
        text = custom_text if custom_text is not None else pick_quote(char, event)
        if text:
            p["bubble"] = text
            p["bubbleTimer"] = 2.8 if event in ("kill", "win", "dead", "taunt") else 2.1
            p["lastQuoteTime"] = now
        # Voice hook for characters/X/X_<Event>.mp3
        if event in ("dead", "kill", "hit", "lowhp", "heal", "win", "spawn", "taunt", "shoot"):
            if event == "hit" and now - p.get("lastHitVoice", -10.0) < 2.5:
                return
            if event == "hit":
                p["lastHitVoice"] = now
            self._emit(
                "voice",
                playerId=p["id"],
                charId=p["charId"],
                event=event,
                x=round(p["x"]),
                y=round(p["y"]),
            )

    # ---------- Lobby Management ----------
    def join_lobby(self, name: str, char_id: str) -> str:
        pid = uuid.uuid4().hex[:10]
        clean_name = (name or "").strip()[:18] or f"Player_{pid[:4]}"
        chars = self.get_characters()
        valid_ids = {c["id"] for c in chars}
        if char_id not in valid_ids and chars:
            char_id = chars[0]["id"]

        self.lobby_players[pid] = {
            "id": pid,
            "name": clean_name,
            "charId": char_id,
            "ready": False,
        }
        if self.host_id is None or self.host_id not in self.lobby_players:
            self.host_id = pid
        return pid

    def update_lobby_player(self, pid: str, name: Optional[str] = None, char_id: Optional[str] = None, ready: Optional[bool] = None) -> None:
        lp = self.lobby_players.get(pid)
        if not lp:
            return
        if name is not None:
            cleaned = str(name).strip()[:18]
            if cleaned:
                lp["name"] = cleaned
        if char_id is not None:
            chars = self.get_characters()
            if any(c["id"] == char_id for c in chars):
                lp["charId"] = char_id
        if ready is not None:
            lp["ready"] = bool(ready)

    def update_lobby_settings(
        self,
        pid: str,
        target_players: Optional[int] = None,
        fill_bots: Optional[bool] = None,
        map_id: Optional[str] = None,
    ) -> None:
        if pid != self.host_id:
            return
        if target_players is not None:
            self.target_players = int(_clamp(int(target_players), 2, 20))
        if fill_bots is not None:
            self.fill_bots = bool(fill_bots)
        if map_id in ("village", "winter"):
            self.map_id = map_id

    def leave_lobby(self, pid: str) -> None:
        self.lobby_players.pop(pid, None)
        if self.host_id == pid:
            self.host_id = next(iter(self.lobby_players.keys()), None)
        # If player leaves during a match, eliminate them cleanly
        if self.phase == "playing" and pid in self.players and self.players[pid]["alive"]:
            self.players[pid]["alive"] = False
            self.players[pid]["hp"] = 0
            self.players[pid]["expr"] = "dead"
            self.players[pid]["isBot"] = False
        if not self.lobby_players and self.phase != "lobby":
            self.return_to_lobby()

    def return_to_lobby(self) -> None:
        self.phase = "lobby"
        self.players.clear()
        self.bullets.clear()
        self.projectiles.clear()
        self.fires.clear()
        self.loot.clear()
        self.props.clear()
        self.events.clear()
        self.kill_feed.clear()
        self.results.clear()
        self.winner_id = None
        for lp in self.lobby_players.values():
            lp["ready"] = False

    def lobby_snapshot(self) -> Dict:
        players_list = []
        for pid, lp in self.lobby_players.items():
            players_list.append({
                "id": pid,
                "name": lp["name"],
                "charId": lp["charId"],
                "ready": lp["ready"],
                "isHost": pid == self.host_id,
            })
        return {
            "phase": self.phase,
            "mapId": self.map_id,
            "hostId": self.host_id,
            "targetPlayers": self.target_players,
            "fillBots": self.fill_bots,
            "players": players_list,
            "humanCount": len(players_list),
            "botCount": max(0, self.target_players - len(players_list)) if self.fill_bots else 0,
        }

    # ---------- Match Creation ----------
    def start_match(self, requester_id: Optional[str] = None) -> bool:
        if self.phase == "playing":
            return False
        if not self.lobby_players:
            return False

        self.phase = "playing"
        self.players.clear()
        self.bullets.clear()
        self.projectiles.clear()
        self.fires.clear()
        self.loot.clear()
        self.props.clear()
        self.events.clear()
        self.kill_feed.clear()
        self.results.clear()
        self.winner_id = None
        self.match_time = 0.0
        self.ended_timer = 0.0
        self.tick_num = 0

        # Reset zone
        self.zone_cx = MAP_W / 2
        self.zone_cy = MAP_H / 2
        self.zone_r = 1860.0
        self.zone_phase_idx = 0
        self.zone_state = "waiting"
        wait_s, _, target_r, dps = ZONE_PHASES[0]
        self.zone_timer = wait_s
        self.zone_target_r = target_r
        self.zone_dps = dps
        self.zone_target_cx = random.uniform(760, MAP_W - 760)
        self.zone_target_cy = random.uniform(760, MAP_H - 760)
        self.zone_start_r = self.zone_r
        self.zone_start_cx = self.zone_cx
        self.zone_start_cy = self.zone_cy

        # Build destructible barrels & crates
        self._spawn_props()
        self._spawn_initial_loot()

        # Shuffle spawn positions
        spawns = list(PLAYER_SPAWNS)
        random.shuffle(spawns)
        chars = self.get_characters()
        char_ids = [c["id"] for c in chars] or ["default"]

        idx = 0
        for pid, lp in self.lobby_players.items():
            sx, sy = spawns[idx % len(spawns)]
            idx += 1
            self.players[pid] = self._make_player(
                pid, lp["name"], lp["charId"], sx, sy, is_bot=False
            )

        if self.fill_bots:
            needed = max(0, self.target_players - len(self.players))
            names = list(BOT_NAMES)
            random.shuffle(names)
            for b in range(needed):
                bid = f"bot_{b}_{uuid.uuid4().hex[:4]}"
                sx, sy = spawns[idx % len(spawns)]
                # Slight jitter if wrapping
                if idx >= len(spawns):
                    sx += random.uniform(-60, 60)
                    sy += random.uniform(-60, 60)
                idx += 1
                bname = names[b % len(names)]
                bchar = char_ids[(b + random.randint(0, len(char_ids) - 1)) % len(char_ids)]
                self.players[bid] = self._make_player(bid, bname, bchar, sx, sy, is_bot=True)

        # Spawn quotes for humans & a few bots
        for p in self.players.values():
            if not p["isBot"] or random.random() < 0.35:
                self._say(p, "spawn", force=True)

        self._emit("match_start", totalPlayers=len(self.players))
        return True

    def _make_player(self, pid: str, name: str, char_id: str, x: float, y: float, is_bot: bool) -> Dict:
        return {
            "id": pid,
            "name": name,
            "charId": char_id,
            "isBot": is_bot,
            "x": x,
            "y": y,
            "vx": 0.0,
            "vy": 0.0,
            "kvx": 0.0,  # knockback vel
            "kvy": 0.0,
            "angle": random.uniform(-math.pi, math.pi),
            "hp": MAX_HP,
            "armor": 25.0,
            "alive": True,
            "crouch": False,
            "kills": 0,
            "damageDealt": 0,
            "placement": 0,
            "deathTime": 0.0,
            # Weapon slots: [primary1, primary2, secondary]
            "slots": [None, None, "pistol"],
            "activeSlot": 2,
            "ammo": {"pistol": WEAPONS["pistol"]["magSize"]},
            "reserve": {"pistol": 999},
            "fireCooldown": 0.0,
            "reloadTimer": 0.0,
            "reloadTotal": 0.0,
            "meleeCooldown": 0.0,
            "meleeAnim": 0.0,
            # Throwables & heals
            "grenades": 1,
            "molotovs": 1,
            "chaya": 2,
            "medkit": 0,
            "healTimer": 0.0,
            "healTotal": 0.0,
            "healKind": None,
            # Meme expression & bubble
            "expr": "idle",
            "exprTimer": 0.0,
            "bubble": "",
            "bubbleTimer": 0.0,
            "lastQuoteTime": -10.0,
            "lastHitVoice": -10.0,
            "lowHpWarned": False,
            "hitFlash": 0.0,
            "stepTimer": 0.0,
            "lastShotTime": -10.0,
            "lastDamageTime": -10.0,
            "fireDotTimer": 0.0,
            "frozenTimer": 0.0,
            # Input state
            "input": {
                "up": False, "down": False, "left": False, "right": False,
                "crouch": False, "shoot": False, "angle": 0.0,
            },
            # Bot AI state
            "bot": {
                "strafeDir": random.choice([-1, 1]),
                "strafeTimer": random.uniform(0.8, 2.2),
                "roamX": random.uniform(400, MAP_W - 400),
                "roamY": random.uniform(400, MAP_H - 400),
                "roamTimer": random.uniform(1.0, 4.0),
                "shootPause": 0.0,
                "targetId": None,
                "thinkTimer": random.uniform(0.0, 0.2),
            },
        }

    def _spawn_props(self) -> None:
        # Explosive red fuel barrels
        for bx, by in BARREL_SPAWNS:
            self.props.append({
                "id": self._eid(),
                "kind": "barrel",
                "x": bx,
                "y": by,
                "r": 18,
                "hp": 45,
                "maxHp": 45,
            })
        # Wooden loot crates scattered around
        crate_spots = [
            (540, 500), (620, 500), (1950, 450), (2050, 450),
            (460, 1980), (740, 1980), (1950, 2060), (2010, 2060),
            (1160, 1300), (1440, 1300), (1300, 1140), (1300, 1460),
            (920, 880), (1680, 880), (920, 1700), (1680, 1700),
            (580, 1280), (2020, 1280), (1300, 580), (1300, 2010),
            (400, 800), (2200, 800), (400, 1740), (2200, 1740),
        ]
        for cx, cy in crate_spots:
            self.props.append({
                "id": self._eid(),
                "kind": "crate",
                "x": cx,
                "y": cy,
                "r": 21,
                "hp": 55,
                "maxHp": 55,
            })

    def _free_spot(self, x: float, y: float, r: float = 16.0) -> Tuple[float, float]:
        walls = get_map_walls(self.map_id)
        for _ in range(12):
            nx = _clamp(x + random.uniform(-45, 45), 90, MAP_W - 90)
            ny = _clamp(y + random.uniform(-45, 45), 90, MAP_H - 90)
            blocked = False
            for w in walls:
                if _point_in_rect(nx, ny, w["x"] - r, w["y"] - r, w["w"] + 2 * r, w["h"] + 2 * r):
                    blocked = True
                    break
            if not blocked:
                return nx, ny
        return _clamp(x, 120, MAP_W - 120), _clamp(y, 120, MAP_H - 120)

    def _spawn_loot_item(self, kind: str, item_id: str, x: float, y: float, amount: int = 1) -> None:
        self.loot.append({
            "id": self._eid(),
            "kind": kind,      # "weapon" | "chaya" | "medkit" | "armor" | "grenade" | "molotov" | "ammo"
            "itemId": item_id,
            "x": x,
            "y": y,
            "amount": amount,
        })

    def _spawn_initial_loot(self) -> None:
        # Place guaranteed high-value gear at landmarks
        landmark_weapons = [
            (1300, 1080, "ak47"), (1300, 1520, "m4"), (1090, 1300, "shotgun"), (1510, 1300, "awp"),
            (580, 540, "bazooka"), (1990, 620, "ak47"), (610, 2070, "mp5"), (1960, 1990, "m4"),
        ]
        for lx, ly, wid in landmark_weapons:
            self._spawn_loot_item("weapon", wid, lx, ly)

        # Scatter weapons across the map
        for _ in range(44):
            rx = random.uniform(130, MAP_W - 130)
            ry = random.uniform(130, MAP_H - 130)
            rx, ry = self._free_spot(rx, ry, 18)
            self._spawn_loot_item("weapon", _weighted_gun(), rx, ry)

        # Armor vests
        for _ in range(24):
            rx, ry = self._free_spot(random.uniform(140, MAP_W - 140), random.uniform(140, MAP_H - 140))
            self._spawn_loot_item("armor", "armor", rx, ry, ARMOR_PICKUP_AMOUNT)

        # Chaya & Medkits
        for _ in range(28):
            rx, ry = self._free_spot(random.uniform(140, MAP_W - 140), random.uniform(140, MAP_H - 140))
            self._spawn_loot_item("chaya", "chaya", rx, ry, 1)
        for _ in range(16):
            rx, ry = self._free_spot(random.uniform(140, MAP_W - 140), random.uniform(140, MAP_H - 140))
            self._spawn_loot_item("medkit", "medkit", rx, ry, 1)

        # Grenades & Molotovs (or Liquid Nitrogen on Winter map!)
        for _ in range(22):
            rx, ry = self._free_spot(random.uniform(140, MAP_W - 140), random.uniform(140, MAP_H - 140))
            self._spawn_loot_item("grenade", "grenade", rx, ry, 1)
        throw_id = "nitrogen" if self.map_id == "winter" else "molotov"
        for _ in range(20):
            rx, ry = self._free_spot(random.uniform(140, MAP_W - 140), random.uniform(140, MAP_H - 140))
            self._spawn_loot_item("molotov", throw_id, rx, ry, 1)

    # ---------- Player Actions ----------
    def set_input(self, pid: str, data: Dict) -> None:
        p = self.players.get(pid)
        if not p or p["isBot"] or not p["alive"]:
            return
        inp = p["input"]
        for key in ("up", "down", "left", "right", "crouch", "shoot"):
            if key in data:
                inp[key] = bool(data[key])
        if "angle" in data:
            try:
                inp["angle"] = float(data["angle"])
            except (TypeError, ValueError):
                pass
        if "mx" in data and "my" in data:
            try:
                inp["mx"] = _clamp(float(data["mx"]), -1.0, 1.0)
                inp["my"] = _clamp(float(data["my"]), -1.0, 1.0)
                inp["analog"] = True
            except (TypeError, ValueError):
                inp["analog"] = False
        elif any(k in data for k in ("up", "down", "left", "right")):
            inp["analog"] = False

    def handle_action(self, pid: str, action: str, data: Dict) -> None:
        p = self.players.get(pid)
        if not p or not p["alive"] or self.phase != "playing":
            return
        if action == "reload":
            self._start_reload(p)
        elif action == "switch_slot":
            slot = int(data.get("slot", 0))
            if 0 <= slot <= 2 and p["slots"][slot]:
                p["activeSlot"] = slot
                p["reloadTimer"] = 0.0
                p["healTimer"] = 0.0
        elif action == "melee":
            self._do_melee(p)
        elif action == "grenade":
            self._throw_item(p, "grenade")
        elif action == "molotov":
            self._throw_item(p, "molotov")
        elif action == "heal":
            self._start_heal(p, data.get("kind"))
        elif action == "taunt":
            self._trigger_expr(p, "taunt", 2.0)
            self._say(p, "taunt", force=True)
        elif action == "pickup":
            self._pickup_nearest_weapon(p)

    def _active_weapon_id(self, p: Dict) -> str:
        wid = p["slots"][p["activeSlot"]]
        return wid if wid in WEAPONS else "pistol"

    def _start_reload(self, p: Dict) -> None:
        wid = self._active_weapon_id(p)
        w = WEAPONS[wid]
        cur = p["ammo"].get(wid, 0)
        res = p["reserve"].get(wid, 0)
        if p["reloadTimer"] > 0 or cur >= w["magSize"] or res <= 0:
            return
        p["reloadTimer"] = w["reloadTime"]
        p["reloadTotal"] = w["reloadTime"]
        p["healTimer"] = 0.0
        self._emit("reload", playerId=p["id"], weapon=wid, x=round(p["x"]), y=round(p["y"]))

    def _start_heal(self, p: Dict, preferred: Optional[str] = None) -> None:
        if p["healTimer"] > 0 or p["hp"] >= MAX_HP:
            return
        kind = None
        if preferred in ("chaya", "medkit") and p[preferred] > 0:
            kind = preferred
        elif p["medkit"] > 0 and p["hp"] <= 60:
            kind = "medkit"
        elif p["chaya"] > 0:
            kind = "chaya"
        elif p["medkit"] > 0:
            kind = "medkit"
        if not kind:
            return
        info = HEAL_ITEMS[kind]
        p["healKind"] = kind
        p["healTotal"] = info["useTime"]
        p["healTimer"] = info["useTime"]
        p["reloadTimer"] = 0.0
        self._trigger_expr(p, "heal", info["useTime"] + 0.5)
        self._say(p, "heal")

    def _do_melee(self, p: Dict) -> None:
        if p["meleeCooldown"] > 0:
            return
        p["meleeCooldown"] = MELEE_STATS["cooldown"]
        p["meleeAnim"] = 0.24
        p["healTimer"] = 0.0
        self._trigger_expr(p, "shoot", 0.35)
        self._emit("melee", playerId=p["id"], x=round(p["x"]), y=round(p["y"]), angle=round(p["angle"], 2))

        rng = MELEE_STATS["range"]
        half_arc = MELEE_STATS["arc"] / 2.0

        # Hit enemy players
        for other in list(self.players.values()):
            if other["id"] == p["id"] or not other["alive"]:
                continue
            d = _dist(p["x"], p["y"], other["x"], other["y"])
            if d <= rng + PLAYER_RADIUS:
                ang = math.atan2(other["y"] - p["y"], other["x"] - p["x"])
                if abs(_angle_diff(p["angle"], ang)) <= half_arc:
                    kb = MELEE_STATS["knockback"]
                    other["kvx"] += math.cos(ang) * kb
                    other["kvy"] += math.sin(ang) * kb
                    self._apply_damage(other, MELEE_STATS["damage"], p["id"], "melee")

        # Hit destructible props
        for prop in list(self.props):
            d = _dist(p["x"], p["y"], prop["x"], prop["y"])
            if d <= rng + prop["r"]:
                ang = math.atan2(prop["y"] - p["y"], prop["x"] - p["x"])
                if abs(_angle_diff(p["angle"], ang)) <= half_arc:
                    self._damage_prop(prop, MELEE_STATS["damage"], p["id"])

    def _throw_item(self, p: Dict, kind: str) -> None:
        if kind == "grenade":
            if p["grenades"] <= 0:
                return
            p["grenades"] -= 1
            stats = GRENADE_STATS
            proj_kind = "grenade"
            self._say(p, "taunt", custom_text="Grenade pidikko! 💣")
        else:
            if p["molotovs"] <= 0:
                return
            p["molotovs"] -= 1
            stats = MOLOTOV_STATS
            if self.map_id == "winter":
                proj_kind = "nitrogen"
                self._say(p, "taunt", custom_text="Freeze da! 🥶❄️")
            else:
                proj_kind = "molotov"
                self._say(p, "taunt", custom_text="Thee kathi! 🔥")

        spd = stats["throwSpeed"]
        p["healTimer"] = 0.0
        ox = p["x"] + math.cos(p["angle"]) * 24
        oy = p["y"] + math.sin(p["angle"]) * 24
        self.projectiles.append({
            "id": self._eid(),
            "kind": proj_kind,
            "ownerId": p["id"],
            "x": ox,
            "y": oy,
            "vx": math.cos(p["angle"]) * spd,
            "vy": math.sin(p["angle"]) * spd,
            "fuse": stats["fuse"],
            "maxFuse": stats["fuse"],
        })
        self._emit("throw", kind=proj_kind, x=round(p["x"]), y=round(p["y"]))

    def _fire_weapon(self, p: Dict) -> None:
        wid = self._active_weapon_id(p)
        w = WEAPONS[wid]
        if p["fireCooldown"] > 0 or p["reloadTimer"] > 0:
            return
        cur = p["ammo"].get(wid, 0)
        if cur <= 0:
            self._start_reload(p)
            return

        p["ammo"][wid] = cur - 1
        p["fireCooldown"] = w["fireRate"]
        p["healTimer"] = 0.0
        p["lastShotTime"] = self.match_time
        self._trigger_expr(p, "shoot", 0.25)

        # Spread reduced when crouching
        spread = w["spread"] * (w["crouchSpreadMult"] if p["crouch"] else 1.0)
        muzzle_d = 32.0
        mx = p["x"] + math.cos(p["angle"]) * muzzle_d
        my = p["y"] + math.sin(p["angle"]) * muzzle_d

        for _ in range(w["pellets"]):
            ang = p["angle"] + random.uniform(-spread, spread)
            spd = w["bulletSpeed"]
            self.bullets.append({
                "id": self._eid(),
                "ownerId": p["id"],
                "weapon": wid,
                "x": mx,
                "y": my,
                "px": mx,
                "py": my,
                "vx": math.cos(ang) * spd,
                "vy": math.sin(ang) * spd,
                "damage": w["damage"],
                "life": w["range"] / spd,
                "explosive": bool(w.get("explosive")),
                "blastRadius": w.get("blastRadius", 0),
                "color": w["color"],
            })

        # Small recoil kickback
        p["kvx"] -= math.cos(p["angle"]) * w["recoil"] * 12
        p["kvy"] -= math.sin(p["angle"]) * w["recoil"] * 12

        self._emit(
            "shoot",
            playerId=p["id"],
            weapon=wid,
            x=round(mx),
            y=round(my),
            angle=round(p["angle"], 2),
        )

        # Rare voice quip on shooting for players with custom X_Shoot.mp3
        if random.random() < 0.07:
            self._emit("voice", playerId=p["id"], charId=p["charId"], event="shoot", x=round(p["x"]), y=round(p["y"]))

        if p["ammo"][wid] == 0:
            self._start_reload(p)

    def _pickup_nearest_weapon(self, p: Dict) -> None:
        best_i = -1
        best_d = 68.0
        for i, item in enumerate(self.loot):
            if item["kind"] != "weapon":
                continue
            d = _dist(p["x"], p["y"], item["x"], item["y"])
            if d < best_d:
                best_d = d
                best_i = i
        if best_i >= 0:
            item = self.loot.pop(best_i)
            self._equip_weapon(p, item["itemId"], drop_old=True)

    def _equip_weapon(self, p: Dict, wid: str, drop_old: bool = False) -> None:
        w = WEAPONS[wid]
        # If player already owns this weapon, just top up ammo
        if wid in p["slots"]:
            p["reserve"][wid] = p["reserve"].get(wid, 0) + w["magSize"] * 2
            self._emit("pickup", playerId=p["id"], kind="ammo", x=round(p["x"]), y=round(p["y"]))
            return

        # Fill empty primary slot first
        for s in (0, 1):
            if p["slots"][s] is None:
                p["slots"][s] = wid
                p["ammo"][wid] = w["magSize"]
                p["reserve"][wid] = w["magSize"] * 3
                p["activeSlot"] = s
                p["reloadTimer"] = 0.0
                self._emit("pickup", playerId=p["id"], kind="weapon", itemId=wid, x=round(p["x"]), y=round(p["y"]))
                return

        if drop_old:
            slot = p["activeSlot"] if p["activeSlot"] in (0, 1) else 0
            old = p["slots"][slot]
            if old:
                self._spawn_loot_item("weapon", old, p["x"] + random.uniform(-22, 22), p["y"] + random.uniform(-22, 22))
            p["slots"][slot] = wid
            p["ammo"][wid] = w["magSize"]
            p["reserve"][wid] = max(p["reserve"].get(wid, 0), w["magSize"] * 3)
            p["activeSlot"] = slot
            p["reloadTimer"] = 0.0
            self._emit("pickup", playerId=p["id"], kind="weapon", itemId=wid, x=round(p["x"]), y=round(p["y"]))

    # ---------- Damage, Explosions, Kills ----------
    def _apply_damage(self, victim: Dict, amount: float, attacker_id: Optional[str], weapon: str) -> None:
        if not victim["alive"] or amount <= 0:
            return

        dmg = float(amount)
        # Armor absorbs 70% of incoming damage (except storm zone & fire/nitrogen burn half!)
        if weapon not in ("zone", "molotov", "nitrogen") and victim["armor"] > 0:
            absorbed = min(victim["armor"], dmg * 0.68)
            victim["armor"] -= absorbed
            dmg -= absorbed * 0.85  # armor strongly mitigates damage
        elif weapon in ("molotov", "nitrogen") and victim["armor"] > 0:
            absorbed = min(victim["armor"], dmg * 0.25)
            victim["armor"] -= absorbed
            dmg -= absorbed * 0.5

        victim["hp"] -= dmg
        victim["hitFlash"] = 0.22
        if weapon != "zone":
            victim["lastDamageTime"] = self.match_time
        if victim["hp"] > 0:
            self._trigger_expr(victim, "hit", 0.55)
            if weapon not in ("zone", "molotov", "nitrogen"):
                self._emit("hit", playerId=victim["id"], attackerId=attacker_id, x=round(victim["x"]), y=round(victim["y"]), amount=round(dmg))
                self._say(victim, "hit")
            if victim["hp"] <= 32 and not victim["lowHpWarned"]:
                victim["lowHpWarned"] = True
                self._say(victim, "lowhp", force=True)

        attacker = self.players.get(attacker_id) if attacker_id else None
        if attacker and attacker["id"] != victim["id"]:
            attacker["damageDealt"] += round(amount)

        if victim["hp"] <= 0:
            victim["hp"] = 0
            victim["alive"] = False
            victim["deathTime"] = self.match_time
            victim["expr"] = "dead"
            victim["exprTimer"] = 999.0
            victim["healTimer"] = 0.0
            victim["reloadTimer"] = 0.0

            alive_after = sum(1 for pl in self.players.values() if pl["alive"])
            victim["placement"] = alive_after + 1

            # Meme death dialogue & custom X_Dead.mp3 voice!
            self._say(victim, "dead", force=True)

            # Drop loot bag!
            for s in (0, 1):
                wid = victim["slots"][s]
                if wid:
                    lx, ly = self._free_spot(victim["x"], victim["y"])
                    self._spawn_loot_item("weapon", wid, lx, ly)
            if victim["chaya"] > 0 or random.random() < 0.6:
                self._spawn_loot_item("chaya", "chaya", victim["x"] + random.uniform(-24, 24), victim["y"] + random.uniform(-24, 24))
            if random.random() < 0.65:
                self._spawn_loot_item("armor", "armor", victim["x"] + random.uniform(-24, 24), victim["y"] + random.uniform(-24, 24), ARMOR_PICKUP_AMOUNT)
            if victim["grenades"] > 0:
                self._spawn_loot_item("grenade", "grenade", victim["x"] + random.uniform(-24, 24), victim["y"] + random.uniform(-24, 24))

            if attacker and attacker["id"] != victim["id"]:
                attacker["kills"] += 1
                self._trigger_expr(attacker, "kill", 2.4)
                # Trigger killer's custom X_Kill.mp3 voice + meme dialogue!
                self._say(attacker, "kill", force=True)
                self._emit("kill", killerId=attacker["id"], victimId=victim["id"], weapon=weapon)

            entry = {
                "id": self._eid(),
                "killer": attacker["name"] if (attacker and attacker["id"] != victim["id"]) else (
                    "Monsoon Zone" if weapon == "zone" else ("Fire" if weapon == "molotov" else "Self Blast")
                ),
                "killerId": attacker["id"] if attacker else None,
                "victim": victim["name"],
                "victimId": victim["id"],
                "weapon": weapon,
                "time": round(self.match_time, 1),
            }
            self.kill_feed.append(entry)
            if len(self.kill_feed) > 6:
                self.kill_feed.pop(0)

            self._check_match_end()

    def _damage_prop(self, prop: Dict, amount: float, attacker_id: Optional[str]) -> None:
        prop["hp"] -= amount
        if prop["hp"] <= 0 and prop in self.props:
            self.props.remove(prop)
            if prop["kind"] == "barrel":
                self._explode(prop["x"], prop["y"], 155, 118, attacker_id, "barrel")
            else:
                self._emit("crate_break", x=round(prop["x"]), y=round(prop["y"]))
                # Drop generous loot from crate
                roll = random.random()
                if roll < 0.55:
                    self._spawn_loot_item("weapon", _weighted_gun(), prop["x"], prop["y"])
                elif roll < 0.78:
                    self._spawn_loot_item("medkit", "medkit", prop["x"], prop["y"])
                else:
                    self._spawn_loot_item("armor", "armor", prop["x"], prop["y"], ARMOR_PICKUP_AMOUNT)
                if random.random() < 0.55:
                    extra = random.choice(["chaya", "grenade", "molotov"])
                    self._spawn_loot_item(extra, extra, prop["x"] + random.uniform(-22, 22), prop["y"] + random.uniform(-22, 22))

    def _explode(self, x: float, y: float, radius: float, max_dmg: float, owner_id: Optional[str], weapon: str) -> None:
        self._emit("explode", x=round(x), y=round(y), radius=round(radius), weapon=weapon)

        for p in list(self.players.values()):
            if not p["alive"]:
                continue
            d = _dist(x, y, p["x"], p["y"])
            if d < radius:
                falloff = 1.0 - (d / radius) * 0.75
                dmg = max_dmg * falloff
                if p["id"] == owner_id:
                    dmg *= 0.65  # slightly less brutal self-damage
                ang = math.atan2(p["y"] - y, p["x"] - x)
                p["kvx"] += math.cos(ang) * 420 * falloff
                p["kvy"] += math.sin(ang) * 420 * falloff
                self._apply_damage(p, dmg, owner_id, weapon)

        for prop in list(self.props):
            d = _dist(x, y, prop["x"], prop["y"])
            if d < radius:
                self._damage_prop(prop, max_dmg * (1.0 - d / radius * 0.6), owner_id)

    def _check_match_end(self) -> None:
        if self.phase != "playing":
            return
        alive = [p for p in self.players.values() if p["alive"]]
        if len(alive) <= 1:
            self.phase = "ended"
            self.ended_timer = 0.0
            if alive:
                w = alive[0]
                w["placement"] = 1
                self.winner_id = w["id"]
                self._trigger_expr(w, "win", 999.0)
                self._say(w, "win", force=True)
            # Build sorted scoreboard
            ranked = sorted(
                self.players.values(),
                key=lambda p: (p["placement"] if p["placement"] > 0 else 999, -p["kills"], -p["damageDealt"]),
            )
            self.results = [
                {
                    "id": p["id"],
                    "name": p["name"],
                    "charId": p["charId"],
                    "isBot": p["isBot"],
                    "placement": p["placement"] or 1,
                    "kills": p["kills"],
                    "damage": p["damageDealt"],
                }
                for p in ranked
            ]
            self._emit("match_end", winnerId=self.winner_id)

    # ---------- Bot AI ----------
    def _update_bot(self, p: Dict, dt: float) -> None:
        ai = p["bot"]
        ai["thinkTimer"] -= dt
        ai["strafeTimer"] -= dt
        ai["roamTimer"] -= dt
        ai["shootPause"] = max(0.0, ai["shootPause"] - dt)

        if ai["strafeTimer"] <= 0:
            ai["strafeDir"] = random.choice([-1, 1])
            ai["strafeTimer"] = random.uniform(0.6, 1.8)

        inp = p["input"]
        inp["up"] = inp["down"] = inp["left"] = inp["right"] = False
        inp["shoot"] = False
        inp["crouch"] = False

        # Heal if hurt and safe-ish
        if p["hp"] < 55 and (p["medkit"] > 0 or p["chaya"] > 0) and p["healTimer"] <= 0:
            if random.random() < 0.04:
                self._start_heal(p)

        # Pick up nearby gun if we only have pistol
        if p["slots"][0] is None:
            for item in self.loot:
                if item["kind"] == "weapon" and _dist(p["x"], p["y"], item["x"], item["y"]) < 260:
                    ang = math.atan2(item["y"] - p["y"], item["x"] - p["x"])
                    self._steer_dir(inp, ang)
                    inp["angle"] = ang
                    return

        # Find closest visible enemy
        target = None
        best_d = 680.0
        for other in self.players.values():
            if other["id"] == p["id"] or not other["alive"]:
                continue
            d = _dist(p["x"], p["y"], other["x"], other["y"])
            if d < best_d:
                best_d = d
                target = other

        # Respect shrinking storm zone first!
        dz = _dist(p["x"], p["y"], self.zone_cx, self.zone_cy)
        if dz > max(80.0, self.zone_r * 0.86):
            ang = math.atan2(self.zone_cy - p["y"], self.zone_cx - p["x"])
            self._steer_dir(inp, ang)
            if target and best_d < 420:
                inp["angle"] = math.atan2(target["y"] - p["y"], target["x"] - p["x"]) + random.uniform(-0.14, 0.14)
                inp["shoot"] = True
            else:
                inp["angle"] = ang
            return

        if target:
            ang = math.atan2(target["y"] - p["y"], target["x"] - p["x"])
            # Fun, fair bot aim so fights feel exciting rather than instant laser death
            aim_err = 0.14 if best_d < 260 else 0.28
            inp["angle"] = ang + random.uniform(-aim_err, aim_err)

            wid = self._active_weapon_id(p)
            ideal = 190 if wid in ("shotgun", "uzi") else (470 if wid == "awp" else 310)
            if best_d > ideal + 60:
                move_ang = ang + ai["strafeDir"] * 0.35
            elif best_d < ideal - 70:
                move_ang = ang + math.pi + ai["strafeDir"] * 0.45
            else:
                move_ang = ang + ai["strafeDir"] * (math.pi / 2)
            self._steer_dir(inp, move_ang)

            if best_d < 560 and p["healTimer"] <= 0:
                # Realistic burst firing so bots don't insta-wipe the lobby in 10 seconds
                if ai["shootPause"] <= 0:
                    inp["shoot"] = True
                    if random.random() < 0.08:
                        ai["shootPause"] = random.uniform(0.35, 0.95)
                if best_d < 120 and random.random() < 0.015:
                    self._do_melee(p)
                if 200 < best_d < 440 and p["grenades"] > 0 and random.random() < 0.0012:
                    self._throw_item(p, "grenade")
                if 180 < best_d < 370 and p["molotovs"] > 0 and random.random() < 0.001:
                    self._throw_item(p, "molotov")
                if best_d < 380 and random.random() < 0.0025:
                    inp["crouch"] = True
        else:
            if ai["roamTimer"] <= 0 or _dist(p["x"], p["y"], ai["roamX"], ai["roamY"]) < 60:
                max_r = max(120.0, self.zone_r * 0.78)
                a = random.uniform(0, 2 * math.pi)
                rr = random.uniform(0, max_r)
                ai["roamX"] = _clamp(self.zone_target_cx + math.cos(a) * rr, 140, MAP_W - 140)
                ai["roamY"] = _clamp(self.zone_target_cy + math.sin(a) * rr, 140, MAP_H - 140)
                ai["roamTimer"] = random.uniform(2.5, 5.5)
            ang = math.atan2(ai["roamY"] - p["y"], ai["roamX"] - p["x"])
            self._steer_dir(inp, ang)
            inp["angle"] = ang

    def _steer_dir(self, inp: Dict, ang: float) -> None:
        dx = math.cos(ang)
        dy = math.sin(ang)
        if dx > 0.25:
            inp["right"] = True
        elif dx < -0.25:
            inp["left"] = True
        if dy > 0.25:
            inp["down"] = True
        elif dy < -0.25:
            inp["up"] = True

    # ---------- Main Tick ----------
    def step(self) -> None:
        if self.phase == "ended":
            self.ended_timer += DT
            return
        if self.phase != "playing":
            return

        self.match_time += DT
        self.tick_num += 1

        self._update_zone()
        self._update_players()
        self._update_bullets()
        self._update_projectiles()
        self._update_fires()

    def _update_zone(self) -> None:
        if self.zone_phase_idx >= len(ZONE_PHASES):
            return
        self.zone_timer -= DT
        if self.zone_state == "waiting":
            if self.zone_timer <= 0:
                _, shrink_s, target_r, dps = ZONE_PHASES[self.zone_phase_idx]
                self.zone_state = "shrinking"
                self.zone_timer = shrink_s
                self.zone_start_r = self.zone_r
                self.zone_start_cx = self.zone_cx
                self.zone_start_cy = self.zone_cy
                self.zone_target_r = target_r
                self.zone_dps = dps
        else:
            _, shrink_s, target_r, dps = ZONE_PHASES[self.zone_phase_idx]
            t = 1.0 - max(0.0, self.zone_timer) / max(0.01, shrink_s)
            self.zone_r = self.zone_start_r + (self.zone_target_r - self.zone_start_r) * t
            self.zone_cx = self.zone_start_cx + (self.zone_target_cx - self.zone_start_cx) * t
            self.zone_cy = self.zone_start_cy + (self.zone_target_cy - self.zone_start_cy) * t
            if self.zone_timer <= 0:
                self.zone_phase_idx += 1
                if self.zone_phase_idx < len(ZONE_PHASES):
                    wait_s, _, next_r, next_dps = ZONE_PHASES[self.zone_phase_idx]
                    self.zone_state = "waiting"
                    self.zone_timer = wait_s
                    # Shift target circle slightly inside current
                    drift = max(0.0, (self.zone_r - next_r) * 0.45)
                    ang = random.uniform(0, 2 * math.pi)
                    self.zone_target_cx = _clamp(self.zone_cx + math.cos(ang) * drift, 360, MAP_W - 360)
                    self.zone_target_cy = _clamp(self.zone_cy + math.sin(ang) * drift, 360, MAP_H - 360)
                    self.zone_target_r = next_r
                    self.zone_dps = next_dps

    def _update_players(self) -> None:
        for p in list(self.players.values()):
            if not p["alive"]:
                continue

            if p["isBot"]:
                self._update_bot(p, DT)

            inp = p["input"]
            p["angle"] = inp["angle"]
            p["crouch"] = bool(inp["crouch"])
            p["fireCooldown"] = max(0.0, p["fireCooldown"] - DT)
            p["meleeCooldown"] = max(0.0, p["meleeCooldown"] - DT)
            p["meleeAnim"] = max(0.0, p["meleeAnim"] - DT)
            p["hitFlash"] = max(0.0, p["hitFlash"] - DT)
            p["fireDotTimer"] = max(0.0, p["fireDotTimer"] - DT)
            p["frozenTimer"] = max(0.0, p["frozenTimer"] - DT)

            if p["bubbleTimer"] > 0:
                p["bubbleTimer"] -= DT
                if p["bubbleTimer"] <= 0:
                    p["bubble"] = ""

            if p["exprTimer"] > 0:
                p["exprTimer"] -= DT
                if p["exprTimer"] <= 0:
                    p["expr"] = "lowhp" if p["hp"] <= 32 else ("crouch" if p["crouch"] else "idle")
            else:
                p["expr"] = "lowhp" if p["hp"] <= 32 else ("crouch" if p["crouch"] else "idle")

            # Reloading
            if p["reloadTimer"] > 0:
                p["reloadTimer"] -= DT
                if p["reloadTimer"] <= 0:
                    wid = self._active_weapon_id(p)
                    w = WEAPONS[wid]
                    need = w["magSize"] - p["ammo"].get(wid, 0)
                    take = min(need, p["reserve"].get(wid, 0))
                    p["ammo"][wid] = p["ammo"].get(wid, 0) + take
                    if wid != "pistol":
                        p["reserve"][wid] = max(0, p["reserve"].get(wid, 0) - take)

            # Healing + AUTOMATIC healing (no need to manually tap Heal!)
            if p["healTimer"] > 0:
                p["healTimer"] -= DT
                if p["healTimer"] <= 0 and p["healKind"]:
                    kind = p["healKind"]
                    if p[kind] > 0:
                        p[kind] -= 1
                        p["hp"] = min(MAX_HP, p["hp"] + HEAL_ITEMS[kind]["heal"])
                        if p["hp"] > 38:
                            p["lowHpWarned"] = False
                        self._emit("healed", playerId=p["id"], kind=kind, x=round(p["x"]), y=round(p["y"]))
                    p["healKind"] = None
            elif p["reloadTimer"] <= 0 and not inp["shoot"] and p["hp"] < MAX_HP:
                since_dmg = self.match_time - p.get("lastDamageTime", -10.0)
                if p["medkit"] > 0 and p["hp"] <= 55 and (since_dmg > 1.05 or p["hp"] <= 28):
                    self._start_heal(p, "medkit")
                elif p["chaya"] > 0 and p["hp"] <= 78 and (since_dmg > 1.05 or p["hp"] <= 34):
                    self._start_heal(p, "chaya")

            # Movement (supports 360-degree analog mobile joystick OR WASD)
            if inp.get("analog"):
                mx = float(inp.get("mx", 0.0))
                my = float(inp.get("my", 0.0))
                mag = math.hypot(mx, my)
                if mag > 1.0:
                    mx /= mag
                    my /= mag
            else:
                mx = (1.0 if inp["right"] else 0.0) - (1.0 if inp["left"] else 0.0)
                my = (1.0 if inp["down"] else 0.0) - (1.0 if inp["up"] else 0.0)
                if mx != 0 or my != 0:
                    mag = math.hypot(mx, my)
                    mx /= mag
                    my /= mag

            wid = self._active_weapon_id(p)
            spd = BASE_SPEED * WEAPONS[wid]["moveMult"]
            if p["crouch"]:
                spd *= 0.60
            if p["healTimer"] > 0:
                spd *= 0.68
            if p["frozenTimer"] > 0:
                spd *= 0.52

            # Knockback decay
            p["kvx"] *= math.exp(-10.0 * DT)
            p["kvy"] *= math.exp(-10.0 * DT)

            surf = get_surface_at(p["x"], p["y"], self.map_id)
            if surf == "ice":
                # Subtle slippery skating momentum on frozen ice!
                p["vx"] += (mx * spd + p["kvx"] - p["vx"]) * min(1.0, 4.2 * DT)
                p["vy"] += (my * spd + p["kvy"] - p["vy"]) * min(1.0, 4.2 * DT)
            else:
                p["vx"] = mx * spd + p["kvx"]
                p["vy"] = my * spd + p["kvy"]
            p["x"] += p["vx"] * DT
            p["y"] += p["vy"] * DT

            # World bounds & wall collisions
            r = CROUCH_RADIUS if p["crouch"] else PLAYER_RADIUS
            p["x"] = _clamp(p["x"], 36 + r, MAP_W - 36 - r)
            p["y"] = _clamp(p["y"], 36 + r, MAP_H - 36 - r)

            walls = get_map_walls(self.map_id)
            trees = get_map_trees(self.map_id)
            for w in walls:
                p["x"], p["y"], _ = _circle_rect_resolve(p["x"], p["y"], r, w["x"], w["y"], w["w"], w["h"])
            for tr in trees:
                d = _dist(p["x"], p["y"], tr["x"], tr["y"])
                min_d = r + tr["r"]
                if d < min_d and d > 1e-4:
                    push = min_d - d
                    p["x"] += (p["x"] - tr["x"]) / d * push
                    p["y"] += (p["y"] - tr["y"]) / d * push
            for prop in self.props:
                d = _dist(p["x"], p["y"], prop["x"], prop["y"])
                min_d = r + prop["r"]
                if d < min_d and d > 1e-4:
                    push = min_d - d
                    p["x"] += (p["x"] - prop["x"]) / d * push
                    p["y"] += (p["y"] - prop["y"]) / d * push

            # Footstep audio events
            move_spd = math.hypot(mx * spd, my * spd)
            if move_spd > 40:
                p["stepTimer"] -= DT
                if p["stepTimer"] <= 0:
                    p["stepTimer"] = 0.46 if p["crouch"] else 0.29
                    self._emit(
                        "step",
                        playerId=p["id"],
                        x=round(p["x"]),
                        y=round(p["y"]),
                        crouch=p["crouch"],
                        surface=surf,
                    )

            # Shooting
            if inp["shoot"]:
                self._fire_weapon(p)

            # Auto-pickup supplies & empty-slot guns
            self._check_loot_pickup(p)

            # Storm zone damage
            if _dist(p["x"], p["y"], self.zone_cx, self.zone_cy) > self.zone_r:
                self._apply_damage(p, self.zone_dps * DT, None, "zone")

        # Separate overlapping players slightly
        plist = [p for p in self.players.values() if p["alive"]]
        for i in range(len(plist)):
            for j in range(i + 1, len(plist)):
                a, b = plist[i], plist[j]
                dx = b["x"] - a["x"]
                dy = b["y"] - a["y"]
                d = math.hypot(dx, dy)
                min_d = PLAYER_RADIUS * 1.75
                if 0.01 < d < min_d:
                    push = (min_d - d) * 0.5
                    nx, ny = dx / d, dy / d
                    a["x"] -= nx * push
                    a["y"] -= ny * push
                    b["x"] += nx * push
                    b["y"] += ny * push

    def _check_loot_pickup(self, p: Dict) -> None:
        for item in list(self.loot):
            if _dist(p["x"], p["y"], item["x"], item["y"]) > 36:
                continue
            kind = item["kind"]
            picked = False
            if kind == "chaya" and p["chaya"] < 5:
                p["chaya"] += 1
                picked = True
            elif kind == "medkit" and p["medkit"] < 3:
                p["medkit"] += 1
                picked = True
            elif kind == "armor" and p["armor"] < MAX_ARMOR:
                p["armor"] = min(MAX_ARMOR, p["armor"] + item["amount"])
                picked = True
            elif kind == "grenade" and p["grenades"] < 5:
                p["grenades"] += 1
                picked = True
            elif kind == "molotov" and p["molotovs"] < 5:
                p["molotovs"] += 1
                picked = True
            elif kind == "weapon":
                wid = item["itemId"]
                # Auto-pick if same weapon (ammo) or empty primary slot
                if wid in p["slots"] or p["slots"][0] is None or p["slots"][1] is None:
                    self._equip_weapon(p, wid, drop_old=False)
                    picked = True
            if picked:
                self.loot.remove(item)
                if kind != "weapon":
                    self._emit("pickup", playerId=p["id"], kind=kind, x=round(p["x"]), y=round(p["y"]))

    def _update_bullets(self) -> None:
        walls = get_map_walls(self.map_id)
        trees = get_map_trees(self.map_id)
        for b in list(self.bullets):
            b["px"] = b["x"]
            b["py"] = b["y"]
            b["x"] += b["vx"] * DT
            b["y"] += b["vy"] * DT
            b["life"] -= DT

            hit = False
            if b["x"] < 36 or b["x"] > MAP_W - 36 or b["y"] < 36 or b["y"] > MAP_H - 36:
                hit = True

            if not hit:
                for w in walls:
                    if w["kind"] == "water":
                        continue  # bullets fly over ponds!
                    if _point_in_rect(b["x"], b["y"], w["x"], w["y"], w["w"], w["h"]):
                        hit = True
                        break

            if not hit:
                for tr in trees:
                    if _dist(b["x"], b["y"], tr["x"], tr["y"]) <= tr["r"]:
                        hit = True
                        break

            if not hit:
                for prop in list(self.props):
                    if _dist(b["x"], b["y"], prop["x"], prop["y"]) <= prop["r"] + 3:
                        hit = True
                        if not b["explosive"]:
                            self._damage_prop(prop, b["damage"], b["ownerId"])
                        break

            if not hit:
                for p in list(self.players.values()):
                    if not p["alive"] or p["id"] == b["ownerId"]:
                        continue
                    r = CROUCH_RADIUS if p["crouch"] else PLAYER_RADIUS
                    if _dist(b["x"], b["y"], p["x"], p["y"]) <= r + 4:
                        hit = True
                        if not b["explosive"]:
                            self._apply_damage(p, b["damage"], b["ownerId"], b["weapon"])
                        break

            if hit:
                if b["explosive"]:
                    self._explode(b["x"], b["y"], b["blastRadius"], b["damage"], b["ownerId"], b["weapon"])
                else:
                    self._emit("spark", x=round(b["x"]), y=round(b["y"]))
                self.bullets.remove(b)
            elif b["life"] <= 0:
                if b["explosive"]:
                    self._explode(b["x"], b["y"], b["blastRadius"], b["damage"], b["ownerId"], b["weapon"])
                self.bullets.remove(b)

    def _update_projectiles(self) -> None:
        walls = get_map_walls(self.map_id)
        for pr in list(self.projectiles):
            stats = GRENADE_STATS if pr["kind"] == "grenade" else MOLOTOV_STATS
            pr["x"] += pr["vx"] * DT
            pr["y"] += pr["vy"] * DT
            drag = math.exp(-stats["drag"] * DT)
            pr["vx"] *= drag
            pr["vy"] *= drag
            pr["fuse"] -= DT

            # Bounce off solid walls
            bounced = False
            for w in walls:
                if w["kind"] == "water":
                    continue
                nx, ny, hit = _circle_rect_resolve(pr["x"], pr["y"], 9, w["x"], w["y"], w["w"], w["h"])
                if hit:
                    if abs(nx - pr["x"]) > abs(ny - pr["y"]):
                        pr["vx"] *= -0.58
                    else:
                        pr["vy"] *= -0.58
                    pr["x"], pr["y"] = nx, ny
                    bounced = True
                    break

            # Molotov & Liquid Nitrogen shatter immediately on wall bounce!
            if pr["kind"] in ("molotov", "nitrogen") and (bounced or pr["fuse"] <= 0):
                self.fires.append({
                    "id": self._eid(),
                    "kind": pr["kind"],
                    "ownerId": pr["ownerId"],
                    "x": pr["x"],
                    "y": pr["y"],
                    "r": MOLOTOV_STATS["fireRadius"],
                    "life": MOLOTOV_STATS["duration"],
                    "maxLife": MOLOTOV_STATS["duration"],
                })
                ev = "nitrogen_break" if pr["kind"] == "nitrogen" else "molotov_break"
                self._emit(ev, x=round(pr["x"]), y=round(pr["y"]))
                self.projectiles.remove(pr)
                continue

            if pr["kind"] == "grenade" and pr["fuse"] <= 0:
                self._explode(pr["x"], pr["y"], GRENADE_STATS["blastRadius"], GRENADE_STATS["damage"], pr["ownerId"], "grenade")
                self.projectiles.remove(pr)

    def _update_fires(self) -> None:
        for f in list(self.fires):
            f["life"] -= DT
            if f["life"] <= 0:
                self.fires.remove(f)
                continue
            fkind = f.get("kind", "molotov")
            for p in list(self.players.values()):
                if not p["alive"]:
                    continue
                if _dist(f["x"], f["y"], p["x"], p["y"]) < f["r"]:
                    if fkind == "nitrogen":
                        self._apply_damage(p, (MOLOTOV_STATS["dps"] * 0.82) * DT, f["ownerId"], "nitrogen")
                        p["frozenTimer"] = max(p["frozenTimer"], 1.35)
                    else:
                        self._apply_damage(p, MOLOTOV_STATS["dps"] * DT, f["ownerId"], "molotov")
                        p["fireDotTimer"] = 0.25

    # ---------- State Snapshot ----------
    def drain_events(self) -> List[Dict]:
        evs = self.events
        self.events = []
        return evs

    def game_snapshot(self, events: List[Dict], force_full: bool = False) -> Dict:
        players_out = []
        alive_count = 0
        for p in self.players.values():
            if p["alive"]:
                alive_count += 1
            wid = self._active_weapon_id(p)
            row = {
                "id": p["id"],
                "name": p["name"],
                "charId": p["charId"],
                "x": round(p["x"]),
                "y": round(p["y"]),
                "angle": round(p["angle"], 2),
                "hp": round(p["hp"]),
                "armor": round(p["armor"]),
                "alive": p["alive"],
                "kills": p["kills"],
                "weapon": wid,
                "slots": p["slots"],
                "activeSlot": p["activeSlot"],
                "ammo": p["ammo"].get(wid, 0),
                "reserve": p["reserve"].get(wid, 0),
                "grenades": p["grenades"],
                "molotovs": p["molotovs"],
                "chaya": p["chaya"],
                "medkit": p["medkit"],
                "expr": p["expr"],
            }
            if p["isBot"]:
                row["isBot"] = True
            if p["crouch"]:
                row["crouch"] = True
            if p["reloadTimer"] > 0:
                row["reloading"] = True
                row["reloadProg"] = round(1.0 - p["reloadTimer"] / max(0.01, p["reloadTotal"]), 2)
            if p["meleeAnim"] > 0:
                row["meleeAnim"] = round(p["meleeAnim"], 2)
            if p["healTimer"] > 0:
                row["healing"] = True
                row["healProg"] = round(1.0 - p["healTimer"] / max(0.01, p["healTotal"]), 2)
            if p["hitFlash"] > 0:
                row["hitFlash"] = True
            if p["fireDotTimer"] > 0:
                row["onFire"] = True
            if p["frozenTimer"] > 0:
                row["frozen"] = True
            if (self.match_time - p["lastShotTime"]) < 0.85:
                row["shotRecent"] = True
            if math.hypot(p["vx"], p["vy"]) > 22:
                row["moving"] = True
            if p["bubble"]:
                row["bubble"] = p["bubble"]
            players_out.append(row)

        bullets_out = [
            {
                "id": b["id"],
                "x": round(b["x"]),
                "y": round(b["y"]),
                "px": round(b["px"]),
                "py": round(b["py"]),
                "exp": b["explosive"],
                "c": b["color"],
            }
            for b in self.bullets
        ]

        proj_out = [
            {
                "id": pr["id"],
                "kind": pr["kind"],
                "x": round(pr["x"]),
                "y": round(pr["y"]),
                "fuse": round(pr["fuse"], 2),
                "maxFuse": pr["maxFuse"],
            }
            for pr in self.projectiles
        ]

        fires_out = [
            {
                "id": f["id"],
                "kind": f.get("kind", "molotov"),
                "x": round(f["x"]),
                "y": round(f["y"]),
                "r": f["r"],
                "life": round(f["life"] / f["maxLife"], 2),
            }
            for f in self.fires
        ]

        snap = {
            "t": "state",
            "phase": self.phase,
            "mapId": self.map_id,
            "tick": self.tick_num,
            "time": round(self.match_time, 1),
            "aliveCount": alive_count,
            "totalCount": len(self.players),
            "zone": {
                "cx": round(self.zone_cx),
                "cy": round(self.zone_cy),
                "r": round(self.zone_r),
                "tcx": round(self.zone_target_cx),
                "tcy": round(self.zone_target_cy),
                "tr": round(self.zone_target_r),
                "state": self.zone_state,
                "timer": round(max(0.0, self.zone_timer), 1),
            },
            "players": players_out,
            "bullets": bullets_out,
            "projectiles": proj_out,
            "fires": fires_out,
            "winnerId": self.winner_id,
        }

        if events:
            snap["events"] = events

        # True add/remove delta sync for loot (~16KB -> ~25 bytes on pickup!) and props!
        if force_full or not self._last_loot_map:
            snap["loot"] = self.loot
            self._last_loot_map = {item["id"]: item for item in self.loot}
        else:
            cur_loot = {item["id"]: item for item in self.loot}
            added = [item for lid, item in cur_loot.items() if lid not in self._last_loot_map]
            removed = [lid for lid in self._last_loot_map if lid not in cur_loot]
            if added:
                snap["lootAdd"] = added
            if removed:
                snap["lootDel"] = removed
            self._last_loot_map = cur_loot

        if force_full or not self._last_props_map:
            snap["props"] = self.props
            self._last_props_map = {pr["id"]: pr for pr in self.props}
        else:
            cur_props = {pr["id"]: pr for pr in self.props}
            p_added = [pr for pid, pr in cur_props.items() if pid not in self._last_props_map]
            p_removed = [pid for pid in self._last_props_map if pid not in cur_props]
            if p_added:
                snap["propsAdd"] = p_added
            if p_removed:
                snap["propsDel"] = p_removed
            self._last_props_map = cur_props

        kf_sig = tuple(k["id"] for k in self.kill_feed)
        if force_full or kf_sig != self._last_kf_sig:
            self._last_kf_sig = kf_sig
            snap["killFeed"] = self.kill_feed

        if self.phase == "ended":
            snap["results"] = self.results

        return snap
