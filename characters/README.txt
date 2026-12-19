=== MALLU BATTLEGROUNDS (MBG) - CUSTOM CHARACTER GUIDE ===

Want to add your own character (or meme face + voice lines)?
Just create a folder inside this `characters/` folder!

Example:
  characters/
    Sura/
      Sura_Idle.png      (default face - or just Sura.png)
      Sura_Dead.mp3      (plays when Sura dies!)
      Sura_Kill.mp3      (plays when Sura gets a kill!)

--- AUDIO FILES (supports .mp3, .wav, .ogg, .m4a) ---
Naming is case-insensitive. You can also omit the prefix (e.g. dead.mp3)
or add numbers for random variations (e.g. Sura_Kill_1.mp3, Sura_Kill_2.mp3).

  X_Dead.mp3    -> Plays when the character dies
  X_Kill.mp3    -> Plays when the character gets a kill
  X_Hit.mp3     -> Plays when taking damage (cooldown protected)
  X_LowHP.mp3   -> Plays once when dropping below 35 HP
  X_Heal.mp3    -> Plays when drinking Chaya / using Medkit
  X_Win.mp3     -> Plays when winning the match
  X_Spawn.mp3   -> Plays when the match starts
  X_Taunt.mp3   -> Plays when pressing [T] to taunt!
  X_Shoot.mp3   -> Optional sound when firing (rare / cooldown protected)

--- FACE EXPRESSION IMAGES (supports .png, .jpg, .jpeg, .webp, .gif) ---
Only ONE image (X_Idle.png or X.png) is required!
If you only add one face, the game automatically animates dynamic comic
expressions on top (X-eyes on death, sunglasses on kill, red flash & sweat
when hit, tears on low HP, green sparkle when healing, etc.).

Add any of these to swap to your exact custom meme face per state:
  X_Idle.png    -> Normal / walking
  X_Shoot.png   -> Shooting
  X_Hit.png     -> Getting hit
  X_Dead.png    -> Knocked out / dead
  X_Kill.png    -> Just got a kill!
  X_Heal.png    -> Healing / drinking chaya
  X_LowHP.png   -> Low HP (< 35 HP)
  X_Crouch.png  -> Crouching / sneaking
  X_Win.png     -> Victory screen!
  X_Taunt.png   -> Pressing [T] taunt

--- OPTIONAL METADATA (character.json) ---
You can optionally add a character.json inside characters/X/ to set:
{
  "name": "My Hero",
  "tagline": "Custom legend!",
  "shirtColor": "#e74c3c",
  "munduColor": "#f5f5dc",
  "quotes": {
    "kill": ["Custom kill quote!"],
    "dead": ["Custom death quote!"],
    "hit": ["Custom hit quote!"],
    "lowhp": ["Help me!"],
    "heal": ["Ahh chaya!"],
    "taunt": ["Vaa da!"],
    "win": ["Njan mass aanu!"],
    "spawn": ["Let's go!"]
  }
}

After adding files, click "Refresh" on the Character Select screen in-game!
No server restart required!
