"""Hand-crafted 2600x2600 maps for Mallu Battlegrounds (Kerala Village & Winter Wonderland)."""

from __future__ import annotations

from typing import Dict, List

MAP_W = 2600
MAP_H = 2600

# Visual surface zones (for terrain rendering & footstep sound surface)
TERRAIN_ZONES: List[Dict] = [
    # Main laterite dirt crossroads
    {"type": "road", "x": 1190, "y": 80, "w": 220, "h": 2440},
    {"type": "road", "x": 80, "y": 1190, "w": 2440, "h": 220},
    # Courtyard plaza in center (Kavalai junction)
    {"type": "tile", "x": 1030, "y": 1030, "w": 540, "h": 540, "label": "KAVALA JUNCTION"},
    # North-west Chaya Kada & courtyard
    {"type": "tile", "x": 380, "y": 380, "w": 460, "h": 340, "label": "CHAYA KADA"},
    # North-east Temple/Hall grounds
    {"type": "sand", "x": 1760, "y": 340, "w": 500, "h": 420, "label": "POORAM GROUND"},
    # South-west Bus Stand
    {"type": "asphalt", "x": 340, "y": 1820, "w": 520, "h": 380, "label": "BUS STAND"},
    # South-east Football / Cricket Maidan
    {"type": "sand", "x": 1760, "y": 1780, "w": 520, "h": 440, "label": "MAIDAN"},
    # Pond water feature (border obstacle)
    {"type": "water", "x": 140, "y": 980, "w": 180, "h": 170},
    {"type": "water", "x": 2280, "y": 1450, "w": 180, "h": 170},
]

# Solid walls / buildings / cover. Destructible crates & explosive barrels added by engine!
WALLS: List[Dict] = [
    # Map perimeter border walls
    {"x": 0, "y": 0, "w": MAP_W, "h": 36, "kind": "border"},
    {"x": 0, "y": MAP_H - 36, "w": MAP_W, "h": 36, "kind": "border"},
    {"x": 0, "y": 0, "w": 36, "h": MAP_H, "kind": "border"},
    {"x": 2600 - 36, "y": 0, "w": 36, "h": MAP_H, "kind": "border"},

    # --- Central Kavala Junction ---
    {"x": 1220, "y": 1220, "w": 160, "h": 160, "kind": "monument", "label": "STATUE"},
    {"x": 1060, "y": 1060, "w": 120, "h": 32, "kind": "wall"},
    {"x": 1060, "y": 1060, "w": 32, "h": 110, "kind": "wall"},
    {"x": 1420, "y": 1060, "w": 120, "h": 32, "kind": "wall"},
    {"x": 1508, "y": 1060, "w": 32, "h": 110, "kind": "wall"},
    {"x": 1060, "y": 1508, "w": 120, "h": 32, "kind": "wall"},
    {"x": 1060, "y": 1430, "w": 32, "h": 110, "kind": "wall"},
    {"x": 1420, "y": 1508, "w": 120, "h": 32, "kind": "wall"},
    {"x": 1508, "y": 1430, "w": 32, "h": 110, "kind": "wall"},

    # --- NW: Chaya Kada house ---
    {"x": 420, "y": 410, "w": 300, "h": 28, "kind": "house", "roofColor": "#c0392b"},
    {"x": 420, "y": 410, "w": 28, "h": 210, "kind": "house"},
    {"x": 692, "y": 410, "w": 28, "h": 95, "kind": "house"},
    {"x": 692, "y": 565, "w": 28, "h": 55, "kind": "house"},
    {"x": 420, "y": 592, "w": 110, "h": 28, "kind": "house"},
    {"x": 605, "y": 592, "w": 115, "h": 28, "kind": "house"},
    {"x": 755, "y": 460, "w": 46, "h": 140, "kind": "wood"},

    # --- NE: Pooram Ground compound ---
    {"x": 1820, "y": 380, "w": 340, "h": 28, "kind": "temple"},
    {"x": 1820, "y": 380, "w": 28, "h": 140, "kind": "temple"},
    {"x": 2132, "y": 380, "w": 28, "h": 140, "kind": "temple"},
    {"x": 1930, "y": 510, "w": 120, "h": 90, "kind": "house", "roofColor": "#d35400"},
    {"x": 1820, "y": 690, "w": 120, "h": 28, "kind": "wall"},
    {"x": 2040, "y": 690, "w": 120, "h": 28, "kind": "wall"},

    # --- SW: Bus Stand shelter & waiting shed ---
    {"x": 380, "y": 1860, "w": 340, "h": 34, "kind": "metal"},
    {"x": 380, "y": 1860, "w": 30, "h": 120, "kind": "metal"},
    {"x": 540, "y": 1980, "w": 150, "h": 48, "kind": "bus", "label": "KSRTC"},
    {"x": 400, "y": 2120, "w": 120, "h": 28, "kind": "sandbag"},
    {"x": 640, "y": 2120, "w": 140, "h": 28, "kind": "sandbag"},

    # --- SE: Maidan dugouts & compound ---
    {"x": 1830, "y": 1840, "w": 260, "h": 30, "kind": "house"},
    {"x": 1830, "y": 1840, "w": 30, "h": 120, "kind": "house"},
    {"x": 2060, "y": 2000, "w": 30, "h": 160, "kind": "house"},
    {"x": 1880, "y": 2130, "w": 210, "h": 30, "kind": "house"},
    {"x": 1910, "y": 1960, "w": 75, "h": 46, "kind": "wood"},

    # --- Mid-cardinal cover checkpoints along the roads ---
    {"x": 1100, "y": 650, "w": 100, "h": 28, "kind": "sandbag"},
    {"x": 1400, "y": 720, "w": 100, "h": 28, "kind": "sandbag"},
    {"x": 1100, "y": 1860, "w": 100, "h": 28, "kind": "sandbag"},
    {"x": 1400, "y": 1920, "w": 100, "h": 28, "kind": "sandbag"},
    {"x": 670, "y": 1100, "w": 28, "h": 100, "kind": "sandbag"},
    {"x": 740, "y": 1410, "w": 28, "h": 100, "kind": "sandbag"},
    {"x": 1860, "y": 1100, "w": 28, "h": 100, "kind": "sandbag"},
    {"x": 1920, "y": 1410, "w": 28, "h": 100, "kind": "sandbag"},

    # --- Small roadside huts ---
    {"x": 860, "y": 820, "w": 120, "h": 26, "kind": "wood"},
    {"x": 860, "y": 820, "w": 26, "h": 100, "kind": "wood"},
    {"x": 1620, "y": 820, "w": 120, "h": 26, "kind": "wood"},
    {"x": 1714, "y": 820, "w": 26, "h": 100, "kind": "wood"},
    {"x": 860, "y": 1660, "w": 26, "h": 110, "kind": "wood"},
    {"x": 860, "y": 1744, "w": 120, "h": 26, "kind": "wood"},
    {"x": 1620, "y": 1744, "w": 120, "h": 26, "kind": "wood"},
    {"x": 1714, "y": 1660, "w": 26, "h": 110, "kind": "wood"},

    # --- Outer flanking cover walls ---
    {"x": 220, "y": 740, "w": 120, "h": 28, "kind": "wall"},
    {"x": 2260, "y": 740, "w": 120, "h": 28, "kind": "wall"},
    {"x": 220, "y": 1620, "w": 120, "h": 28, "kind": "wall"},
    {"x": 2260, "y": 1820, "w": 120, "h": 28, "kind": "wall"},
    {"x": 980, "y": 280, "w": 140, "h": 28, "kind": "wall"},
    {"x": 1480, "y": 280, "w": 140, "h": 28, "kind": "wall"},
    {"x": 980, "y": 2280, "w": 140, "h": 28, "kind": "wall"},
    {"x": 1480, "y": 2280, "w": 140, "h": 28, "kind": "wall"},

    # Pond barriers
    {"x": 140, "y": 980, "w": 180, "h": 170, "kind": "water"},
    {"x": 2280, "y": 1450, "w": 180, "h": 170, "kind": "water"},
]

TREES: List[Dict] = [
    {"x": 190, "y": 200, "r": 16},
    {"x": 310, "y": 160, "r": 16},
    {"x": 890, "y": 220, "r": 16},
    {"x": 1690, "y": 190, "r": 16},
    {"x": 2360, "y": 200, "r": 16},
    {"x": 2410, "y": 380, "r": 16},
    {"x": 180, "y": 540, "r": 16},
    {"x": 940, "y": 530, "r": 15},
    {"x": 1640, "y": 540, "r": 15},
    {"x": 2370, "y": 940, "r": 16},
    {"x": 190, "y": 1420, "r": 16},
    {"x": 950, "y": 1000, "r": 15},
    {"x": 1640, "y": 1000, "r": 15},
    {"x": 950, "y": 1600, "r": 15},
    {"x": 1640, "y": 1600, "r": 15},
    {"x": 180, "y": 2040, "r": 16},
    {"x": 230, "y": 2360, "r": 16},
    {"x": 880, "y": 2370, "r": 16},
    {"x": 1700, "y": 2370, "r": 16},
    {"x": 2360, "y": 2360, "r": 16},
    {"x": 2390, "y": 2020, "r": 16},
    {"x": 1560, "y": 2080, "r": 15},
    {"x": 1010, "y": 2060, "r": 15},
    {"x": 1040, "y": 460, "r": 15},
    {"x": 1560, "y": 460, "r": 15},
    {"x": 580, "y": 900, "r": 15},
    {"x": 2020, "y": 900, "r": 15},
    {"x": 580, "y": 1660, "r": 15},
    {"x": 2020, "y": 1660, "r": 15},
]

# ===== WINTER WONDERLAND MAP =====
WINTER_TERRAIN_ZONES: List[Dict] = [
    {"type": "snow_road", "x": 1190, "y": 80, "w": 220, "h": 2440},
    {"type": "snow_road", "x": 80, "y": 1190, "w": 2440, "h": 220},
    {"type": "ice_tile", "x": 1030, "y": 1030, "w": 540, "h": 540, "label": "XMAS PLAZA"},
    {"type": "ice_tile", "x": 380, "y": 380, "w": 460, "h": 340, "label": "SANTA CABIN"},
    {"type": "ice", "x": 1760, "y": 340, "w": 500, "h": 420, "label": "SKATE RINK"},
    {"type": "asphalt", "x": 340, "y": 1820, "w": 520, "h": 380, "label": "XMAS EXPRESS"},
    {"type": "snow_road", "x": 1760, "y": 1780, "w": 520, "h": 440, "label": "SNOW FORT"},
    {"type": "ice", "x": 140, "y": 980, "w": 220, "h": 190},
    {"type": "ice", "x": 2240, "y": 1430, "w": 220, "h": 190},
]

WINTER_DECOR: List[Dict] = [
    # Giant central Christmas tree!
    {"kind": "xmastree", "x": 1300, "y": 1300, "r": 58},
    # Friendly snowmen around the map
    {"kind": "snowman", "x": 1120, "y": 1140},
    {"kind": "snowman", "x": 1480, "y": 1140},
    {"kind": "snowman", "x": 1120, "y": 1460},
    {"kind": "snowman", "x": 1480, "y": 1460},
    {"kind": "snowman", "x": 790, "y": 640},
    {"kind": "snowman", "x": 1850, "y": 1920},
    {"kind": "snowman", "x": 450, "y": 2080},
    {"kind": "snowman", "x": 1990, "y": 460},
    # Candy-cane bollards along XMAS Plaza entrances
    {"kind": "candycane", "x": 1200, "y": 1020},
    {"kind": "candycane", "x": 1400, "y": 1020},
    {"kind": "candycane", "x": 1200, "y": 1580},
    {"kind": "candycane", "x": 1400, "y": 1580},
    {"kind": "candycane", "x": 1020, "y": 1200},
    {"kind": "candycane", "x": 1020, "y": 1400},
    {"kind": "candycane", "x": 1580, "y": 1200},
    {"kind": "candycane", "x": 1580, "y": 1400},
    # Glowing fairy light strings across roofs/roads
    {"kind": "lights", "x1": 420, "y1": 410, "x2": 720, "y2": 410},
    {"kind": "lights", "x1": 1820, "y1": 380, "x2": 2160, "y2": 380},
    {"kind": "lights", "x1": 380, "y1": 1860, "x2": 720, "y2": 1860},
    {"kind": "lights", "x1": 1060, "y1": 1060, "x2": 1540, "y2": 1060},
    {"kind": "lights", "x1": 1060, "y1": 1540, "x2": 1540, "y2": 1540},
]

# Reuse balanced walls except swap monument to Xmas tree base & remove deep pond barrier so players skate on ice!
WINTER_WALLS: List[Dict] = []
for _w in WALLS:
    if _w["kind"] == "water":
        continue
    if _w["kind"] == "monument":
        continue
    nw = dict(_w)
    if nw["kind"] == "bus":
        nw["label"] = "XMAS"
    if nw["kind"] == "sandbag":
        nw["kind"] = "snowwall"
    WINTER_WALLS.append(nw)

# Small circular barrier for giant Christmas tree trunk
WINTER_TREE_COLLIDERS = TREES + [{"x": 1300, "y": 1300, "r": 26}]

BARREL_SPAWNS = [
    (1180, 1180), (1420, 1180), (1180, 1420), (1420, 1420),
    (735, 515), (1990, 640), (610, 1930), (1960, 1900),
    (1285, 760), (1315, 1830), (805, 1290), (1795, 1290),
    (460, 1340), (2130, 1280), (1300, 400), (1300, 2190),
]

PLAYER_SPAWNS = [
    (270, 270), (640, 250), (1100, 200), (1500, 200), (2000, 240), (2330, 270),
    (2340, 640), (2330, 1080), (2350, 1740), (2310, 2240),
    (1940, 2320), (1480, 2380), (1100, 2380), (640, 2320), (270, 2260),
    (250, 1780), (260, 1320), (270, 640), (820, 1060), (1770, 1520),
]


def get_map_walls(map_id: str = "village") -> List[Dict]:
    return WINTER_WALLS if map_id == "winter" else WALLS


def get_map_trees(map_id: str = "village") -> List[Dict]:
    return WINTER_TREE_COLLIDERS if map_id == "winter" else TREES


def get_surface_at(x: float, y: float, map_id: str = "village") -> str:
    zones = WINTER_TERRAIN_ZONES if map_id == "winter" else TERRAIN_ZONES
    for z in reversed(zones):
        if z["x"] <= x <= z["x"] + z["w"] and z["y"] <= y <= z["y"] + z["h"]:
            return z["type"]
    return "snow" if map_id == "winter" else "grass"


def export_map(map_id: str = "village") -> Dict:
    if map_id == "winter":
        return {
            "id": "winter",
            "name": "Winter Wonderland",
            "theme": "winter",
            "width": MAP_W,
            "height": MAP_H,
            "zones": WINTER_TERRAIN_ZONES,
            "walls": WINTER_WALLS,
            "trees": TREES,
            "decor": WINTER_DECOR,
        }
    return {
        "id": "village",
        "name": "Kerala Village",
        "theme": "village",
        "width": MAP_W,
        "height": MAP_H,
        "zones": TERRAIN_ZONES,
        "walls": WALLS,
        "trees": TREES,
        "decor": [],
    }


def export_maps() -> Dict[str, Dict]:
    return {
        "village": export_map("village"),
        "winter": export_map("winter"),
    }
