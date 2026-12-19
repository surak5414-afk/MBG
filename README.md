# Mallu Battlegrounds (MBG) 🔥

A hilarious 2D browser multiplayer battlegrounds game featuring **Malayalam meme faces**, **dynamic combat expressions**, **stolen meme dialogues**, **custom character voice packs (`X_Dead.mp3`, `X_Kill.mp3`, etc.)**, and chaotic Kerala village combat for **10–20 players** (real multiplayer + smart bots).

## Quick Start

1. Double-click `run.bat` (or run `python server.py` in this folder).
   - **Zero `pip install` or `npm install` needed** — runs on built-in Python 3.13!
2. Open `http://127.0.0.1:8080` in your browser.
3. Share the printed **LAN URL** (e.g. `http://192.168.x.x:8080`) with friends on the same Wi-Fi so they can join your lobby!
   - You can also open multiple browser tabs to test real multiplayer yourself!

## Controls

| Action | Key |
|---|---|
| Move | `W` `A` `S` `D` or Arrow Keys |
| Aim / Shoot | Mouse / Left Click (or `Space`) |
| Crouch (sneaky + sharper aim) | `C` / `Ctrl` / `Shift` |
| Melee (Vettukathi slash!) | `F` / `V` / Right Click |
| Reload | `R` |
| Switch Weapon | `1` / `2` / `3` or Scroll Wheel |
| Pick up / Swap Ground Gun | `E` |
| Heal (Chaya / Medkit) | `H` or `4` (or click HUD slot) |
| Throw Grenade | `G` |
| Throw Molotov | `M` or `Q` |
| Meme Taunt (voice + dialogue!) | `T` |
| Mute / Unmute | Button in top-right HUD |

## Weapons & Items

- **AK-47**, **M4A1**, **AWP** (with laser sight!), **UZI**, **MP5**, **Bazooka (RPG)**, **Shotgun**, **Glock-18**, **Vettukathi Melee**
- **Grenade** (bouncing frag blast), **Molotov** (roaring fire zone!)
- **Chaya** (+28 HP fast sip), **Medkit** (+65 HP), **Armor Vest** (extra shield health!)
- Explosive red barrels & breakable wooden loot crates

## Adding Your Own Characters, Meme Faces & Voices!

Create a folder inside `characters/` (e.g., `characters/Sura/`):

- `Sura_Dead.mp3` — plays when Sura dies
- `Sura_Kill.mp3` — plays when Sura gets a kill
- `Sura_Hit.mp3`, `Sura_Heal.mp3`, `Sura_LowHP.mp3`, `Sura_Taunt.mp3`, `Sura_Win.mp3`, `Sura_Spawn.mp3`, `Sura_Shoot.mp3` — optional extra voice hooks! (`.mp3`, `.wav`, `.ogg`, `.m4a`)
- `Sura_Idle.png` (or just `Sura.png`) — character face
- Optional per-expression faces: `Sura_Dead.png`, `Sura_Kill.png`, `Sura_Hit.png`, `Sura_Shoot.png`, `Sura_Heal.png`, `Sura_LowHP.png`, `Sura_Crouch.png`, `Sura_Taunt.png`, `Sura_Win.png`
- Optional `character.json` for display name, outfit colors, and custom meme dialogue quotes.

Then click **Refresh** on the Character Select screen — no server restart required!
