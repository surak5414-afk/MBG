// Persistent settings store for Mallu Battlegrounds (saved in localStorage)
class GameSettings {
  constructor() {
    this.KEY = "mbg_settings_v1";
    this.defaults = {
      sensitivity: 1.0,
      volume: 75,
      muted: false,
      voices: true,
      fireMode: "combined",     // "combined" | "separate"
      controlSize: 1.0,         // 0.75 - 1.4
      layoutPreset: "default",  // "default" | "wide" | "compact" | "custom"
      customPositions: {},      // elementId -> { leftPct, topPct }
      santaHats: true,
      snowfall: true,
      touchMode: "auto",        // "auto" | "on" | "off"
    };
    this.data = this.load();
    this.listeners = [];
  }

  load() {
    try {
      const raw = localStorage.getItem(this.KEY);
      if (!raw) return { ...this.defaults, customPositions: {} };
      const parsed = JSON.parse(raw);
      return {
        ...this.defaults,
        ...parsed,
        customPositions: (parsed && typeof parsed.customPositions === "object") ? { ...parsed.customPositions } : {},
      };
    } catch {
      return { ...this.defaults, customPositions: {} };
    }
  }

  save() {
    try {
      localStorage.setItem(this.KEY, JSON.stringify(this.data));
    } catch {}
    this.listeners.forEach((fn) => fn(this.data));
  }

  get(k) {
    return this.data[k];
  }

  set(k, v) {
    this.data[k] = v;
    this.save();
  }

  reset() {
    this.data = { ...this.defaults, customPositions: {} };
    this.save();
  }

  onChange(fn) {
    this.listeners.push(fn);
  }
}

window.GameSettings = GameSettings;
