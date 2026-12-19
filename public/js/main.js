// Main client controller for Mallu Battlegrounds (MBG)
(async function () {
  const $ = (id) => document.getElementById(id);

  const canvas = $("gameCanvas");
  const net = new NetClient();
  const sfx = new SoundEngine();
  const sprites = new SpriteBank();
  const renderer = new GameRenderer(canvas, sprites);

  let config = null;
  let characters = [];
  let myId = null;
  let myName = localStorage.getItem("mbg_name") || "";
  let myCharId = localStorage.getItem("mbg_char") || "";
  let myReady = false;
  let currentScreen = "name"; // "name" | "char" | "lobby" | "game" | "results"
  let lobbyState = null;
  let gameState = null;
  let spectateId = null;
  let bannerTimeout = null;
  let hitFlashTimer = 0;

  const input = new InputController(canvas, {
    action: (a, extra) => {
      sfx.unlock();
      if (!myId || !gameState || gameState.phase !== "playing") return;
      net.send({ t: "action", a, ...(extra || {}) });
    },
    scrollSlot: (dir) => {
      if (!myId || !gameState || gameState.phase !== "playing") return;
      const me = gameState.players.find((p) => p.id === myId);
      if (!me || !me.alive) return;
      const valid = [0, 1, 2].filter((i) => me.slots[i]);
      if (valid.length < 2) return;
      const idx = valid.indexOf(me.activeSlot);
      const next = valid[(idx + dir + valid.length) % valid.length];
      net.send({ t: "action", a: "switch_slot", slot: next });
    },
  });

  const mobile = new MobileControls({
    action: (a, extra) => {
      sfx.unlock();
      if (!myId || !gameState || gameState.phase !== "playing") return;
      net.send({ t: "action", a, ...(extra || {}) });
    },
    onInteract: () => sfx.unlock(),
    onToggle: (on) => {
      mobile.setVisible(currentScreen === "game");
      showBanner(on ? "Touch Joysticks ON 🎮" : "Keyboard / Mouse Mode", 1100);
    },
  });

  // ===== SCREEN HELPERS =====
  function showScreen(name) {
    currentScreen = name;
    $("screenName").classList.toggle("active", name === "name");
    $("screenChar").classList.toggle("active", name === "char");
    $("screenLobby").classList.toggle("active", name === "lobby");
    $("screenResults").classList.toggle("active", name === "results");
    $("gameHud").classList.toggle("hidden", name !== "game");
    input.setActive(name === "game");
    mobile.setVisible(name === "game");
    mobile.updateRotatePrompt();
  }

  function showBanner(text, ms = 1500) {
    const el = $("centerBanner");
    el.textContent = text;
    el.classList.remove("hidden");
    clearTimeout(bannerTimeout);
    bannerTimeout = setTimeout(() => el.classList.add("hidden"), ms);
  }

  function getChar(id) {
    return characters.find((c) => c.id === id) || characters[0] || {
      id: "default", name: "Hero", faces: {}, audio: {}, quotes: {}, tagline: "",
    };
  }

  function getCharThumb(charId, expr = "idle") {
    const c = getChar(charId);
    return (c.faces && (c.faces[expr] || c.faces.idle || Object.values(c.faces)[0])) || "";
  }

  // ===== CONFIG & CHARACTER LOADING =====
  async function loadConfig() {
    const res = await fetch("/api/config", { cache: "no-store" });
    config = await res.json();
    renderer.setMap(config.map);
    applyCharacters(config.characters || []);
  }

  async function refreshCharacters() {
    const res = await fetch("/api/characters", { cache: "no-store" });
    const data = await res.json();
    applyCharacters(data.characters || []);
    renderCharGrid();
    updateCharPreview(selectedPreviewExpr);
    if (lobbyState) renderLobby(lobbyState);
  }

  function applyCharacters(list) {
    characters = list;
    sprites.loadCharacters(list);
    sfx.setCharacters(list);
    renderer.setCharacters(list);
    if (!characters.some((c) => c.id === myCharId) && characters.length) {
      myCharId = characters[0].id;
    }
  }

  // ===== SCREEN 1: DISPLAY NAME =====
  $("displayNameInput").value = myName;
  $("displayNameInput").focus();

  function submitName() {
    sfx.unlock();
    if (mobile.isTouchDevice) mobile.enterFullscreenLandscape();
    const raw = $("displayNameInput").value.trim();
    if (!raw) {
      $("displayNameInput").focus();
      $("displayNameInput").placeholder = "Please type a name!";
      return;
    }
    myName = raw.slice(0, 18);
    localStorage.setItem("mbg_name", myName);
    $("charPlayerName").textContent = myName;
    renderCharGrid();
    updateCharPreview("idle");
    showScreen("char");
  }

  $("btnNameNext").addEventListener("click", submitName);
  $("displayNameInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") submitName();
  });

  // ===== SCREEN 2: CHARACTER SELECT =====
  let selectedPreviewExpr = "idle";

  function renderCharGrid() {
    const grid = $("charGrid");
    grid.innerHTML = "";
    characters.forEach((c) => {
      const tile = document.createElement("div");
      tile.className = "char-tile" + (c.id === myCharId ? " selected" : "");
      const thumb = getCharThumb(c.id, "idle");
      const audioEvents = Object.keys(c.audio || {});
      const faceEvents = Object.keys(c.faces || {}).length;
      tile.innerHTML = `
        ${thumb ? `<img src="${thumb}" alt="${c.name}" />` : `<div style="width:92px;height:92px;border-radius:50%;margin:0 auto 6px;background:${c.shirtColor || "#e67e22"};border:3px solid #1b1815;display:flex;align-items:center;justify-content:center;font-size:34px;font-weight:900;">${c.name[0]}</div>`}
        <div class="char-tile-name">${c.name}</div>
        <div class="char-tile-badges">
          ${faceEvents ? `<span class="mini-badge face">${faceEvents} face${faceEvents > 1 ? "s" : ""}</span>` : ""}
          ${audioEvents.length ? `<span class="mini-badge">🔊 ${audioEvents.length} voice${audioEvents.length > 1 ? "s" : ""}</span>` : ""}
        </div>
      `;
      tile.addEventListener("click", () => {
        sfx.unlock();
        myCharId = c.id;
        localStorage.setItem("mbg_char", myCharId);
        renderCharGrid();
        updateCharPreview("taunt", true);
      });
      grid.appendChild(tile);
    });
  }

  function updateCharPreview(expr = "idle", playSound = false) {
    selectedPreviewExpr = expr;
    const c = getChar(myCharId);
    const img = $("previewImg");
    const src = getCharThumb(c.id, expr);
    if (src) {
      img.src = src;
      img.style.display = "block";
    } else {
      img.style.display = "none";
    }
    img.className = "preview-portrait " + expr;

    const overlay = $("previewExprOverlay");
    overlay.textContent = expr === "dead" ? "✖ ✖" : expr === "kill" ? "😎" : expr === "heal" ? "💚" : expr === "hit" ? "💦" : "";

    $("previewName").textContent = c.name;
    $("previewTagline").textContent = c.tagline || "";
    const qs = (c.quotes && c.quotes[expr]) || (c.quotes && c.quotes.taunt) || ["..."];
    $("previewQuote").textContent = `"${qs[Math.floor(Math.random() * qs.length)]}"`;

    const audioKeys = Object.keys(c.audio || {});
    $("previewAudioInfo").textContent = audioKeys.length
      ? `Voices loaded: ${audioKeys.map((k) => k.toUpperCase()).join(", ")}`
      : `No custom MP3 yet in ${c.folderPath || "characters/X"}`;

    document.querySelectorAll(".preview-exprs .chip-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.expr === expr);
    });

    if (playSound) {
      sfx.playCharacterVoice(c.id, expr, 0.9, null, true);
    }
  }

  document.querySelectorAll(".preview-exprs .chip-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      sfx.unlock();
      updateCharPreview(btn.dataset.expr, true);
    });
  });

  $("btnRefreshChars").addEventListener("click", () => refreshCharacters());
  $("btnBackToName").addEventListener("click", () => showScreen("name"));
  $("btnEnterLobby").addEventListener("click", () => {
    sfx.unlock();
    if (mobile.isTouchDevice) mobile.enterFullscreenLandscape();
    net.send({ t: "join", name: myName, charId: myCharId });
    showScreen("lobby");
  });

  // ===== SCREEN 3: LOBBY =====
  function renderLobby(data) {
    lobbyState = data;
    const isHost = !myId || data.hostId === myId;
    $("lobbyHumanCount").textContent = data.humanCount;
    $("lobbyBotCount").textContent = data.botCount;
    $("lobbyTotalCount").textContent = data.humanCount + data.botCount;

    $("targetPlayersSlider").value = data.targetPlayers;
    $("targetPlayersVal").textContent = data.targetPlayers;
    $("targetPlayersSlider").disabled = !isHost;
    $("fillBotsToggle").checked = data.fillBots;
    $("fillBotsToggle").disabled = !isHost;

    $("hostHint").textContent = isHost
      ? "You are the host! Adjust match size & click Start anytime."
      : "Waiting for host to start the match...";
    $("btnStartMatch").disabled = !isHost && data.humanCount > 1;
    $("btnStartMatch").textContent = isHost || data.humanCount <= 1 ? "🔥 START MATCH" : "Waiting for Host...";

    const list = $("lobbyPlayersList");
    list.innerHTML = "";
    data.players.forEach((p) => {
      const card = document.createElement("div");
      card.className = "lobby-player-card";
      const thumb = getCharThumb(p.charId, "idle");
      const ch = getChar(p.charId);
      card.innerHTML = `
        ${thumb ? `<img src="${thumb}" alt="${ch.name}" />` : ""}
        <div style="min-width:0">
          <div class="lp-name">${p.isHost ? "👑 " : ""}${p.name}${p.id === myId ? " (You)" : ""}</div>
          <div class="lp-meta">${ch.name} • <span class="${p.ready ? "lp-ready" : ""}">${p.ready ? "READY" : "Waiting"}</span></div>
        </div>
      `;
      list.appendChild(card);
    });
  }

  $("targetPlayersSlider").addEventListener("input", (e) => {
    $("targetPlayersVal").textContent = e.target.value;
    net.send({ t: "settings", targetPlayers: Number(e.target.value) });
  });
  $("fillBotsToggle").addEventListener("change", (e) => {
    net.send({ t: "settings", fillBots: e.target.checked });
  });
  $("btnLobbyChangeChar").addEventListener("click", () => {
    renderCharGrid();
    updateCharPreview("idle");
    showScreen("char");
  });
  $("btnToggleReady").addEventListener("click", () => {
    myReady = !myReady;
    $("btnToggleReady").classList.toggle("btn-ready", myReady);
    $("btnToggleReady").textContent = myReady ? "READY! ✓" : "Ready ✓";
    net.send({ t: "profile", ready: myReady });
  });
  $("btnStartMatch").addEventListener("click", () => {
    sfx.unlock();
    if (mobile.isTouchDevice) mobile.enterFullscreenLandscape();
    net.send({ t: "start" });
  });

  // ===== HUD BUTTONS =====
  $("btnTouchToggle").addEventListener("click", () => {
    sfx.unlock();
    mobile.setEnabled(!mobile.enabled);
  });
  $("btnFullscreen").addEventListener("click", () => {
    sfx.unlock();
    mobile.toggleFullscreen();
  });
  $("btnMute").addEventListener("click", () => {
    sfx.unlock();
    sfx.setMuted(!sfx.muted);
    $("btnMute").textContent = sfx.muted ? "🔇" : "🔊";
  });
  $("btnHelp").addEventListener("click", () => {
    $("helpPopover").classList.toggle("hidden");
  });
  $("btnLeaveMatch").addEventListener("click", () => {
    if (confirm("Return everyone to the lobby?")) net.send({ t: "to_lobby" });
  });
  $("btnHeal").addEventListener("click", () => net.send({ t: "action", a: "heal" }));
  $("btnGrenade").addEventListener("click", () => net.send({ t: "action", a: "grenade" }));
  $("btnMolotov").addEventListener("click", () => net.send({ t: "action", a: "molotov" }));
  $("btnTaunt").addEventListener("click", () => net.send({ t: "action", a: "taunt" }));
  [0, 1, 2].forEach((s) => {
    $(`slot${s}`).addEventListener("click", () => net.send({ t: "action", a: "switch_slot", slot: s }));
  });

  function cycleSpectate(dir) {
    if (!gameState) return;
    const alive = gameState.players.filter((p) => p.alive);
    if (!alive.length) return;
    const idx = alive.findIndex((p) => p.id === spectateId);
    spectateId = alive[(idx + dir + alive.length) % alive.length].id;
  }
  $("btnSpecPrev").addEventListener("click", () => cycleSpectate(-1));
  $("btnSpecNext").addEventListener("click", () => cycleSpectate(1));
  $("btnSpecLobby").addEventListener("click", () => net.send({ t: "to_lobby" }));
  $("btnResultsLobby").addEventListener("click", () => net.send({ t: "to_lobby" }));

  // ===== NETWORK EVENTS =====
  net.on("_open", () => {
    $("connStatus").textContent = "🟢 Server Connected!";
    $("connStatus").className = "conn-pill ok";
    if (myName && currentScreen === "lobby") {
      net.send({ t: "join", name: myName, charId: myCharId });
    }
  });
  net.on("_close", () => {
    $("connStatus").textContent = "🔴 Reconnecting...";
    $("connStatus").className = "conn-pill err";
  });

  net.on("joined", (msg) => {
    myId = msg.playerId;
    renderLobby(msg.lobby);
  });

  net.on("lobby", (msg) => {
    renderLobby(msg);
    if (msg.phase === "lobby" && (currentScreen === "game" || currentScreen === "results")) {
      gameState = null;
      spectateId = null;
      showScreen("lobby");
    }
  });

  net.on("started", (msg) => {
    if (msg.characters) applyCharacters(msg.characters);
    spectateId = null;
    if (myId && currentScreen !== "name" && currentScreen !== "char") {
      showScreen("game");
      showBanner("GO! FIGHT! 🔥", 1600);
    }
  });

  net.on("state", (incoming) => {
    // Merge true add/remove delta updates for loot & props (cuts bandwidth by ~90%!)
    const prev = gameState || {};
    let loot = incoming.loot !== undefined ? incoming.loot : (prev.loot || []);
    if (incoming.lootDel && incoming.lootDel.length) {
      const del = new Set(incoming.lootDel);
      loot = loot.filter((item) => !del.has(item.id));
    }
    if (incoming.lootAdd && incoming.lootAdd.length) {
      const ids = new Set(loot.map((i) => i.id));
      loot = loot.concat(incoming.lootAdd.filter((i) => !ids.has(i.id)));
    }

    let props = incoming.props !== undefined ? incoming.props : (prev.props || []);
    if (incoming.propsDel && incoming.propsDel.length) {
      const del = new Set(incoming.propsDel);
      props = props.filter((p) => !del.has(p.id));
    }
    if (incoming.propsAdd && incoming.propsAdd.length) {
      const ids = new Set(props.map((p) => p.id));
      props = props.concat(incoming.propsAdd.filter((p) => !ids.has(p.id)));
    }

    const state = {
      ...incoming,
      loot,
      props,
      killFeed: incoming.killFeed !== undefined ? incoming.killFeed : (prev.killFeed || []),
      events: incoming.events || [],
    };
    gameState = state;
    if (myId && currentScreen === "lobby" && state.phase === "playing") {
      showScreen("game");
    }

    // Process transient sound / FX / custom voice events
    const me = state.players.find((p) => p.id === myId);
    const lx = me ? me.x : renderer.camX;
    const ly = me ? me.y : renderer.camY;

    for (const ev of state.events || []) {
      const vol = sfx._atten(ev.x, ev.y, lx, ly, 950);
      if (ev.type === "shoot") {
        renderer.spawnMuzzle(ev.x, ev.y, ev.angle, ev.weapon);
        sfx.playShot(ev.weapon, ev.playerId === myId ? 0.92 : vol * 0.72);
        if (ev.playerId === myId) renderer.addShake(ev.weapon === "awp" || ev.weapon === "bazooka" ? 6 : 2);
      } else if (ev.type === "step") {
        sfx.playStep(ev.surface, ev.crouch, ev.playerId === myId ? 0.78 : vol * 0.42);
      } else if (ev.type === "melee") {
        sfx.playMelee(ev.playerId === myId ? 0.95 : vol * 0.75);
      } else if (ev.type === "reload") {
        if (ev.playerId === myId) sfx.playReload(0.85);
      } else if (ev.type === "explode") {
        renderer.spawnExplosion(ev.x, ev.y, ev.radius);
        sfx.playExplosion(Math.max(0.25, sfx._atten(ev.x, ev.y, lx, ly, 1500)));
      } else if (ev.type === "molotov_break") {
        renderer.spawnSparks(ev.x, ev.y, "#ff7f00", 14);
        sfx.playGlassBreak(Math.max(0.18, sfx._atten(ev.x, ev.y, lx, ly, 1100)));
      } else if (ev.type === "crate_break") {
        renderer.spawnWoodBreak(ev.x, ev.y);
      } else if (ev.type === "spark") {
        renderer.spawnSparks(ev.x, ev.y);
      } else if (ev.type === "hit") {
        renderer.spawnFloater(ev.x, ev.y, `-${ev.amount}`, ev.playerId === myId ? "#ff3b3b" : "#ffd166");
        if (ev.attackerId === myId) sfx.playHitmarker();
        if (ev.playerId === myId) {
          hitFlashTimer = 0.16;
          renderer.addShake(4.5);
        }
      } else if (ev.type === "kill") {
        if (ev.killerId === myId) {
          sfx.playKillChime();
          showBanner("ELIMINATED! 🔥", 1300);
        }
        if (ev.victimId === myId && !spectateId) {
          spectateId = ev.killerId;
        }
      } else if (ev.type === "pickup") {
        if (ev.playerId === myId) sfx.playPickup(ev.kind);
      } else if (ev.type === "healed") {
        if (ev.playerId === myId) sfx.playHealDone();
        renderer.spawnSparks(ev.x, ev.y, "#2ecc71", 10);
      } else if (ev.type === "voice") {
        // Custom characters/X/X_Dead.mp3, X_Kill.mp3, etc.!
        const isMe = ev.playerId === myId;
        const important = ev.event === "dead" || ev.event === "kill" || ev.event === "win";
        const voiceVol = isMe ? 1.0 : important ? Math.max(0.32, sfx._atten(ev.x, ev.y, lx, ly, 1250)) : sfx._atten(ev.x, ev.y, lx, ly, 860);
        sfx.playCharacterVoice(ev.charId, ev.event, voiceVol, ev.playerId, important);
      }
    }

    if (currentScreen === "game") {
      updateHud(state, me);
    }

    if (state.phase === "ended" && currentScreen === "game") {
      renderResults(state);
      showScreen("results");
    }
  });

  // ===== HUD UPDATER =====
  function updateHud(state, me) {
    $("hudAlive").textContent = state.aliveCount;
    $("hudKills").textContent = me ? me.kills : 0;
    const pingEl = $("hudPing");
    if (pingEl) {
      pingEl.textContent = `${net.pingMs || 0}ms`;
      pingEl.style.color = net.pingMs > 180 ? "#e63946" : net.pingMs > 90 ? "#d97706" : "#15803d";
    }
    const zEl = document.querySelector(".zone-pill");
    zEl.classList.toggle("shrinking", state.zone.state === "shrinking");
    $("hudZoneLabel").textContent = state.zone.state === "shrinking" ? "CLOSING" : "ZONE";
    $("hudZoneTimer").textContent = `${Math.ceil(state.zone.timer)}s`;

    // Kill feed
    const kf = $("killFeed");
    kf.innerHTML = state.killFeed
      .slice(-5)
      .map(
        (k) => `<div class="kf-row"><span class="kf-killer">${k.killer}</span><span class="kf-wpn">[${k.weapon}]</span><span class="kf-victim">${k.victim}</span></div>`
      )
      .join("");

    if (!me) return;

    $("hudHpBar").style.width = `${Math.max(0, Math.min(100, me.hp))}%`;
    $("hudHpVal").textContent = Math.ceil(me.hp);
    $("hudArmorBar").style.width = `${Math.max(0, Math.min(100, me.armor))}%`;
    $("hudArmorVal").textContent = Math.ceil(me.armor);
    $("lowHpVignette").classList.toggle("hidden", !(me.alive && me.hp <= 30));

    const wInfo = (config && config.weapons && config.weapons[me.weapon]) || { name: me.weapon };
    $("hudWeaponName").textContent = me.reloading ? "RELOADING..." : wInfo.name;
    $("hudAmmoMag").textContent = me.ammo;
    $("hudAmmoRes").textContent = me.weapon === "pistol" ? "∞" : me.reserve;

    [0, 1, 2].forEach((s) => {
      const el = $(`slot${s}`);
      const wid = me.slots[s];
      el.classList.toggle("active", me.activeSlot === s);
      const img = el.querySelector("img");
      const lbl = el.querySelector(".slot-lbl");
      if (wid) {
        img.src = `/assets/weapons/${wid}.svg`;
        lbl.textContent = wid.toUpperCase();
      } else {
        img.removeAttribute("src");
        lbl.textContent = "EMPTY";
      }
    });

    $("hudHealCount").textContent = me.chaya + me.medkit;
    $("btnHeal").querySelector("img").src = me.medkit > 0 ? "/assets/weapons/medkit.svg" : "/assets/weapons/chaya.svg";
    $("hudGrenadeCount").textContent = me.grenades;
    $("hudMolotovCount").textContent = me.molotovs;

    // Ground weapon swap prompt
    const nearWpn = me.alive && state.loot.find((l) => l.kind === "weapon" && Math.hypot(l.x - me.x, l.y - me.y) < 68 && !me.slots.includes(l.itemId));
    mobile.setSwapVisible(Boolean(nearWpn));
    const pp = $("pickupPrompt");
    if (nearWpn && !mobile.enabled) {
      pp.innerHTML = `Press <kbd>E</kbd> to swap for <strong>${nearWpn.itemId.toUpperCase()}</strong>`;
      pp.classList.remove("hidden");
    } else {
      pp.classList.add("hidden");
    }

    // Spectator overlay
    const specBar = $("spectatorBar");
    if (!me.alive && state.phase === "playing") {
      specBar.classList.remove("hidden");
      const target = state.players.find((p) => p.id === spectateId && p.alive) || state.players.find((p) => p.alive);
      if (target) {
        spectateId = target.id;
        $("specTargetName").textContent = target.name;
      }
    } else {
      specBar.classList.add("hidden");
    }
  }

  function renderResults(state) {
    const winner = state.results[0];
    const isWin = winner && winner.id === myId;
    $("resultsBadge").textContent = isWin ? "CHICKEN DINNER • #1" : "MATCH OVER";
    $("resultsHeadline").textContent = isWin ? "YOU WON! MASS!" : (winner ? `${winner.name} WINS!` : "DRAW!");
    if (winner) {
      const ch = getChar(winner.charId);
      const src = getCharThumb(winner.charId, "win") || getCharThumb(winner.charId, "kill") || getCharThumb(winner.charId, "idle");
      $("winnerImg").src = src;
      $("winnerName").textContent = winner.name;
      const wq = (ch.quotes && ch.quotes.win) || ["Njan champion aanu!"];
      $("winnerQuote").textContent = `"${wq[0]}"`;
    }
    const tbody = $("resultsTableBody");
    tbody.innerHTML = state.results
      .map(
        (r) => `<tr class="${r.id === myId ? "me-row" : ""}">
          <td>#${r.placement}</td>
          <td>${r.name}${r.isBot ? " 🤖" : ""}</td>
          <td>${getChar(r.charId).name}</td>
          <td>${r.kills}</td>
          <td>${r.damage}</td>
        </tr>`
      )
      .join("");
  }

  // ===== MAIN LOOP =====
  let lastFrame = performance.now();
  let lastInputSent = 0;

  function frame(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;

    if (hitFlashTimer > 0) {
      hitFlashTimer -= dt;
      $("hitFlashVignette").classList.toggle("hidden", hitFlashTimer <= 0);
    }

    renderer.updateEffects(dt);

    if (currentScreen === "game" && gameState) {
      renderer.render(gameState, myId, spectateId);
      // Throttle input stream to ~20 Hz (50ms) so mobile tunnel doesn't backlog!
      if (now - lastInputSent > 50 && myId) {
        const me = gameState.players.find((p) => p.id === myId);
        if (me && me.alive) {
          const sp = renderer.getPlayerScreenPos(me);
          const inp = input.getState(sp.x, sp.y);
          const m = mobile.getInputOverride();
          if (m) {
            const moveDead = 0.22;
            const payload = {
              t: "input",
              crouch: m.crouch || inp.crouch,
              shoot: m.aimActive ? m.firing : inp.shoot,
              angle: m.aimActive ? m.angle : (mobile.isTouchDevice ? mobile.aim.angle : inp.angle),
            };
            if (m.moveActive) {
              // Send BOTH analog floats (new server) AND booleans (old server fallback)
              payload.mx = m.mx;
              payload.my = m.my;
              payload.up = m.my < -moveDead;
              payload.down = m.my > moveDead;
              payload.left = m.mx < -moveDead;
              payload.right = m.mx > moveDead;
            } else {
              payload.up = inp.up;
              payload.down = inp.down;
              payload.left = inp.left;
              payload.right = inp.right;
            }
            net.send(payload);
          } else {
            net.send({ t: "input", ...inp });
          }
        }
        lastInputSent = now;
      }
    } else {
      renderer.renderBackground();
    }

    requestAnimationFrame(frame);
  }

  // Boot!
  await loadConfig();
  net.connect();
  requestAnimationFrame(frame);
})();
