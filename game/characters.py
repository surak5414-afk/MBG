"""Dynamic scanner for characters/<X>/ folders (faces, audio hooks, quotes)."""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Dict, List
from urllib.parse import quote

AUDIO_EXTS = {".mp3", ".wav", ".ogg", ".m4a", ".webm"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}

EVENT_ALIASES = {
    "dead": ["dead", "death", "die", "died", "rip", "ko"],
    "kill": ["kill", "killed", "elim", "frag", "murder"],
    "hit": ["hit", "hurt", "damage", "dmg", "ouch", "pain"],
    "lowhp": ["lowhp", "low", "panic", "scared", "danger", "cry"],
    "heal": ["heal", "chaya", "tea", "med", "medkit", "recover"],
    "shoot": ["shoot", "fire", "gun", "attack"],
    "crouch": ["crouch", "sneak", "hide", "duck"],
    "taunt": ["taunt", "emote", "laugh", "mock", "dialogue", "dialog", "voice"],
    "win": ["win", "victory", "champ", "champion", "booyah"],
    "spawn": ["spawn", "start", "intro", "entry", "drop"],
    "idle": ["idle", "normal", "default", "face", "portrait", "main"],
}

DEFAULT_QUOTES = {
    "spawn": ["Scene ready!", "Vaa da nokkam!", "Full power!"],
    "kill": ["Adichu polichu!", "Easy mone!", "Next aara?", "Shubham!"],
    "dead": ["Ayyo enne konne!", "Lag aayi da!", "Ammachi odi vaa!"],
    "hit": ["Ayyo!", "Eda adikkalle!", "Scene contra!"],
    "lowhp": ["Chaya venam!", "Odi rakshapedanam!", "Help me machane!"],
    "heal": ["Ahh chaya power!", "Full charge!", "Fresh aayi!"],
    "taunt": ["Vaada nokkam!", "Noob aanoda?", "Njan mass aanu!"],
    "win": ["Champion njan thanne!", "Ez win machane!", "King of MBG!"],
}

FALLBACK_PALETTES = [
    ("#e74c3c", "#fdf6e3", "#f1c40f"),
    ("#2980b9", "#fdfefe", "#f39c12"),
    ("#27ae60", "#fef9e7", "#e74c3c"),
    ("#8e44ad", "#f9e79f", "#3498db"),
    ("#d35400", "#fdf6e3", "#2ecc71"),
    ("#16a085", "#f4ecf7", "#f1c40f"),
]


def _match_event(stem: str, folder_name: str, is_image: bool) -> str | None:
    s = stem.lower().strip()
    fl = folder_name.lower().strip()

    # Exact folder name match (e.g. X.png) => idle
    if s == fl:
        return "idle" if is_image else "taunt"

    # Strip leading "<folder>_" or "<folder>-" or "<folder> "
    for sep in ("_", "-", " ", "."):
        prefix = fl + sep
        if s.startswith(prefix):
            s = s[len(prefix):].strip()
            break

    # Remove trailing digits like _1, _2, 01
    s_base = re.sub(r"[\s_\-]*\d+$", "", s).strip()
    s_clean = re.sub(r"[\s_\-]+", "", s_base)

    for event, aliases in EVENT_ALIASES.items():
        if s_base in aliases or s_clean in aliases:
            return event
        for alias in aliases:
            if s_clean.startswith(alias) and len(s_clean) <= len(alias) + 2:
                return event

    if is_image and s_base in ("", "avatar", "head", "icon"):
        return "idle"
    return None


def scan_characters(characters_dir: Path) -> List[Dict]:
    characters: List[Dict] = []
    if not characters_dir.exists():
        characters_dir.mkdir(parents=True, exist_ok=True)
        return characters

    folders = sorted(
        [p for p in characters_dir.iterdir() if p.is_dir() and not p.name.startswith(".")],
        key=lambda p: p.name.lower(),
    )

    for idx, folder in enumerate(folders):
        char_id = folder.name
        faces: Dict[str, str] = {}
        audio: Dict[str, List[str]] = {}
        meta: Dict = {}

        meta_path = folder / "character.json"
        if meta_path.is_file():
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
            except Exception:
                meta = {}

        for entry in sorted(folder.iterdir(), key=lambda p: p.name.lower()):
            if not entry.is_file():
                continue
            ext = entry.suffix.lower()
            stem = entry.stem
            url = f"/characters/{quote(char_id)}/{quote(entry.name)}"

            if ext in IMAGE_EXTS:
                event = _match_event(stem, char_id, is_image=True)
                if event:
                    # Prefer first exact match for each state
                    faces.setdefault(event, url)
                else:
                    # Keep first unrecognized image as fallback idle if none exists
                    faces.setdefault("_fallback", url)

            elif ext in AUDIO_EXTS:
                event = _match_event(stem, char_id, is_image=False)
                if event:
                    audio.setdefault(event, []).append(url)
                else:
                    audio.setdefault("taunt", []).append(url)

        if "idle" not in faces and "_fallback" in faces:
            faces["idle"] = faces["_fallback"]
        faces.pop("_fallback", None)

        shirt, mundu, accent = FALLBACK_PALETTES[idx % len(FALLBACK_PALETTES)]
        raw_quotes = meta.get("quotes") if isinstance(meta.get("quotes"), dict) else {}
        quotes: Dict[str, List[str]] = {}
        for k, defaults in DEFAULT_QUOTES.items():
            custom = raw_quotes.get(k)
            if isinstance(custom, list) and custom:
                quotes[k] = [str(q) for q in custom]
            else:
                quotes[k] = list(defaults)

        characters.append({
            "id": char_id,
            "name": str(meta.get("name") or char_id),
            "tagline": str(meta.get("tagline") or "Custom Kerala legend ready for battle!"),
            "shirtColor": str(meta.get("shirtColor") or shirt),
            "munduColor": str(meta.get("munduColor") or mundu),
            "accentColor": str(meta.get("accentColor") or accent),
            "faces": faces,
            "audio": audio,
            "quotes": quotes,
            "folderPath": f"characters/{char_id}",
        })

    return characters


def pick_quote(character: Dict, event: str) -> str:
    import random
    quotes = character.get("quotes", {})
    arr = quotes.get(event) or DEFAULT_QUOTES.get(event) or [""]
    return random.choice(arr) if arr else ""
