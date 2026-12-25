// High-DPI 2D Canvas Renderer for Mallu Battlegrounds
class GameRenderer {
  constructor(canvas, sprites) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.sprites = sprites;
    this.map = null;
    this.charMap = {};
    this.camX = 1300;
    this.camY = 1300;
    this.camScale = 1.0;
    this.shake = 0;
    this.particles = [];
    this.floaters = [];
    this.muzzles = [];
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.time = 0;
    this.bgPan = 0;
    this.interp = {}; // playerId -> { x, y, angle } for smooth 60 FPS motion
    this.santaHats = true;
    this.snowfall = true;
    this.snowflakes = Array.from({ length: 85 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.4 + Math.random() * 2.8,
      s: 0.04 + Math.random() * 0.08,
      drift: (Math.random() - 0.5) * 0.03,
      phase: Math.random() * Math.PI * 2,
    }));
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setMap(mapData) {
    this.map = mapData;
  }

  setThemeOptions(opts = {}) {
    if (typeof opts.santaHats === "boolean") this.santaHats = opts.santaHats;
    if (typeof opts.snowfall === "boolean") this.snowfall = opts.snowfall;
  }

  _isWinter() {
    return Boolean(this.map && this.map.theme === "winter");
  }

  setCharacters(chars) {
    this.charMap = {};
    (chars || []).forEach((c) => {
      this.charMap[c.id] = c;
    });
  }

  addShake(amount) {
    this.shake = Math.min(22, this.shake + amount);
  }

  spawnExplosion(x, y, radius) {
    this.addShake(Math.min(18, radius * 0.095));
    // Shockwave ring
    this.particles.push({ kind: "ring", x, y, r: 10, maxR: radius * 1.1, life: 0.42, maxLife: 0.42, color: "#ffd166" });
    for (let i = 0; i < 28; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * radius * 2.1;
      const isSmoke = Math.random() < 0.42;
      this.particles.push({
        kind: "dot",
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: isSmoke ? 12 + Math.random() * 14 : 5 + Math.random() * 9,
        color: isSmoke ? "#3d352e" : (Math.random() < 0.5 ? "#ff5252" : "#ffd166"),
        life: isSmoke ? 0.55 + Math.random() * 0.35 : 0.25 + Math.random() * 0.22,
        maxLife: isSmoke ? 0.85 : 0.45,
      });
    }
  }

  spawnSparks(x, y, color = "#ffe066", count = 6) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 170;
      this.particles.push({
        kind: "dot", x, y,
        vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        size: 2.5 + Math.random() * 2.5,
        color, life: 0.16 + Math.random() * 0.12, maxLife: 0.26,
      });
    }
  }

  spawnWoodBreak(x, y) {
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 140;
      this.particles.push({
        kind: "dot", x, y,
        vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        size: 4 + Math.random() * 5,
        color: i % 2 === 0 ? "#b5652c" : "#d99b52",
        life: 0.35 + Math.random() * 0.2, maxLife: 0.55,
      });
    }
  }

  spawnMuzzle(x, y, angle, weapon) {
    this.muzzles.push({ x, y, angle, weapon, life: 0.08, maxLife: 0.08 });
  }

  spawnFloater(x, y, text, color = "#ff4d4d") {
    this.floaters.push({ x: x + (Math.random() - 0.5) * 18, y: y - 24, text, color, life: 0.72, maxLife: 0.72 });
  }

  updateEffects(dt) {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 36);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.kind === "dot") {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.92;
        p.vy *= 0.92;
      } else if (p.kind === "ring") {
        p.r = p.maxR * (1 - p.life / p.maxLife);
      }
    }

    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= dt;
      f.y -= 42 * dt;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }

    for (let i = this.muzzles.length - 1; i >= 0; i--) {
      this.muzzles[i].life -= dt;
      if (this.muzzles[i].life <= 0) this.muzzles.splice(i, 1);
    }
  }

  // Weapon-based dynamic zoom (lower scale = zoomed OUT farther!)
  // Order: Shotgun / UZI (closest) < MP5 < AR (moderate) < Bazooka/RPG < AWP Sniper (farthest)
  _getWeaponZoom(weaponId) {
    switch (weaponId) {
      case "shotgun": return { scale: 1.12, lookAhead: 18 };
      case "uzi":     return { scale: 1.08, lookAhead: 24 };
      case "pistol":  return { scale: 1.06, lookAhead: 28 };
      case "mp5":     return { scale: 1.02, lookAhead: 36 };
      case "ak47":    return { scale: 0.88, lookAhead: 68 };
      case "m4":      return { scale: 0.86, lookAhead: 74 };
      case "bazooka": return { scale: 0.74, lookAhead: 112 };
      case "awp":     return { scale: 0.58, lookAhead: 175 };
      default:        return { scale: 0.96, lookAhead: 36 };
    }
  }

  getPlayerScreenPos(player) {
    return {
      x: this.width / 2 + (player.x - this.camX) * this.camScale,
      y: this.height / 2 + (player.y - this.camY) * this.camScale,
    };
  }

  renderBackground() {
    const ctx = this.ctx;
    this.time += 0.016;
    this.bgPan += 0.008;
    const cx = 1300 + Math.cos(this.bgPan) * 320;
    const cy = 1300 + Math.sin(this.bgPan * 0.8) * 260;
    this.camX = cx;
    this.camY = cy;
    ctx.save();
    ctx.fillStyle = this._isWinter() ? "#b8d5e8" : "#4b8c3f";
    ctx.fillRect(0, 0, this.width, this.height);
    if (this.map) {
      ctx.translate(this.width / 2 - this.camX, this.height / 2 - this.camY);
      this._drawTerrain(ctx);
      this._drawWalls(ctx);
      this._drawDecor(ctx);
      this._drawTrees(ctx, null);
    }
    ctx.restore();
    if (this._isWinter() && this.snowfall) this._drawSnowfall(ctx);
  }

  render(state, myId, spectateId) {
    const ctx = this.ctx;
    if (!state || !this.map) {
      this.renderBackground();
      return;
    }

    // Smooth client-side interpolation for 15 Hz snapshots -> silky 60 FPS!
    const drawPlayers = state.players.map((p) => {
      let ip = this.interp[p.id];
      if (!ip || Math.hypot(p.x - ip.x, p.y - ip.y) > 220) {
        ip = { x: p.x, y: p.y, angle: p.angle };
        this.interp[p.id] = ip;
      } else {
        const k = p.id === myId ? 0.42 : 0.3;
        ip.x += (p.x - ip.x) * k;
        ip.y += (p.y - ip.y) * k;
        let da = ((p.angle - ip.angle + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (da < -Math.PI) da += Math.PI * 2;
        ip.angle += da * 0.45;
      }
      return { ...p, x: ip.x, y: ip.y, angle: ip.angle };
    });

    const focusPlayer =
      drawPlayers.find((p) => p.id === (spectateId || myId) && p.alive) ||
      drawPlayers.find((p) => p.id === myId) ||
      drawPlayers.find((p) => p.alive) ||
      drawPlayers[0];

    // Smooth dynamic zoom based on equipped firearm!
    const mobileFactor = this.height < 520 ? 0.82 : 1.0;
    const zInfo = focusPlayer && focusPlayer.alive
      ? this._getWeaponZoom(focusPlayer.weapon)
      : { scale: 0.88, lookAhead: 0 };
    const targetScale = zInfo.scale * mobileFactor;
    this.camScale += (targetScale - this.camScale) * 0.085;

    if (focusPlayer) {
      // Subtle look-ahead downrange for longer-range weapons (AR / RPG / Sniper)
      const la = focusPlayer.alive ? zInfo.lookAhead : 0;
      const targetX = focusPlayer.x + Math.cos(focusPlayer.angle) * la;
      const targetY = focusPlayer.y + Math.sin(focusPlayer.angle) * la;
      this.camX += (targetX - this.camX) * 0.16;
      this.camY += (targetY - this.camY) * 0.16;
    }

    const sx = (Math.random() - 0.5) * this.shake * 2;
    const sy = (Math.random() - 0.5) * this.shake * 2;

    ctx.save();
    ctx.fillStyle = this._isWinter() ? "#b5d2e6" : "#316328";
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.translate(this.width / 2 + sx, this.height / 2 + sy);
    ctx.scale(this.camScale, this.camScale);
    ctx.translate(-this.camX, -this.camY);

    this._drawTerrain(ctx);
    this._drawFires(ctx, state.fires);
    this._drawLoot(ctx, state.loot || []);
    this._drawProps(ctx, state.props || []);
    this._drawWalls(ctx);
    this._drawDecor(ctx);

    // Dead bodies drawn first so living players walk over them
    drawPlayers.filter((p) => !p.alive).forEach((p) => this._drawPlayer(ctx, p, p.id === myId));
    // Living players sorted by Y for natural depth overlap
    drawPlayers
      .filter((p) => p.alive)
      .sort((a, b) => a.y - b.y)
      .forEach((p) => this._drawPlayer(ctx, p, p.id === myId));

    this._drawProjectiles(ctx, state.projectiles);
    this._drawBullets(ctx, state.bullets);
    this._drawMuzzles(ctx);
    this._drawParticles(ctx);
    this._drawTrees(ctx, focusPlayer);
    this._drawZone(ctx, state.zone);
    this._drawFloaters(ctx);

    // Speech bubbles drawn above trees & everything so meme dialogues stay crisp!
    drawPlayers.forEach((p) => {
      if (p.bubble) this._drawSpeechBubble(ctx, p);
    });

    ctx.restore();

    // Ambient snowfall overlay on Winter map (togglable in Settings!)
    if (this._isWinter() && this.snowfall) {
      this._drawSnowfall(ctx);
    }

    // Screen-space diegetic indicators
    const me = drawPlayers.find((p) => p.id === myId);
    if (me && me.alive) {
      this._drawEnemyMarkers(ctx, me, drawPlayers);
    }
    this._drawMinimap(ctx, state, myId);
  }

  _drawTerrain(ctx) {
    const W = this.map.width;
    const H = this.map.height;
    const winter = this._isWinter();
    // Base lush Kerala grass OR crisp snowy winter ground
    ctx.fillStyle = winter ? "#eaf5fc" : "#5aa049";
    ctx.fillRect(0, 0, W, H);

    // Subtle checkerboard grid for clear motion feel
    ctx.fillStyle = winter ? "rgba(130, 175, 210, 0.14)" : "rgba(255,255,255,0.035)";
    const tile = 130;
    for (let x = 0; x < W; x += tile) {
      for (let y = 0; y < H; y += tile) {
        if (((x + y) / tile) % 2 === 0) ctx.fillRect(x, y, tile, tile);
      }
    }

    // Terrain zones (laterite roads, courtyard tiles, sand, asphalt, ponds, snow/ice)
    for (const z of this.map.zones) {
      if (z.type === "road" || z.type === "snow_road") {
        ctx.fillStyle = z.type === "snow_road" ? "#c9dce8" : "#c98f5b";
        ctx.fillRect(z.x, z.y, z.w, z.h);
        ctx.strokeStyle = z.type === "snow_road" ? "#8eb1c9" : "#9c6638";
        ctx.lineWidth = 5;
        ctx.strokeRect(z.x, z.y, z.w, z.h);
        ctx.save();
        ctx.strokeStyle = z.type === "snow_road" ? "rgba(255,255,255,0.55)" : "rgba(255, 240, 200, 0.35)";
        ctx.lineWidth = 4;
        ctx.setLineDash([28, 22]);
        ctx.beginPath();
        if (z.w > z.h) {
          ctx.moveTo(z.x, z.y + z.h / 2);
          ctx.lineTo(z.x + z.w, z.y + z.h / 2);
        } else {
          ctx.moveTo(z.x + z.w / 2, z.y);
          ctx.lineTo(z.x + z.w / 2, z.y + z.h);
        }
        ctx.stroke();
        ctx.restore();
      } else if (z.type === "tile" || z.type === "ice_tile") {
        ctx.fillStyle = z.type === "ice_tile" ? "#d9ecf7" : "#e3d6b8";
        ctx.fillRect(z.x, z.y, z.w, z.h);
        ctx.strokeStyle = z.type === "ice_tile" ? "#9cc3dc" : "#b8a682";
        ctx.lineWidth = 2;
        for (let tx = z.x; tx <= z.x + z.w; tx += 45) {
          ctx.beginPath(); ctx.moveTo(tx, z.y); ctx.lineTo(tx, z.y + z.h); ctx.stroke();
        }
        for (let ty = z.y; ty <= z.y + z.h; ty += 45) {
          ctx.beginPath(); ctx.moveTo(z.x, ty); ctx.lineTo(z.x + z.w, ty); ctx.stroke();
        }
        ctx.strokeStyle = z.type === "ice_tile" ? "#5d93b5" : "#7a6a4d";
        ctx.lineWidth = 4;
        ctx.strokeRect(z.x, z.y, z.w, z.h);
      } else if (z.type === "ice") {
        ctx.fillStyle = "#8fd0f2";
        ctx.fillRect(z.x, z.y, z.w, z.h);
        ctx.strokeStyle = "rgba(255,255,255,0.65)";
        ctx.lineWidth = 2;
        for (let i = 0; i < 6; i++) {
          const rx = z.x + 30 + (i * 75) % (z.w - 40);
          const ry = z.y + 30 + (i * 55) % (z.h - 40);
          ctx.beginPath(); ctx.moveTo(rx - 18, ry - 12); ctx.lineTo(rx + 22, ry + 14); ctx.stroke();
        }
        ctx.strokeStyle = "#3a87b8";
        ctx.lineWidth = 5;
        ctx.strokeRect(z.x, z.y, z.w, z.h);
      } else if (z.type === "sand") {
        ctx.fillStyle = "#e7c98e";
        ctx.fillRect(z.x, z.y, z.w, z.h);
        ctx.strokeStyle = "#b9985a";
        ctx.lineWidth = 4;
        ctx.strokeRect(z.x, z.y, z.w, z.h);
      } else if (z.type === "asphalt") {
        ctx.fillStyle = "#52585e";
        ctx.fillRect(z.x, z.y, z.w, z.h);
        ctx.strokeStyle = "#ffd166";
        ctx.lineWidth = 4;
        ctx.strokeRect(z.x + 8, z.y + 8, z.w - 16, z.h - 16);
      } else if (z.type === "water") {
        ctx.fillStyle = "#2b90c9";
        ctx.fillRect(z.x, z.y, z.w, z.h);
        // Shimmering ripples
        ctx.strokeStyle = "rgba(255,255,255,0.28)";
        ctx.lineWidth = 2;
        for (let r = 0; r < 3; r++) {
          const rx = z.x + 40 + r * 52;
          const ry = z.y + 42 + Math.sin(this.time * 2 + r) * 8 + r * 35;
          ctx.beginPath();
          ctx.ellipse(rx, ry, 22, 7, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.strokeStyle = "#b9985a";
        ctx.lineWidth = 6;
        ctx.strokeRect(z.x, z.y, z.w, z.h);
      }

      if (z.label) {
        ctx.save();
        ctx.fillStyle = "rgba(27,24,21,0.34)";
        ctx.font = "900 20px 'Trebuchet MS', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(z.label, z.x + z.w / 2, z.y + 30);
        ctx.restore();
      }
    }
  }

  _drawWalls(ctx) {
    for (const w of this.map.walls) {
      if (w.kind === "water") continue;
      // Drop shadow
      ctx.fillStyle = "rgba(0,0,0,0.24)";
      ctx.fillRect(w.x + 7, w.y + 9, w.w, w.h);

      if (w.kind === "border") {
        ctx.fillStyle = "#2f3d28";
      } else if (w.kind === "house") {
        ctx.fillStyle = w.roofColor || "#e8d5b5";
      } else if (w.kind === "temple") {
        ctx.fillStyle = "#f2dec0";
      } else if (w.kind === "wood") {
        ctx.fillStyle = "#9c5f2d";
      } else if (w.kind === "sandbag") {
        ctx.fillStyle = "#c9b385";
      } else if (w.kind === "snowwall") {
        ctx.fillStyle = "#f4faff";
      } else if (w.kind === "metal") {
        ctx.fillStyle = "#5c7080";
      } else if (w.kind === "bus") {
        ctx.fillStyle = "#d92b2b";
      } else if (w.kind === "monument") {
        ctx.fillStyle = "#c2b8a3";
      } else {
        ctx.fillStyle = this._isWinter() ? "#b4c9d6" : "#b96f4d";
      }

      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeStyle = "#1b1815";
      ctx.lineWidth = 3;
      ctx.strokeRect(w.x, w.y, w.w, w.h);

      if (this._isWinter() && w.kind !== "border" && w.kind !== "bus") {
        // Fresh snow cap along top edge of every building/wall
        ctx.fillStyle = "rgba(255,255,255,0.8)";
        ctx.fillRect(w.x + 2, w.y + 2, w.w - 4, Math.min(8, w.h * 0.32));
      }

      if (w.kind === "bus") {
        ctx.fillStyle = "#f7e7b4";
        ctx.fillRect(w.x + 6, w.y + 8, w.w - 12, 16);
        ctx.fillStyle = "#1b1815";
        ctx.font = "900 13px 'Trebuchet MS', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(w.label || "KSRTC", w.x + w.w / 2, w.y + 21);
      } else if (w.kind === "monument") {
        ctx.fillStyle = "#f1c40f";
        ctx.beginPath();
        ctx.arc(w.x + w.w / 2, w.y + w.h / 2, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#1b1815";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = "#1b1815";
        ctx.font = "900 13px 'Trebuchet MS', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("KAVALA", w.x + w.w / 2, w.y + w.h / 2 + 5);
      } else if (w.kind === "sandbag") {
        ctx.strokeStyle = "rgba(0,0,0,0.28)";
        ctx.lineWidth = 2;
        if (w.w > w.h) {
          for (let x = w.x + 25; x < w.x + w.w; x += 25) {
            ctx.beginPath(); ctx.moveTo(x, w.y); ctx.lineTo(x, w.y + w.h); ctx.stroke();
          }
        } else {
          for (let y = w.y + 25; y < w.y + w.h; y += 25) {
            ctx.beginPath(); ctx.moveTo(w.x, y); ctx.lineTo(w.x + w.w, y); ctx.stroke();
          }
        }
      }
    }
  }

  _drawProps(ctx, props) {
    for (const pr of props) {
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath(); ctx.arc(4, 6, pr.r, 0, Math.PI * 2); ctx.fill();

      if (pr.kind === "barrel") {
        ctx.fillStyle = this._isWinter() ? "#c0392b" : "#e63946";
        ctx.beginPath(); ctx.arc(0, 0, pr.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#1b1815"; ctx.lineWidth = 3; ctx.stroke();
        ctx.fillStyle = this._isWinter() ? "#e8f6ff" : "#ffd166";
        ctx.beginPath(); ctx.arc(0, 0, pr.r * 0.48, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#1b1815";
        ctx.font = "900 13px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("!", 0, 1);
      } else if (this._isWinter()) {
        // Festive wrapped Christmas Gift Box crate!
        const s = pr.r * 1.8;
        const alt = pr.id % 2 === 0;
        ctx.fillStyle = alt ? "#d92b2b" : "#27ae60";
        ctx.fillRect(-s / 2, -s / 2, s, s);
        ctx.fillStyle = "#ffd166";
        ctx.fillRect(-4, -s / 2, 8, s);
        ctx.fillRect(-s / 2, -4, s, 8);
        ctx.strokeStyle = "#1b1815"; ctx.lineWidth = 3;
        ctx.strokeRect(-s / 2, -s / 2, s, s);
      } else {
        const s = pr.r * 1.8;
        ctx.fillStyle = "#c07d3a";
        ctx.fillRect(-s / 2, -s / 2, s, s);
        ctx.strokeStyle = "#1b1815"; ctx.lineWidth = 3;
        ctx.strokeRect(-s / 2, -s / 2, s, s);
        ctx.beginPath();
        ctx.moveTo(-s / 2, -s / 2); ctx.lineTo(s / 2, s / 2);
        ctx.moveTo(s / 2, -s / 2); ctx.lineTo(-s / 2, s / 2);
        ctx.strokeStyle = "#7a4a1c"; ctx.lineWidth = 2.5; ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawLoot(ctx, loot) {
    for (const item of loot) {
      const bob = Math.sin(this.time * 4 + item.id) * 3;
      ctx.save();
      ctx.translate(item.x, item.y + bob);

      const glowColor =
        item.kind === "weapon" ? "rgba(255, 209, 102, 0.45)" :
        item.kind === "armor" ? "rgba(52, 152, 219, 0.48)" :
        item.kind === "medkit" || item.kind === "chaya" ? "rgba(46, 204, 113, 0.48)" :
        "rgba(230, 57, 70, 0.45)";

      ctx.fillStyle = glowColor;
      ctx.beginPath(); ctx.arc(0, 0, 21, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(27,24,21,0.55)";
      ctx.lineWidth = 2;
      ctx.stroke();

      const img = this.sprites.getWeapon(item.itemId);
      if (img && img.complete && img.naturalWidth > 0) {
        const w = item.kind === "weapon" ? 40 : 28;
        const h = item.kind === "weapon" ? 20 : 28;
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
      }

      if (item.kind === "weapon") {
        ctx.fillStyle = "#1b1815";
        ctx.font = "900 9px 'Trebuchet MS', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(item.itemId.toUpperCase(), 0, 25);
      }
      ctx.restore();
    }
  }

  _drawFires(ctx, fires) {
    for (const f of fires) {
      ctx.save();
      ctx.translate(f.x, f.y);
      const alpha = Math.min(1, f.life * 2.4);
      const pulse = 1 + Math.sin(this.time * 12 + f.id) * 0.05;
      const r = f.r * pulse;
      const isNitro = f.kind === "nitrogen";

      const grad = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
      if (isNitro) {
        grad.addColorStop(0, `rgba(235, 250, 255, ${0.88 * alpha})`);
        grad.addColorStop(0.5, `rgba(72, 185, 255, ${0.72 * alpha})`);
        grad.addColorStop(1, `rgba(20, 110, 210, 0)`);
      } else {
        grad.addColorStop(0, `rgba(255, 240, 120, ${0.82 * alpha})`);
        grad.addColorStop(0.5, `rgba(255, 115, 20, ${0.72 * alpha})`);
        grad.addColorStop(1, `rgba(200, 30, 10, 0)`);
      }
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();

      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + this.time * (isNitro ? 1.1 : 2);
        const rr = r * 0.55 * (0.5 + 0.5 * Math.sin(this.time * (isNitro ? 5 : 9) + i * 2.1));
        ctx.fillStyle = isNitro
          ? (i % 2 === 0 ? `rgba(230,248,255,${alpha})` : `rgba(80,195,255,${alpha})`)
          : (i % 2 === 0 ? `rgba(255,209,102,${alpha})` : `rgba(255,80,30,${alpha})`);
        ctx.beginPath();
        ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr, 9 + Math.sin(this.time * 14 + i) * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawPlayer(ctx, p, isMe) {
    const ch = this.charMap[p.charId] || { shirtColor: "#e74c3c", munduColor: "#fdf6e3", accentColor: "#f1c40f" };
    const expr = p.alive ? (p.expr || "idle") : "dead";
    const crouchScale = p.crouch ? 0.88 : 1.0;
    const walkBob = p.alive && p.moving ? Math.sin(this.time * 14 + p.x * 0.05) * 3 : 0;

    ctx.save();
    ctx.translate(p.x, p.y);

    if (!p.alive) {
      ctx.globalAlpha = 0.72;
      ctx.rotate(-0.45);
    }

    // Shadow
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(0, 14, 20 * crouchScale, 11 * crouchScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // AWP sniper laser sight line!
    if (p.alive && p.weapon === "awp") {
      ctx.save();
      ctx.rotate(p.angle);
      ctx.strokeStyle = isMe ? "rgba(255, 60, 60, 0.55)" : "rgba(255, 40, 40, 0.35)";
      ctx.lineWidth = isMe ? 2 : 1.5;
      ctx.setLineDash([12, 8]);
      ctx.beginPath(); ctx.moveTo(28, 0); ctx.lineTo(1150, 0); ctx.stroke();
      ctx.restore();
    }

    // Healing aura ring
    if (p.alive && p.healing) {
      ctx.strokeStyle = "#2ecc71";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 32, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.healProg);
      ctx.stroke();
    }

    // Reloading ring
    if (p.alive && p.reloading && isMe) {
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 33, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.reloadProg);
      ctx.stroke();
    }

    // Body (colorful shirt + Kerala mundu base)
    ctx.save();
    ctx.translate(0, walkBob);
    ctx.fillStyle = ch.munduColor || "#fdf6e3";
    ctx.beginPath(); ctx.arc(0, 7, 17 * crouchScale, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#1b1815"; ctx.lineWidth = 2.8; ctx.stroke();

    ctx.fillStyle = ch.shirtColor || "#e74c3c";
    ctx.beginPath(); ctx.ellipse(0, 3, 18 * crouchScale, 14 * crouchScale, 0, 0, Math.PI * 2); ctx.fill();
    ctx.stroke();

    // Visible blue Armor vest strap if player has armor!
    if (p.armor > 1) {
      ctx.fillStyle = "#3498db";
      ctx.fillRect(-12 * crouchScale, -2, 24 * crouchScale, 10);
      ctx.strokeStyle = "#1b1815"; ctx.lineWidth = 1.8;
      ctx.strokeRect(-12 * crouchScale, -2, 24 * crouchScale, 10);
    }

    // Held weapon sprite rotating toward aim angle
    if (p.alive) {
      ctx.save();
      ctx.rotate(p.angle);
      const flipY = Math.cos(p.angle) < 0 ? -1 : 1;
      const wImg = this.sprites.getWeapon(p.weapon);
      if (wImg && wImg.complete && wImg.naturalWidth > 0) {
        const len = p.weapon === "awp" || p.weapon === "bazooka" ? 56 : p.weapon === "pistol" ? 30 : 44;
        const h = len * 0.38;
        ctx.scale(1, flipY);
        ctx.drawImage(wImg, 12, -h / 2, len, h);
      }
      ctx.restore();
    }

    // Melee Vettukathi slash arc!
    if (p.alive && p.meleeAnim > 0) {
      ctx.save();
      ctx.rotate(p.angle);
      const a = 1 - p.meleeAnim / 0.24;
      ctx.strokeStyle = `rgba(255, 255, 255, ${1 - a})`;
      ctx.lineWidth = 12 * (1 - a * 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, 56, -0.85, 0.85);
      ctx.stroke();
      const mImg = this.sprites.getWeapon("melee");
      if (mImg && mImg.complete) {
        ctx.rotate(-0.75 + a * 1.6);
        ctx.drawImage(mImg, 22, -12, 42, 22);
      }
      ctx.restore();
    }

    // ===== BIG DYNAMIC MEME FACE HEAD (Main Highlight!) =====
    const headR = p.crouch ? 21 : 24;
    const headShakeX = p.hitFlash ? (Math.random() - 0.5) * 6 : 0;
    const headShakeY = expr === "shoot" ? (Math.random() - 0.5) * 2.5 : 0;
    const headTilt =
      expr === "hit" ? 0.18 :
      expr === "kill" ? -0.1 :
      expr === "taunt" ? Math.sin(this.time * 18) * 0.14 :
      0;

    ctx.save();
    ctx.translate(headShakeX, -11 + headShakeY);
    ctx.rotate(headTilt);

    // Highlight ring for local player
    if (isMe && p.alive) {
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(0, 0, headR + 4, 0, Math.PI * 2); ctx.stroke();
    }

    // Face circle clip
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, headR, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = "#f5ecd7";
    ctx.fillRect(-headR, -headR, headR * 2, headR * 2);

    const faceImg = this.sprites.getFace(p.charId, expr);
    if (faceImg) {
      if (expr === "dead") ctx.filter = "grayscale(1) contrast(1.15)";
      ctx.drawImage(faceImg, -headR, -headR, headR * 2, headR * 2);
      ctx.filter = "none";
    } else {
      // Crisp procedural comic face fallback if folder has no image yet
      ctx.fillStyle = "#e0a96d";
      ctx.beginPath(); ctx.arc(0, 0, headR * 0.86, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#1b1815";
      ctx.beginPath(); ctx.arc(-7, -4, 3, 0, Math.PI * 2); ctx.arc(7, -4, 3, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 4, 9, 0.2, Math.PI - 0.2); ctx.stroke();
    }

    // Red flash overlay on hit / icy blue tint when frozen by Liquid Nitrogen
    if (p.hitFlash) {
      ctx.fillStyle = "rgba(255, 45, 45, 0.42)";
      ctx.fillRect(-headR, -headR, headR * 2, headR * 2);
    } else if (p.frozen) {
      ctx.fillStyle = "rgba(80, 195, 255, 0.34)";
      ctx.fillRect(-headR, -headR, headR * 2, headR * 2);
    }
    ctx.restore();

    // Thick comic outline around head
    ctx.strokeStyle = p.frozen ? "#38bdf8" : (p.onFire ? "#ff6b00" : "#1b1815");
    ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.arc(0, 0, headR, 0, Math.PI * 2); ctx.stroke();

    // Festive Santa Hat on Winter map (can be disabled in Settings!)
    if (this._isWinter() && this.santaHats) {
      ctx.save();
      ctx.translate(0, -headR + 3);
      ctx.rotate(-0.12);
      ctx.fillStyle = "#d92b2b";
      ctx.strokeStyle = "#1b1815";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-headR * 0.85, 2);
      ctx.quadraticCurveTo(0, -24, headR * 0.95, -6);
      ctx.lineTo(headR * 0.72, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // White fluffy trim
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(-headR * 0.92, -3, headR * 1.84, 9, 5);
      ctx.fill();
      ctx.stroke();
      // Bouncy pom-pom
      ctx.beginPath();
      ctx.arc(headR * 0.95, -6 + Math.sin(this.time * 8 + p.x * 0.03) * 1.5, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Dynamic Expression Overlays!
    if (expr === "dead") {
      ctx.strokeStyle = "#e63946";
      ctx.lineWidth = 4;
      [-7, 7].forEach((ex) => {
        ctx.beginPath();
        ctx.moveTo(ex - 5, -9); ctx.lineTo(ex + 5, 1);
        ctx.moveTo(ex + 5, -9); ctx.lineTo(ex - 5, 1);
        ctx.stroke();
      });
    } else if (expr === "kill") {
      // Thug-life / mass sunglasses!
      ctx.fillStyle = "#111";
      ctx.fillRect(-15, -9, 13, 8);
      ctx.fillRect(2, -9, 13, 8);
      ctx.fillRect(-2, -7, 4, 3);
      ctx.fillStyle = "#fff";
      ctx.fillRect(-12, -8, 3, 5);
      ctx.fillRect(5, -8, 3, 5);
    } else if (expr === "lowhp" || expr === "hit") {
      // Panic sweat drop
      ctx.fillStyle = "#4cc9f0";
      ctx.beginPath();
      ctx.moveTo(headR - 4, -12);
      ctx.quadraticCurveTo(headR + 3, -3, headR - 4, 1);
      ctx.quadraticCurveTo(headR - 11, -3, headR - 4, -12);
      ctx.fill();
      ctx.strokeStyle = "#1b1815"; ctx.lineWidth = 1.5; ctx.stroke();
    } else if (expr === "heal") {
      // Happy green sparkle pluses
      ctx.fillStyle = "#2ecc71";
      ctx.font = "900 15px sans-serif";
      ctx.fillText("+", -headR - 2, -headR + 10);
      ctx.fillText("+", headR - 8, -headR + 4);
    }

    // Fire aura if burning from Molotov!
    if (p.alive && p.onFire) {
      ctx.fillStyle = "rgba(255, 120, 0, 0.7)";
      ctx.beginPath();
      ctx.arc((Math.random() - 0.5) * 14, -headR, 8 + Math.random() * 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore(); // end head

    // Nameplate & mini HP/Armor bar
    if (p.alive) {
      ctx.fillStyle = "rgba(27,24,21,0.78)";
      const nw = Math.max(46, p.name.length * 6.8 + 10);
      ctx.fillRect(-nw / 2, -52, nw, 15);
      ctx.fillStyle = isMe ? "#ffd166" : "#ffffff";
      ctx.font = "900 10px 'Trebuchet MS', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(p.name, 0, -41);

      if (!isMe) {
        const bw = 42;
        ctx.fillStyle = "#1b1815";
        ctx.fillRect(-bw / 2 - 1, 25, bw + 2, 6);
        ctx.fillStyle = p.hp > 40 ? "#2ecc71" : "#ff4d4d";
        ctx.fillRect(-bw / 2, 26, bw * Math.max(0, p.hp / 100), 4);
        if (p.armor > 1) {
          ctx.fillStyle = "#3498db";
          ctx.fillRect(-bw / 2, 23, bw * Math.min(1, p.armor / 100), 2.5);
        }
      }
    }

    ctx.restore(); // walkBob
    ctx.restore(); // player transform
  }

  _drawSpeechBubble(ctx, p) {
    const text = p.bubble;
    if (!text) return;
    ctx.save();
    ctx.font = "900 12px 'Trebuchet MS', sans-serif";
    const tw = ctx.measureText(text).width;
    const bw = Math.min(240, tw + 20);
    const bh = 26;
    const bx = p.x - bw / 2;
    const by = p.y - 88;

    ctx.fillStyle = "#fff8e7";
    ctx.strokeStyle = "#1b1815";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 10);
    ctx.fill();
    ctx.stroke();

    // Pointer triangle
    ctx.beginPath();
    ctx.moveTo(p.x - 6, by + bh);
    ctx.lineTo(p.x + 6, by + bh);
    ctx.lineTo(p.x, by + bh + 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#1b1815";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, p.x, by + bh / 2 + 1, bw - 12);
    ctx.restore();
  }

  _drawBullets(ctx, bullets) {
    for (const b of bullets) {
      if (b.exp) {
        // Bazooka RPG rocket!
        const ang = Math.atan2(b.y - b.py, b.x - b.px);
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = "#ff7f00";
        ctx.beginPath(); ctx.arc(-12, 0, 5 + Math.random() * 3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#4f6d3a";
        ctx.fillRect(-10, -4.5, 20, 9);
        ctx.strokeStyle = "#1b1815"; ctx.lineWidth = 2; ctx.strokeRect(-10, -4.5, 20, 9);
        ctx.fillStyle = "#e63946";
        ctx.beginPath(); ctx.moveTo(10, -4.5); ctx.lineTo(18, 0); ctx.lineTo(10, 4.5); ctx.closePath(); ctx.fill();
        ctx.restore();
      } else {
        ctx.save();
        ctx.strokeStyle = b.c || "#ffd166";
        ctx.lineWidth = 3.2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(b.px, b.py);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  _drawProjectiles(ctx, projs) {
    for (const pr of projs) {
      ctx.save();
      ctx.translate(pr.x, pr.y);
      const frac = Math.max(0, pr.fuse / Math.max(0.01, pr.maxFuse));
      if (pr.kind === "grenade") {
        // Pulsing danger blast ring warning!
        ctx.strokeStyle = `rgba(255, 60, 60, ${0.4 + 0.4 * Math.sin(this.time * 24)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(0, 0, 145 * (1 - frac * 0.5), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.rotate(this.time * 9);
      const img = this.sprites.getWeapon(pr.kind);
      if (img && img.complete) {
        ctx.drawImage(img, -14, -14, 28, 28);
      } else {
        ctx.fillStyle = pr.kind === "grenade" ? "#4f6d3a" : "#e67e22";
        ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawMuzzles(ctx) {
    for (const m of this.muzzles) {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      const a = m.life / m.maxLife;
      ctx.fillStyle = `rgba(255, 225, 100, ${a})`;
      ctx.beginPath();
      ctx.ellipse(8, 0, (m.weapon === "awp" || m.weapon === "shotgun" ? 20 : 12) * a, 7 * a, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawParticles(ctx) {
    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      if (p.kind === "ring") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 6 * a;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * a), 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawDecor(ctx) {
    const decor = this.map && this.map.decor;
    if (!decor || !decor.length) return;
    const blinkColors = ["#ff4d4d", "#ffd166", "#2ecc71", "#38bdf8", "#f472b6"];

    for (const d of decor) {
      if (d.kind === "xmastree") {
        ctx.save();
        ctx.translate(d.x, d.y);
        // Shadow
        ctx.fillStyle = "rgba(0,0,0,0.2)";
        ctx.beginPath(); ctx.ellipse(10, 14, 72, 58, 0, 0, Math.PI * 2); ctx.fill();
        // Multi-layer festive pine tree
        for (const [rad, col] of [[68, "#145a32"], [52, "#1e8449"], [36, "#27ae60"], [20, "#2ecc71"]]) {
          ctx.fillStyle = col;
          ctx.strokeStyle = "#0e3d22";
          ctx.lineWidth = 3;
          ctx.beginPath();
          for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2;
            const r = i % 2 === 0 ? rad : rad * 0.72;
            const px = Math.cos(a) * r;
            const py = Math.sin(a) * r;
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        // Blinking Christmas ornaments!
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const r = i % 2 === 0 ? 44 : 28;
          const pulse = 0.65 + 0.35 * Math.sin(this.time * 5 + i);
          ctx.fillStyle = blinkColors[i % blinkColors.length];
          ctx.globalAlpha = pulse;
          ctx.beginPath(); ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 5.5, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
        // Glowing gold star on top
        ctx.fillStyle = "#ffe066";
        ctx.strokeStyle = "#1b1815";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          const r = i % 2 === 0 ? 14 : 6;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (d.kind === "snowman") {
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.beginPath(); ctx.arc(4, 6, 17, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#1b1815";
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        // Red scarf wrap
        ctx.strokeStyle = "#e63946";
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(0, 0, 11, 0.4, Math.PI - 0.4); ctx.stroke();
        // Carrot nose
        ctx.fillStyle = "#ff7f00";
        ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(14, 1); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill();
        // Coal eyes
        ctx.fillStyle = "#1b1815";
        ctx.beginPath(); ctx.arc(-4, -5, 2, 0, Math.PI * 2); ctx.arc(4, -5, 2, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      } else if (d.kind === "candycane") {
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#1b1815";
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = "#e63946";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-6, -5); ctx.lineTo(6, 5); ctx.stroke();
        ctx.restore();
      } else if (d.kind === "lights") {
        ctx.save();
        ctx.strokeStyle = "rgba(30,30,30,0.65)";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(d.x1, d.y1); ctx.lineTo(d.x2, d.y2); ctx.stroke();
        const steps = 10;
        for (let i = 1; i < steps; i++) {
          const t = i / steps;
          const lx = d.x1 + (d.x2 - d.x1) * t;
          const ly = d.y1 + (d.y2 - d.y1) * t;
          const on = Math.sin(this.time * 6 + i * 1.1) > -0.2;
          ctx.fillStyle = blinkColors[i % blinkColors.length];
          ctx.globalAlpha = on ? 1 : 0.3;
          ctx.beginPath(); ctx.arc(lx, ly, on ? 5.5 : 3.5, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  _drawSnowfall(ctx) {
    ctx.save();
    for (const f of this.snowflakes) {
      f.y = (f.y + f.s * 0.016 * 1.8) % 1;
      f.x = (f.x + (f.drift + Math.sin(this.time + f.phase) * 0.012) * 0.016 + 1) % 1;
      ctx.fillStyle = "rgba(255,255,255,0.82)";
      ctx.beginPath();
      ctx.arc(f.x * this.width, f.y * this.height, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawTrees(ctx, focusPlayer) {
    const winter = this._isWinter();
    for (const tr of this.map.trees) {
      const d = focusPlayer ? Math.hypot(focusPlayer.x - tr.x, focusPlayer.y - tr.y) : 999;
      ctx.save();
      ctx.translate(tr.x, tr.y);
      if (d < 86) ctx.globalAlpha = 0.42;

      // Trunk shadow
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.beginPath(); ctx.ellipse(12, 16, 44, 30, 0, 0, Math.PI * 2); ctx.fill();

      // Trunk circle
      ctx.fillStyle = "#8d5b34";
      ctx.beginPath(); ctx.arc(0, 0, tr.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#1b1815"; ctx.lineWidth = 2.5; ctx.stroke();

      const sway = Math.sin(this.time * 1.4 + tr.x * 0.02) * (winter ? 0.03 : 0.06);
      ctx.rotate(sway);

      if (winter) {
        // Snow-dusted pine tree!
        for (const [rad, col] of [[46, "#196f3d"], [33, "#229954"], [18, "#ebf5fb"]]) {
          ctx.fillStyle = col;
          ctx.strokeStyle = "#14422a";
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2;
            const rr = i % 2 === 0 ? rad : rad * 0.72;
            if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
            else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      } else {
        // Swaying Kerala coconut palm fronds!
        for (let i = 0; i < 7; i++) {
          ctx.save();
          ctx.rotate((i / 7) * Math.PI * 2);
          ctx.fillStyle = i % 2 === 0 ? "#2e7d32" : "#3fa34d";
          ctx.strokeStyle = "#1b3a1e";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(28, -14, 58, 0);
          ctx.quadraticCurveTo(28, 14, 0, 0);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        // Little coconuts at center
        ctx.fillStyle = "#6d4c2f";
        ctx.beginPath();
        ctx.arc(-5, -4, 5, 0, Math.PI * 2);
        ctx.arc(5, -3, 5, 0, Math.PI * 2);
        ctx.arc(0, 5, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawZone(ctx, z) {
    if (!z) return;
    const W = this.map.width;
    const H = this.map.height;
    // Translucent Monsoon storm outside current safe circle
    ctx.save();
    ctx.fillStyle = "rgba(40, 80, 185, 0.28)";
    ctx.beginPath();
    ctx.rect(-600, -600, W + 1200, H + 1200);
    ctx.arc(z.cx, z.cy, Math.max(0, z.r), 0, Math.PI * 2, true);
    ctx.fill();

    // Current circle edge
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(z.cx, z.cy, Math.max(0, z.r), 0, Math.PI * 2); ctx.stroke();

    // Next safe circle dashed guide
    if (z.tr > 0) {
      ctx.strokeStyle = "rgba(255,255,255,0.68)";
      ctx.lineWidth = 3;
      ctx.setLineDash([16, 12]);
      ctx.beginPath(); ctx.arc(z.tcx, z.tcy, z.tr, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  _drawFloaters(ctx) {
    for (const f of this.floaters) {
      const a = Math.max(0, f.life / f.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = "900 18px 'Trebuchet MS', sans-serif";
      ctx.textAlign = "center";
      ctx.strokeStyle = "#1b1815";
      ctx.lineWidth = 4;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  // ===== NEARBY ENEMY DIRECTIONAL THREAT MARKERS =====
  _drawEnemyMarkers(ctx, me, players) {
    const cx = this.width / 2;
    const cy = this.height / 2;
    const ringR = Math.min(this.width, this.height) * (this.height < 520 ? 0.28 : 0.23);

    for (const p of players) {
      if (p.id === me.id || !p.alive) continue;
      const d = Math.hypot(p.x - me.x, p.y - me.y);
      const maxDetect = p.shotRecent ? 1150 : 720;
      if (d > maxDetect) continue;

      const ang = Math.atan2(p.y - me.y, p.x - me.x);
      const closeness = 1 - Math.min(1, d / maxDetect);
      const alpha = 0.28 + closeness * 0.72;
      const size = 9 + closeness * 9;

      ctx.save();
      ctx.translate(cx + Math.cos(ang) * ringR, cy + Math.sin(ang) * ringR);
      ctx.rotate(ang);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.shotRecent ? "#ff2a2a" : "#ff9f1c";
      ctx.strokeStyle = "#1b1815";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(size, 0);
      ctx.lineTo(-size * 0.7, -size * 0.65);
      ctx.lineTo(-size * 0.35, 0);
      ctx.lineTo(-size * 0.7, size * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Tiny distance tag when enemy is close
      if (d < 460) {
        ctx.rotate(-ang);
        ctx.font = "900 10px 'Trebuchet MS', sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "#fff";
        ctx.strokeStyle = "#1b1815";
        ctx.lineWidth = 3;
        const m = `${Math.round(d / 10)}m`;
        ctx.strokeText(m, 0, size + 10);
        ctx.fillText(m, 0, size + 10);
      }
      ctx.restore();
    }
  }

  _drawMinimap(ctx, state, myId) {
    const compact = this.height < 520;
    const size = compact
      ? Math.min(98, Math.max(76, this.height * 0.23))
      : Math.min(156, Math.max(115, this.width * 0.14));
    const pad = compact ? 10 : 14;
    const mx = this.width - size - pad;
    const my = compact ? 50 : 62;
    const scale = size / this.map.width;

    ctx.save();
    ctx.translate(mx, my);
    ctx.fillStyle = "rgba(42, 82, 34, 0.9)";
    ctx.strokeStyle = "#1b1815";
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.roundRect(0, 0, size, size, 12); ctx.fill(); ctx.stroke();

    ctx.save();
    ctx.beginPath(); ctx.roundRect(2, 2, size - 4, size - 4, 10); ctx.clip();

    // Roads & zones
    for (const z of this.map.zones) {
      ctx.fillStyle = z.type === "road" ? "#c98f5b" : z.type === "water" ? "#2b90c9" : "rgba(255,240,200,0.45)";
      ctx.fillRect(z.x * scale, z.y * scale, z.w * scale, z.h * scale);
    }

    // Active molotov fires
    for (const f of state.fires) {
      ctx.fillStyle = "#ff6b00";
      ctx.beginPath(); ctx.arc(f.x * scale, f.y * scale, 3, 0, Math.PI * 2); ctx.fill();
    }

    // Storm ring
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(state.zone.cx * scale, state.zone.cy * scale, Math.max(0, state.zone.r * scale), 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(state.zone.tcx * scale, state.zone.tcy * scale, Math.max(0, state.zone.tr * scale), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Nearby / shooting enemies as red blips on minimap
    const me = state.players.find((p) => p.id === myId);
    for (const p of state.players) {
      if (!p.alive) continue;
      if (p.id === myId) {
        ctx.fillStyle = "#ffd166";
        ctx.strokeStyle = "#1b1815";
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(p.x * scale, p.y * scale, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else if (p.shotRecent || (me && Math.hypot(p.x - me.x, p.y - me.y) < 520)) {
        ctx.fillStyle = "#ff3b3b";
        ctx.beginPath(); ctx.arc(p.x * scale, p.y * scale, p.shotRecent ? 3.5 : 2.6, 0, Math.PI * 2); ctx.fill();
      }
    }

    ctx.restore();
    ctx.restore();
  }
}

window.GameRenderer = GameRenderer;
