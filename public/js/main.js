// Main client controller for Mallu Battlegrounds (MBG) - Winter Edition
(async function () {
  const $ = (id) => document.getElementById(id);

  const canvas = $("gameCanvas");
  const settings = new GameSettings();
  const net = new NetClient();
  const sfx = new SoundEngine();
  const sprites = new SpriteBank();
  const renderer = new GameRenderer(canvas, sprites);

  let config = null;
  let maps = {};
  let currentMapId = "winter";
  let characters = [];
  let myId = null;
  let myName = localStorage.getItem("mbg_name") || "";
  let myCharId = localStorage.getItem("mbg_char") || "";
  let myReady = false;
  let currentScreen = "name"; // "name" | "host" | "join" | "char" | "lobby" | "game" | "results"
  let charReturnScreen = "name";
  let lobbyState = null;
  let gameState = null;
  let spectateId = null;
  let bannerTimeout = null;
  let hitFlashTimer = 0;
  let hostSelectedMap = "winter";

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

  const mobile = new MobileControls(
    {
      action: (a, extra) => {
        sfx.unlock();
        if (!myId || !gameState || gameState.phase !== "playing") return;
        net.send({ t: "action", a, ...(extra || {}) });
      },
      onInteract: () => sfx.unlock(),
      onLayoutDone: () => {
        syncSettingsUI();
        mobile.setVisible(currentScreen === "game");
      },
    },
    settings
  );

  // ===== APPLY SETTINGS LIVE =====
  function applyAllSettings() {
    sfx.setVolume(settings.get("volume"));
    sfx.setMuted(settings.get("muted"));
    sfx.setVoicesEnabled(settings.get("voices"));
    $("btnMute").textContent = settings.get("muted") ? "🔇" : "🔊";
    renderer.setThemeOptions({
      santaHats: settings.get("santaHats"),
      snowfall: settings.get("snowfall"),
    });
    mobile.applySettings();
    mobile.setVisible(currentScreen === "game");
  }
  settings.onChange(applyAllSettings);

  function applyMap(mapId) {
    const id = maps[mapId] ? mapId : "village";
    currentMapId = id;
    renderer.setMap(maps[id]);
    const isWinter = id === "winter";
    $("hudMolotovImg").src = isWinter ? "/assets/weapons/liquid_nitrogen.svg" : "/assets/weapons/molotov.svg";
    $("lobbyThrowLabel").textContent = isWinter ? "LN2" : "Molotov";
  }

  // ===== SCREEN HELPERS =====
  function showScreen(name) {
    currentScreen = name;
    $("screenName").classList.toggle("active", name === "name");
    $("screenHost").classList.toggle("active", name === "host");
    $("screenJoin").classList.toggle("active", name === "join");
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

  function requireName() {
    const raw = $("displayNameInput").value.trim();
    if (!raw) {
      $("displayNameInput").focus();
      $("displayNameInput").placeholder = "Please type a name!";
      return false;
    }
    myName = raw.slice(0, 18);
    localStorage.setItem("mbg_name", myName);
    return true;
  }

  function updateMenuProfile() {
    const c = getChar(myCharId);
    const thumb = getCharThumb(c.id, "idle");
    if (thumb) $("menuCharThumb").src = thumb;
    $("menuCharName").textContent = c.name;
  }

  // ===== CONFIG & CHARACTER LOADING =====
  async function loadConfig() {
    const res = await fetch("/api/config", { cache: "no-store" });
    config = await res.json();
    maps = config.maps || { village: config.map };
    applyMap(maps.winter ? "winter" : "village");
    applyCharacters(config.characters || []);
    updateMenuProfile();
    applyAllSettings();
  }

  async function refreshCharacters() {
    const res = await fetch("/api/characters", { cache: "no-store" });
    const data = await res.json();
    applyCharacters(data.characters || []);
    renderCharGrid();
    updateCharPreview(selectedPreviewExpr);
    updateMenuProfile();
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

  // ===== START MENU =====
  $("displayNameInput").value = myName;

  $("btnMenuChar").addEventListener("click", () => {
    sfx.unlock();
    charReturnScreen = "name";
    $("charPlayerName").textContent = $("displayNameInput").value.trim() || "Player";
    renderCharGrid();
    updateCharPreview("idle");
    showScreen("char");
  });

  $("btnMenuHost").addEventListener("click", () => {
    sfx.unlock();
    if (mobile.isTouchDevice) mobile.enterFullscreenLandscape();
    if (!requireName()) return;
    if (!$("hostRoomName").value.trim()) $("hostRoomName").value = `${myName}'s Room`;
    showScreen("host");
  });

  $("btnMenuJoin").addEventListener("click", () => {
    sfx.unlock();
    if (mobile.isTouchDevice) mobile.enterFullscreenLandscape();
    if (!requireName()) return;
    $("joinError").classList.add("hidden");
    net.send({ t: "list_rooms" });
    showScreen("join");
  });

  $("btnMenuQuick").addEventListener("click", () => {
    sfx.unlock();
    if (mobile.isTouchDevice) mobile.enterFullscreenLandscape();
    if (!requireName()) return;
    net.send({ t: "quick_play", name: myName, charId: myCharId, mapId: "winter" });
  });

  $("btnMenuFullscreen").addEventListener("click", () => {
    sfx.unlock();
    mobile.toggleFullscreen();
  });

  // ===== HOST ROOM SCREEN =====
  document.querySelectorAll(".map-card").forEach((card) => {
    card.addEventListener("click", () => {
      hostSelectedMap = card.dataset.map;
      document.querySelectorAll(".map-card").forEach((c) => c.classList.toggle("active", c === card));
      applyMap(hostSelectedMap);
    });
  });

  $("hostTargetSlider").addEventListener("input", (e) => {
    $("hostTargetVal").textContent = e.target.value;
  });
  $("btnHostBack").addEventListener("click", () => showScreen("name"));
  $("btnCreateRoom").addEventListener("click", () => {
    sfx.unlock();
    if (!requireName()) return;
    net.send({
      t: "host_room",
      name: myName,
      charId: myCharId,
      roomName: $("hostRoomName").value.trim() || `${myName}'s Room`,
      passcode: $("hostPasscode").value.trim(),
      mapId: hostSelectedMap,
      targetPlayers: Number($("hostTargetSlider").value),
      fillBots: $("hostFillBots").checked,
    });
  });

  // ===== JOIN ROOM SCREEN =====
  function renderRoomsList(rooms) {
    const wrap = $("roomsList");
    if (!rooms || !rooms.length) {
      wrap.innerHTML = `<div class="rooms-empty">No open rooms yet — go back and click HOST GAME!</div>`;
      return;
    }
    wrap.innerHTML = "";
    rooms.forEach((r) => {
      const row = document.createElement("div");
      row.className = "room-row";
      const mapLabel = r.mapId === "winter" ? "❄️ Winter" : "🌴 Village";
      const statusLabel = r.phase === "playing" ? "In Match" : "Lobby";
      row.innerHTML = `
        <div>
          <div class="room-row-title">${r.hasPasscode ? "🔒 " : ""}${r.name} <small style="color:#777">(${r.code})</small></div>
          <div class="room-row-meta">${mapLabel} • ${r.humans}/${r.targetPlayers} players • ${statusLabel}</div>
        </div>
        <button class="btn btn-primary btn-sm" ${r.phase === "playing" ? "disabled" : ""}>${r.hasPasscode ? "UNLOCK" : "JOIN"}</button>
      `;
      row.querySelector("button").addEventListener("click", () => {
        sfx.unlock();
        $("joinCodeInput").value = r.code;
        if (r.hasPasscode) {
          const pc = prompt(`Enter passcode for ${r.name} (${r.code}):`) || "";
          $("joinPassInput").value = pc;
          net.send({ t: "join_room", name: myName, charId: myCharId, roomCode: r.code, passcode: pc });
        } else {
          net.send({ t: "join_room", name: myName, charId: myCharId, roomCode: r.code, passcode: "" });
        }
      });
      wrap.appendChild(row);
    });
  }

  $("btnJoinBack").addEventListener("click", () => showScreen("name"));
  $("btnRefreshRooms").addEventListener("click", () => net.send({ t: "list_rooms" }));
  $("btnJoinByCode").addEventListener("click", () => {
    sfx.unlock();
    const code = $("joinCodeInput").value.trim().toUpperCase();
    if (!code) {
      $("joinError").textContent = "Please enter a room code!";
      $("joinError").classList.remove("hidden");
      return;
    }
    $("joinError").classList.add("hidden");
    net.send({
      t: "join_room",
      name: myName,
      charId: myCharId,
      roomCode: code,
      passcode: $("joinPassInput").value.trim(),
    });
  });

  // ===== CHARACTER SELECT =====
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
        updateMenuProfile();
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

    if (playSound) sfx.playCharacterVoice(c.id, expr, 0.9, null, true);
  }

  document.querySelectorAll(".preview-exprs .chip-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      sfx.unlock();
      updateCharPreview(btn.dataset.expr, true);
    });
  });

  $("btnRefreshChars").addEventListener("click", () => refreshCharacters());
  $("btnBackToName").addEventListener("click", () => showScreen(charReturnScreen));
  $("btnEnterLobby").addEventListener("click", () => {
    sfx.unlock();
    updateMenuProfile();
    if (charReturnScreen === "lobby" && myId) {
      net.send({ t: "profile", charId: myCharId });
    }
    showScreen(charReturnScreen);
  });

  // ===== LOBBY =====
  function renderLobby(data) {
    lobbyState = data;
    if (data.mapId) applyMap(data.mapId);

    const isHost = !myId || data.hostId === myId;
    $("lobbyRoomCode").textContent = data.roomCode || "----";
    $("lobbyRoomName").textContent = data.roomName || "Battlegrounds Lobby";
    const lock = $("lobbyLockBadge");
    lock.textContent = data.hasPasscode ? "🔒 PASSCODE" : "OPEN";
    lock.classList.toggle("locked", Boolean(data.hasPasscode));

    $("lobbyHumanCount").textContent = data.humanCount;
    $("lobbyBotCount").textContent = data.botCount;
    $("lobbyTotalCount").textContent = data.humanCount + data.botCount;

    $("lobbyMapSelect").value = data.mapId || "winter";
    $("lobbyMapSelect").disabled = !isHost;
    $("targetPlayersSlider").value = data.targetPlayers;
    $("targetPlayersVal").textContent = data.targetPlayers;
    $("targetPlayersSlider").disabled = !isHost;
    $("fillBotsToggle").checked = data.fillBots;
    $("fillBotsToggle").disabled = !isHost;

    $("hostHint").textContent = isHost
      ? "You are the host! Pick map, adjust size & click Start."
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

  $("btnCopyCode").addEventListener("click", () => {
    const code = $("lobbyRoomCode").textContent;
    if (navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {});
    $("btnCopyCode").textContent = "Copied!";
    setTimeout(() => ($("btnCopyCode").textContent = "Copy Code"), 1200);
  });
  $("lobbyMapSelect").addEventListener("change", (e) => {
    applyMap(e.target.value);
    net.send({ t: "settings", mapId: e.target.value });
  });
  $("targetPlayersSlider").addEventListener("input", (e) => {
    $("targetPlayersVal").textContent = e.target.value;
    net.send({ t: "settings", targetPlayers: Number(e.target.value) });
  });
  $("fillBotsToggle").addEventListener("change", (e) => {
    net.send({ t: "settings", fillBots: e.target.checked });
  });
  $("btnLobbyLeave").addEventListener("click", () => {
    net.send({ t: "leave_room" });
    showScreen("name");
  });
  $("btnLobbyChangeChar").addEventListener("click", () => {
    charReturnScreen = "lobby";
    $("charPlayerName").textContent = myName || "Player";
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

  // ===== SETTINGS MODAL =====
  function syncSettingsUI() {
    $("setVolume").value = settings.get("volume");
    $("setVolVal").textContent = `${settings.get("volume")}%`;
    $("setMuted").checked = settings.get("muted");
    $("setVoices").checked = settings.get("voices");
    $("setSensitivity").value = settings.get("sensitivity");
    $("setSensVal").textContent = `${Number(settings.get("sensitivity")).toFixed(1)}x`;
    $("setFireMode").value = settings.get("fireMode");
    $("setControlSize").value = settings.get("controlSize");
    $("setSizeVal").textContent = `${Number(settings.get("controlSize")).toFixed(2)}x`;
    $("setLayoutPreset").value = settings.get("layoutPreset");
    $("setTouchMode").value = settings.get("touchMode");
    $("setSantaHats").checked = settings.get("santaHats");
    $("setSnowfall").checked = settings.get("snowfall");
  }

  function openSettings() {
    sfx.unlock();
    syncSettingsUI();
    $("modalSettings").classList.add("active");
  }
  function closeSettings() {
    $("modalSettings").classList.remove("active");
  }

  $("btnMenuSettings").addEventListener("click", openSettings);
  $("btnLobbySettings").addEventListener("click", openSettings);
  $("btnHudSettings").addEventListener("click", openSettings);
  $("btnCloseSettings").addEventListener("click", closeSettings);
  $("btnSaveSettings").addEventListener("click", closeSettings);

  $("setVolume").addEventListener("input", (e) => {
    $("setVolVal").textContent = `${e.target.value}%`;
    settings.set("volume", Number(e.target.value));
  });
  $("setMuted").addEventListener("change", (e) => settings.set("muted", e.target.checked));
  $("setVoices").addEventListener("change", (e) => settings.set("voices", e.target.checked));
  $("setSensitivity").addEventListener("input", (e) => {
    $("setSensVal").textContent = `${Number(e.target.value).toFixed(1)}x`;
    settings.set("sensitivity", Number(e.target.value));
  });
  $("setFireMode").addEventListener("change", (e) => settings.set("fireMode", e.target.value));
  $("setControlSize").addEventListener("input", (e) => {
    $("setSizeVal").textContent = `${Number(e.target.value).toFixed(2)}x`;
    settings.set("controlSize", Number(e.target.value));
  });
  $("setLayoutPreset").addEventListener("change", (e) => settings.set("layoutPreset", e.target.value));
  $("setTouchMode").addEventListener("change", (e) => settings.set("touchMode", e.target.value));
  $("setSantaHats").addEventListener("change", (e) => settings.set("santaHats", e.target.checked));
  $("setSnowfall").addEventListener("change", (e) => settings.set("snowfall", e.target.checked));

  $("btnCustomizeLayout").addEventListener("click", () => {
    closeSettings();
    mobile.startLayoutEdit();
  });
  $("btnResetLayout").addEventListener("click", () => {
    mobile.resetLayout();
    syncSettingsUI();
  });
  $("btnLayoutReset").addEventListener("click", () => {
    mobile.resetLayout();
    syncSettingsUI();
  });
  $("btnLayoutDone").addEventListener("click", () => mobile.finishLayoutEdit(true));
  $("btnResetAllSettings").addEventListener("click", () => {
    settings.reset();
    syncSettingsUI();
  });

  // ===== HUD BUTTONS (pointerdown for zero-latency TRUE MULTI-TOUCH!) =====
  function bindHudMultiTouch(id, fn) {
    const el = $(id);
    if (!el) return;
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      sfx.unlock();
      fn();
    });
  }

  $("btnFullscreen").addEventListener("click", () => {
    sfx.unlock();
    mobile.toggleFullscreen();
  });
  $("btnMute").addEventListener("click", () => {
    sfx.unlock();
    settings.set("muted", !settings.get("muted"));
  });
  $("btnHelp").addEventListener("click", () => {
    $("helpPopover").classList.toggle("hidden");
  });
  $("btnLeaveMatch").addEventListener("click", () => {
    if (confirm("Return everyone to the lobby?")) net.send({ t: "to_lobby" });
  });

  bindHudMultiTouch("btnHeal", () => net.send({ t: "action", a: "heal" }));
  bindHudMultiTouch("btnGrenade", () => net.send({ t: "action", a: "grenade" }));
  bindHudMultiTouch("btnMolotov", () => net.send({ t: "action", a: "molotov" }));
  bindHudMultiTouch("btnTaunt", () => net.send({ t: "action", a: "taunt" }));
  [0, 1, 2].forEach((s) => {
    bindHudMultiTouch(`slot${s}`, () => net.send({ t: "action", a: "switch_slot", slot: s }));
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
    net.send({ t: "list_rooms" });
  });
  net.on("_close", () => {
    $("connStatus").textContent = "🔴 Reconnecting...";
    $("connStatus").className = "conn-pill err";
  });

  net.on("rooms", (msg) => {
    renderRoomsList(msg.rooms || []);
  });

  net.on("join_error", (msg) => {
    $("joinError").textContent = msg.error || "Could not join room.";
    $("joinError").classList.remove("hidden");
  });

  net.on("left_room", (msg) => {
    myId = null;
    gameState = null;
    lobbyState = null;
    renderRoomsList(msg.rooms || []);
  });

  net.on("joined", (msg) => {
    myId = msg.playerId;
    renderLobby(msg.lobby);
    showScreen("lobby");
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
    if (msg.mapId) applyMap(msg.mapId);
    spectateId = null;
    if (myId && currentScreen === "lobby") {
      showScreen("game");
      showBanner(msg.mapId === "winter" ? "MERRY CHAOS! ❄️🔥" : "GO! FIGHT! 🔥", 1600);
    }
  });

  net.on("state", (incoming) => {
    if (incoming.mapId && incoming.mapId !== currentMapId) {
      applyMap(incoming.mapId);
    }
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
      } else if (ev.type === "nitrogen_break") {
        renderer.spawnSparks(ev.x, ev.y, "#74d3ff", 18);
        sfx.playCryoBreak(Math.max(0.2, sfx._atten(ev.x, ev.y, lx, ly, 1100)));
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
    $("hudWeaponName").textContent = me.healing ? "AUTO HEALING..." : (me.reloading ? "RELOADING..." : wInfo.name);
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

    const nearWpn = me.alive && state.loot.find((l) => l.kind === "weapon" && Math.hypot(l.x - me.x, l.y - me.y) < 68 && !me.slots.includes(l.itemId));
    mobile.setSwapVisible(Boolean(nearWpn));
    const pp = $("pickupPrompt");
    if (nearWpn && !mobile.enabled) {
      pp.innerHTML = `Press <kbd>E</kbd> to swap for <strong>${nearWpn.itemId.toUpperCase()}</strong>`;
      pp.classList.remove("hidden");
    } else {
      pp.classList.add("hidden");
    }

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
