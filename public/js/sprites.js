// Loads weapon SVGs and character face expression images
class SpriteBank {
  constructor() {
    this.weapons = {};
    this.charFaces = {}; // charId -> { expr: HTMLImageElement }
    this.weaponNames = [
      "ak47", "m4", "awp", "uzi", "mp5", "bazooka", "shotgun",
      "pistol", "grenade", "molotov", "nitrogen", "melee", "chaya", "medkit", "armor",
    ];
    this.preloadWeapons();
  }

  preloadWeapons() {
    this.weaponNames.forEach((id) => {
      const img = new Image();
      const file = id === "nitrogen" ? "liquid_nitrogen" : id;
      img.src = `/assets/weapons/${file}.svg`;
      this.weapons[id] = img;
    });
  }

  loadCharacters(chars) {
    this.charFaces = {};
    (chars || []).forEach((c) => {
      const map = {};
      const faces = c.faces || {};
      Object.keys(faces).forEach((expr) => {
        const img = new Image();
        img.src = faces[expr];
        map[expr] = img;
      });
      this.charFaces[c.id] = map;
    });
  }

  getWeapon(id) {
    return this.weapons[id] || this.weapons.pistol;
  }

  getFace(charId, expr = "idle") {
    const map = this.charFaces[charId];
    if (!map) return null;
    const img = map[expr] || map.idle || Object.values(map)[0];
    if (img && img.complete && img.naturalWidth > 0) return img;
    const fallback = map.idle;
    if (fallback && fallback.complete && fallback.naturalWidth > 0) return fallback;
    return null;
  }
}

window.SpriteBank = SpriteBank;
