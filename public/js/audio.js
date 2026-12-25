// Procedural Web Audio SFX + Custom Character MP3/WAV Voice Player
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.volume = 0.75;
    this.voicesEnabled = true;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.charAudioMap = {}; // charId -> { event: [url, ...] }
    this.activeVoices = new Set();
    this.lastVoiceByPlayer = {};
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);
      this._createNoiseBuffer();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(m) {
    this.muted = Boolean(m);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
    }
    if (this.muted) {
      this.activeVoices.forEach((a) => {
        try { a.pause(); } catch {}
      });
      this.activeVoices.clear();
    }
  }

  setVolume(pct) {
    this.volume = Math.max(0, Math.min(1, Number(pct) / 100));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    }
  }

  setVoicesEnabled(val) {
    this.voicesEnabled = Boolean(val);
    if (!this.voicesEnabled) {
      this.activeVoices.forEach((a) => {
        try { a.pause(); } catch {}
      });
      this.activeVoices.clear();
    }
  }

  setCharacters(chars) {
    this.charAudioMap = {};
    (chars || []).forEach((c) => {
      this.charAudioMap[c.id] = c.audio || {};
    });
  }

  _createNoiseBuffer() {
    const len = this.ctx.sampleRate * 1.2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;
  }

  _atten(x, y, lx, ly, maxDist = 920) {
    if (x == null || lx == null) return 1;
    const d = Math.hypot(x - lx, y - ly);
    if (d >= maxDist) return 0;
    const t = 1 - d / maxDist;
    return t * t;
  }

  playCharacterVoice(charId, event, vol = 0.9, playerId = null, force = false) {
    if (this.muted || !this.voicesEnabled || vol <= 0.04) return false;
    const hooks = this.charAudioMap[charId];
    if (!hooks) return false;
    const urls = hooks[event];
    if (!urls || !urls.length) return false;

    const now = performance.now();
    if (!force && playerId) {
      const key = `${playerId}_${event}`;
      const minGap = event === "hit" ? 2200 : event === "shoot" ? 4000 : 800;
      if (now - (this.lastVoiceByPlayer[key] || 0) < minGap) return false;
      this.lastVoiceByPlayer[key] = now;
    }

    const url = urls[Math.floor(Math.random() * urls.length)];
    try {
      const audio = new Audio(url);
      audio.volume = Math.max(0.05, Math.min(1, vol));
      this.activeVoices.add(audio);
      audio.onended = () => this.activeVoices.delete(audio);
      audio.onerror = () => this.activeVoices.delete(audio);
      audio.play().catch(() => this.activeVoices.delete(audio));
      return true;
    } catch {
      return false;
    }
  }

  _noiseBurst(dur, filterFreq, filterType, gainPeak, t0) {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(filterFreq, t0);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainPeak, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(flt).connect(g).connect(this.masterGain);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  _tone(fStart, fEnd, dur, type, gainPeak, t0) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(fStart, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainPeak, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g).connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  playShot(weapon, vol = 1) {
    if (this.muted || !this.ctx || vol <= 0.03) return;
    const t = this.ctx.currentTime;
    const v = Math.min(1, vol);
    switch (weapon) {
      case "ak47":
        this._noiseBurst(0.14, 1050, "bandpass", 0.38 * v, t);
        this._tone(165, 48, 0.12, "sawtooth", 0.25 * v, t);
        break;
      case "m4":
        this._noiseBurst(0.1, 1450, "bandpass", 0.3 * v, t);
        this._tone(210, 62, 0.08, "triangle", 0.2 * v, t);
        break;
      case "awp":
        this._noiseBurst(0.32, 820, "lowpass", 0.55 * v, t);
        this._tone(130, 32, 0.28, "sawtooth", 0.38 * v, t);
        this._noiseBurst(0.09, 2800, "highpass", 0.24 * v, t);
        break;
      case "uzi":
        this._noiseBurst(0.055, 1900, "bandpass", 0.22 * v, t);
        this._tone(280, 95, 0.05, "square", 0.11 * v, t);
        break;
      case "mp5":
        this._noiseBurst(0.075, 1600, "bandpass", 0.24 * v, t);
        this._tone(220, 75, 0.065, "triangle", 0.16 * v, t);
        break;
      case "shotgun":
        this._noiseBurst(0.24, 650, "lowpass", 0.5 * v, t);
        this._tone(110, 28, 0.2, "sawtooth", 0.32 * v, t);
        break;
      case "bazooka":
        this._noiseBurst(0.42, 420, "bandpass", 0.45 * v, t);
        this._tone(95, 220, 0.32, "sawtooth", 0.22 * v, t);
        break;
      default: // pistol
        this._noiseBurst(0.09, 1500, "bandpass", 0.26 * v, t);
        this._tone(240, 68, 0.075, "triangle", 0.18 * v, t);
    }
  }

  playStep(surface = "grass", crouch = false, vol = 1) {
    if (this.muted || !this.ctx || vol <= 0.03) return;
    const t = this.ctx.currentTime;
    const v = (crouch ? 0.035 : 0.085) * Math.min(1, vol);
    const freq = surface === "tile" || surface === "asphalt" ? 1350 : surface === "road" || surface === "sand" ? 780 : 520;
    this._noiseBurst(0.065, freq + Math.random() * 140, "bandpass", v, t);
  }

  playMelee(vol = 1) {
    if (this.muted || !this.ctx || vol <= 0.03) return;
    const t = this.ctx.currentTime;
    this._noiseBurst(0.14, 1800, "bandpass", 0.22 * vol, t);
    this._tone(520, 140, 0.11, "sine", 0.12 * vol, t);
  }

  playExplosion(vol = 1) {
    if (this.muted || !this.ctx || vol <= 0.03) return;
    const t = this.ctx.currentTime;
    const v = Math.min(1, vol);
    this._noiseBurst(0.65, 320, "lowpass", 0.65 * v, t);
    this._tone(100, 22, 0.55, "sawtooth", 0.38 * v, t);
    this._noiseBurst(0.22, 1600, "highpass", 0.2 * v, t);
  }

  playGlassBreak(vol = 1) {
    if (this.muted || !this.ctx || vol <= 0.03) return;
    const t = this.ctx.currentTime;
    this._noiseBurst(0.22, 3400, "highpass", 0.34 * vol, t);
    this._noiseBurst(0.55, 680, "bandpass", 0.22 * vol, t + 0.05);
  }

  playCryoBreak(vol = 1) {
    if (this.muted || !this.ctx || vol <= 0.03) return;
    const t = this.ctx.currentTime;
    this._noiseBurst(0.18, 4200, "highpass", 0.3 * vol, t);
    this._noiseBurst(0.75, 2200, "bandpass", 0.24 * vol, t + 0.04);
    this._tone(1600, 420, 0.38, "sine", 0.14 * vol, t);
  }

  playReload(vol = 0.6) {
    if (this.muted || !this.ctx || vol <= 0.04) return;
    const t = this.ctx.currentTime;
    this._tone(420, 520, 0.04, "square", 0.08 * vol, t);
    this._tone(580, 420, 0.05, "square", 0.09 * vol, t + 0.13);
  }

  playHitmarker() {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    this._tone(1250, 900, 0.045, "triangle", 0.18, t);
  }

  playKillChime() {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    this._tone(523, 660, 0.09, "triangle", 0.22, t);
    this._tone(659, 880, 0.14, "triangle", 0.22, t + 0.08);
    this._tone(1046, 1175, 0.2, "sine", 0.16, t + 0.16);
  }

  playPickup(kind) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (kind === "armor") {
      this._tone(380, 740, 0.12, "sine", 0.14, t);
    } else {
      this._tone(520, 780, 0.08, "triangle", 0.12, t);
    }
  }

  playHealDone() {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    this._tone(440, 660, 0.1, "sine", 0.16, t);
    this._tone(660, 990, 0.18, "sine", 0.16, t + 0.1);
  }
}

window.SoundEngine = SoundEngine;
