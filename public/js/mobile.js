// Mobile dual-joystick controller + Separate Fire mode + Layout Customizer + Fullscreen/Landscape
class MobileControls {
  constructor(callbacks, settings) {
    this.cb = callbacks || {};
    this.settings = settings || null;
    this.isTouchDevice =
      window.matchMedia("(pointer: coarse)").matches ||
      "ontouchstart" in window ||
      navigator.maxTouchPoints > 0;
    this.enabled = this._computeEnabled();
    this.dismissedRotate = false;
    this.editMode = false;

    this.root = document.getElementById("mobileControls");
    this.rotateOverlay = document.getElementById("rotateOverlay");

    this.moveBase = document.getElementById("joyMoveBase");
    this.moveKnob = document.getElementById("joyMoveKnob");
    this.aimBase = document.getElementById("joyAimBase");
    this.aimKnob = document.getElementById("joyAimKnob");
    this.aimLabel = document.getElementById("joyAimLabel");
    this.aimFireRing = document.getElementById("joyAimFireRing");

    this.btnFire = document.getElementById("btnMobFire");
    this.btnCrouch = document.getElementById("btnMobCrouch");
    this.btnReload = document.getElementById("btnMobReload");
    this.btnMelee = document.getElementById("btnMobMelee");
    this.btnSwap = document.getElementById("btnMobSwap");

    this.movableIds = [
      "joyMoveBase",
      "joyAimBase",
      "btnMobFire",
      "btnMobCrouch",
      "btnMobReload",
      "btnMobMelee",
      "btnMobSwap",
    ];

    this.move = { id: null, ox: 0, oy: 0, dx: 0, dy: 0, active: false };
    this.aim = { id: null, ox: 0, oy: 0, angle: 0, active: false, firing: false };
    this.fireBtn = { id: null, active: false };
    this.crouch = false;
    this.maxRadius = 46;

    this._bindJoysticks();
    this._bindButtons();
    this._bindDragEditor();
    this._bindOrientation();
    this.applySettings();
    this.updateRotatePrompt();
    this.syncBodyClass();
  }

  _computeEnabled() {
    const mode = this.settings ? this.settings.get("touchMode") : "auto";
    if (mode === "on") return true;
    if (mode === "off") return false;
    return this.isTouchDevice;
  }

  applySettings() {
    const s = this.settings;
    this.enabled = this._computeEnabled();
    this.syncBodyClass();

    const size = s ? Number(s.get("controlSize") || 1.0) : 1.0;
    const fireMode = s ? s.get("fireMode") : "combined";
    const preset = s ? s.get("layoutPreset") : "default";

    document.documentElement.style.setProperty("--ctrl-scale", String(size));
    this.maxRadius = 46 * Math.min(1.25, Math.max(0.8, size));

    const isSep = fireMode === "separate";
    document.body.classList.toggle("fire-separate", isSep);
    if (this.btnFire) this.btnFire.classList.toggle("hidden", !isSep);
    if (this.aimFireRing) this.aimFireRing.classList.toggle("hidden", isSep);
    if (this.aimLabel) this.aimLabel.textContent = isSep ? "AIM" : "AIM / FIRE";

    document.body.classList.remove("layout-default", "layout-wide", "layout-compact", "layout-custom");
    document.body.classList.add(`layout-${preset || "default"}`);

    // Apply custom dragged positions when preset === "custom", else clear inline coords
    const custom = (s && preset === "custom") ? (s.get("customPositions") || {}) : {};
    this.movableIds.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      const pos = custom[id];
      if (pos && typeof pos.leftPct === "number" && typeof pos.topPct === "number") {
        el.style.position = "fixed";
        el.style.left = `${pos.leftPct}%`;
        el.style.top = `${pos.topPct}%`;
        el.style.right = "auto";
        el.style.bottom = "auto";
      } else {
        el.style.position = "";
        el.style.left = "";
        el.style.top = "";
        el.style.right = "";
        el.style.bottom = "";
      }
    });
  }

  startLayoutEdit() {
    this.editMode = true;
    this.reset();
    document.body.classList.add("layout-editing");
    if (this.root) this.root.classList.remove("hidden");
    const bar = document.getElementById("layoutEditBar");
    if (bar) bar.classList.remove("hidden");
    if (this.btnSwap) this.btnSwap.classList.remove("hidden");
    if (this.settings && this.settings.get("fireMode") === "separate" && this.btnFire) {
      this.btnFire.classList.remove("hidden");
    }
  }

  finishLayoutEdit(save = true) {
    this.editMode = false;
    document.body.classList.remove("layout-editing");
    const bar = document.getElementById("layoutEditBar");
    if (bar) bar.classList.add("hidden");
    if (save && this.settings) {
      this.settings.save();
    }
    this.applySettings();
    if (this.cb.onLayoutDone) this.cb.onLayoutDone();
  }

  resetLayout() {
    if (this.settings) {
      this.settings.set("customPositions", {});
      this.settings.set("layoutPreset", "default");
    }
    this.applySettings();
  }

  syncBodyClass() {
    document.body.classList.toggle("mobile-ui", this.enabled);
    document.body.classList.toggle("is-touch", this.isTouchDevice);
  }

  setEnabled(val) {
    if (this.settings) {
      this.settings.set("touchMode", val ? "on" : "off");
    }
    this.enabled = Boolean(val);
    this.syncBodyClass();
    if (!this.enabled) this.reset();
    if (this.cb.onToggle) this.cb.onToggle(this.enabled);
  }

  setVisible(inGame) {
    if (!this.root) return;
    this.root.classList.toggle("hidden", !((inGame && this.enabled) || this.editMode));
    if (!inGame && !this.editMode) this.reset();
  }

  setSwapVisible(show) {
    if (this.editMode) return;
    if (this.btnSwap) this.btnSwap.classList.toggle("hidden", !show);
  }

  reset() {
    this.move.id = null;
    this.move.active = false;
    this.move.dx = 0;
    this.move.dy = 0;
    this.aim.id = null;
    this.aim.active = false;
    this.aim.firing = false;
    this.fireBtn.id = null;
    this.fireBtn.active = false;
    this.crouch = false;
    if (this.btnCrouch) this.btnCrouch.classList.remove("active");
    if (this.btnFire) this.btnFire.classList.remove("firing");
    if (this.moveBase) this.moveBase.classList.remove("active");
    if (this.aimBase) {
      this.aimBase.classList.remove("active");
      this.aimBase.classList.remove("firing");
    }
    if (this.moveKnob) this.moveKnob.style.transform = "translate(-50%, -50%)";
    if (this.aimKnob) this.aimKnob.style.transform = "translate(-50%, -50%)";
  }

  async enterFullscreenLandscape() {
    const el = document.documentElement;
    try {
      if (!document.fullscreenElement && !document.webkitFullscreenElement) {
        if (el.requestFullscreen) {
          await el.requestFullscreen({ navigationUI: "hide" });
        } else if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
        }
      }
    } catch {}
    try {
      if (screen.orientation && screen.orientation.lock) {
        await screen.orientation.lock("landscape");
      }
    } catch {}
    this.updateRotatePrompt();
  }

  toggleFullscreen() {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      try {
        if (document.exitFullscreen) document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } catch {}
    } else {
      this.enterFullscreenLandscape();
    }
  }

  updateRotatePrompt() {
    if (!this.rotateOverlay) return;
    const isPortrait = window.innerHeight > window.innerWidth;
    const show = this.isTouchDevice && isPortrait && !this.dismissedRotate;
    this.rotateOverlay.classList.toggle("active", show);
  }

  _bindOrientation() {
    window.addEventListener("resize", () => this.updateRotatePrompt());
    window.addEventListener("orientationchange", () => setTimeout(() => this.updateRotatePrompt(), 150));

    const fsBtn = document.getElementById("btnRotateFullscreen");
    if (fsBtn) fsBtn.addEventListener("click", () => this.enterFullscreenLandscape());

    const disBtn = document.getElementById("btnRotateDismiss");
    if (disBtn) {
      disBtn.addEventListener("click", () => {
        this.dismissedRotate = true;
        this.updateRotatePrompt();
      });
    }
  }

  _bindButtons() {
    // Every button uses pointerdown with its own pointerId so multi-touch NEVER cancels joysticks!
    const bindTap = (btn, fn) => {
      if (!btn) return;
      btn.addEventListener("pointerdown", (e) => {
        if (this.editMode) return;
        e.preventDefault();
        e.stopPropagation();
        if (this.cb.onInteract) this.cb.onInteract();
        fn();
      });
    };

    bindTap(this.btnCrouch, () => {
      this.crouch = !this.crouch;
      if (this.btnCrouch) this.btnCrouch.classList.toggle("active", this.crouch);
    });
    bindTap(this.btnReload, () => this.cb.action && this.cb.action("reload"));
    bindTap(this.btnMelee, () => this.cb.action && this.cb.action("melee"));
    bindTap(this.btnSwap, () => this.cb.action && this.cb.action("pickup"));

    // Separate dedicated FIRE button (tracks its own pointerId so you can aim + move + shoot simultaneously!)
    if (this.btnFire) {
      this.btnFire.addEventListener("pointerdown", (e) => {
        if (this.editMode) return;
        e.preventDefault();
        e.stopPropagation();
        if (this.cb.onInteract) this.cb.onInteract();
        try { this.btnFire.setPointerCapture(e.pointerId); } catch {}
        this.fireBtn.id = e.pointerId;
        this.fireBtn.active = true;
        this.btnFire.classList.add("firing");
      });
      const endFire = (e) => {
        if (this.fireBtn.id !== e.pointerId) return;
        this.fireBtn.id = null;
        this.fireBtn.active = false;
        this.btnFire.classList.remove("firing");
      };
      this.btnFire.addEventListener("pointerup", endFire);
      this.btnFire.addEventListener("pointercancel", endFire);
      this.btnFire.addEventListener("lostpointercapture", endFire);
    }
  }

  _bindDragEditor() {
    this.movableIds.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      let drag = null;
      el.addEventListener("pointerdown", (e) => {
        if (!this.editMode) return;
        e.preventDefault();
        e.stopPropagation();
        try { el.setPointerCapture(e.pointerId); } catch {}
        const rect = el.getBoundingClientRect();
        drag = { pid: e.pointerId, dx: e.clientX - rect.left, dy: e.clientY - rect.top };
      });
      el.addEventListener("pointermove", (e) => {
        if (!this.editMode || !drag || drag.pid !== e.pointerId) return;
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        const x = Math.max(0, Math.min(window.innerWidth - rect.width, e.clientX - drag.dx));
        const y = Math.max(0, Math.min(window.innerHeight - rect.height, e.clientY - drag.dy));
        const leftPct = Number(((x / window.innerWidth) * 100).toFixed(1));
        const topPct = Number(((y / window.innerHeight) * 100).toFixed(1));
        el.style.position = "fixed";
        el.style.left = `${leftPct}%`;
        el.style.top = `${topPct}%`;
        el.style.right = "auto";
        el.style.bottom = "auto";
        if (this.settings) {
          const map = { ...(this.settings.get("customPositions") || {}) };
          map[id] = { leftPct, topPct };
          this.settings.data.layoutPreset = "custom";
          this.settings.data.customPositions = map;
        }
      });
      const endDrag = (e) => {
        if (drag && drag.pid === e.pointerId) drag = null;
      };
      el.addEventListener("pointerup", endDrag);
      el.addEventListener("pointercancel", endDrag);
    });
  }

  _bindJoysticks() {
    if (!this.moveBase || !this.aimBase) return;

    this.moveBase.addEventListener("pointerdown", (e) => {
      if (this.editMode) return;
      e.preventDefault();
      e.stopPropagation();
      if (this.move.id !== null) return;
      if (this.cb.onInteract) this.cb.onInteract();
      try { this.moveBase.setPointerCapture(e.pointerId); } catch {}
      const rect = this.moveBase.getBoundingClientRect();
      this.move.id = e.pointerId;
      this.move.ox = rect.left + rect.width / 2;
      this.move.oy = rect.top + rect.height / 2;
      this.move.active = true;
      this.move.dx = 0;
      this.move.dy = 0;
      this.moveBase.classList.add("active");
      this._updateMoveFromPoint(e.clientX, e.clientY);
    });

    this.moveBase.addEventListener("pointermove", (e) => {
      if (this.move.id !== e.pointerId) return;
      e.preventDefault();
      this._updateMoveFromPoint(e.clientX, e.clientY);
    });

    const endMove = (e) => {
      if (this.move.id !== e.pointerId) return;
      this.move.id = null;
      this.move.active = false;
      this.move.dx = 0;
      this.move.dy = 0;
      this.moveBase.classList.remove("active");
      if (this.moveKnob) this.moveKnob.style.transform = "translate(-50%, -50%)";
    };
    this.moveBase.addEventListener("pointerup", endMove);
    this.moveBase.addEventListener("pointercancel", endMove);
    this.moveBase.addEventListener("lostpointercapture", endMove);

    this.aimBase.addEventListener("pointerdown", (e) => {
      if (this.editMode) return;
      e.preventDefault();
      e.stopPropagation();
      if (this.aim.id !== null) return;
      if (this.cb.onInteract) this.cb.onInteract();
      try { this.aimBase.setPointerCapture(e.pointerId); } catch {}
      const rect = this.aimBase.getBoundingClientRect();
      this.aim.id = e.pointerId;
      this.aim.ox = rect.left + rect.width / 2;
      this.aim.oy = rect.top + rect.height / 2;
      this.aim.active = true;
      this.aim.firing = false;
      this.aimBase.classList.add("active");
      this._updateAimFromPoint(e.clientX, e.clientY);
    });

    this.aimBase.addEventListener("pointermove", (e) => {
      if (this.aim.id !== e.pointerId) return;
      e.preventDefault();
      this._updateAimFromPoint(e.clientX, e.clientY);
    });

    const endAim = (e) => {
      if (this.aim.id !== e.pointerId) return;
      this.aim.id = null;
      this.aim.active = false;
      this.aim.firing = false;
      this.aimBase.classList.remove("active");
      this.aimBase.classList.remove("firing");
      if (this.aimKnob) this.aimKnob.style.transform = "translate(-50%, -50%)";
    };
    this.aimBase.addEventListener("pointerup", endAim);
    this.aimBase.addEventListener("pointercancel", endAim);
    this.aimBase.addEventListener("lostpointercapture", endAim);
  }

  _updateMoveFromPoint(clientX, clientY) {
    const sens = this.settings ? Number(this.settings.get("sensitivity") || 1.0) : 1.0;
    const rx = (clientX - this.move.ox) * Math.min(1.6, Math.max(0.7, sens));
    const ry = (clientY - this.move.oy) * Math.min(1.6, Math.max(0.7, sens));
    const dist = Math.hypot(rx, ry);
    const clamped = Math.min(this.maxRadius, dist);
    const ang = Math.atan2(ry, rx);
    const kx = Math.cos(ang) * clamped;
    const ky = Math.sin(ang) * clamped;
    this.moveKnob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
    const mag = clamped / this.maxRadius;
    if (mag < 0.12) {
      this.move.dx = 0;
      this.move.dy = 0;
    } else {
      this.move.dx = Math.cos(ang) * mag;
      this.move.dy = Math.sin(ang) * mag;
    }
  }

  _updateAimFromPoint(clientX, clientY) {
    const sens = this.settings ? Number(this.settings.get("sensitivity") || 1.0) : 1.0;
    const rx = (clientX - this.aim.ox) * Math.min(1.8, Math.max(0.6, sens));
    const ry = (clientY - this.aim.oy) * Math.min(1.8, Math.max(0.6, sens));
    const dist = Math.hypot(rx, ry);
    const clamped = Math.min(this.maxRadius, dist);
    const ang = Math.atan2(ry, rx);
    const kx = Math.cos(ang) * clamped;
    const ky = Math.sin(ang) * clamped;
    this.aimKnob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
    const mag = clamped / this.maxRadius;
    if (mag > 0.12) {
      this.aim.angle = ang;
    }
    const isSep = this.settings && this.settings.get("fireMode") === "separate";
    this.aim.firing = !isSep && mag >= 0.36;
    this.aimBase.classList.toggle("firing", this.aim.firing);
  }

  getInputOverride() {
    if (!this.enabled || this.editMode) return null;
    const isSep = this.settings && this.settings.get("fireMode") === "separate";
    const shooting = isSep ? this.fireBtn.active : (this.aim.firing || this.fireBtn.active);
    return {
      moveActive: this.move.active,
      mx: this.move.dx,
      my: this.move.dy,
      aimActive: this.aim.active || this.fireBtn.active,
      angle: this.aim.angle,
      firing: shooting,
      crouch: this.crouch,
    };
  }
}

window.MobileControls = MobileControls;
