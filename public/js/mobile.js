// Mobile Mini-Militia dual virtual joysticks + Fullscreen & Landscape Lock
class MobileControls {
  constructor(callbacks) {
    this.cb = callbacks || {};
    this.isTouchDevice =
      window.matchMedia("(pointer: coarse)").matches ||
      "ontouchstart" in window ||
      navigator.maxTouchPoints > 0;
    this.enabled = this.isTouchDevice;
    this.dismissedRotate = false;

    this.root = document.getElementById("mobileControls");
    this.rotateOverlay = document.getElementById("rotateOverlay");

    this.moveZone = document.getElementById("joyMoveZone");
    this.moveBase = document.getElementById("joyMoveBase");
    this.moveKnob = document.getElementById("joyMoveKnob");

    this.aimZone = document.getElementById("joyAimZone");
    this.aimBase = document.getElementById("joyAimBase");
    this.aimKnob = document.getElementById("joyAimKnob");

    this.btnCrouch = document.getElementById("btnMobCrouch");
    this.btnReload = document.getElementById("btnMobReload");
    this.btnMelee = document.getElementById("btnMobMelee");
    this.btnSwap = document.getElementById("btnMobSwap");

    // Joystick states
    this.move = { id: null, ox: 0, oy: 0, dx: 0, dy: 0, active: false };
    this.aim = { id: null, ox: 0, oy: 0, dx: 0, dy: 0, angle: 0, active: false, firing: false };
    this.crouch = false;
    this.maxRadius = 48;

    this._bindJoysticks();
    this._bindButtons();
    this._bindOrientation();
    this.updateRotatePrompt();
    this.syncBodyClass();
  }

  syncBodyClass() {
    document.body.classList.toggle("mobile-ui", this.enabled);
    document.body.classList.toggle("is-touch", this.isTouchDevice);
  }

  setEnabled(val) {
    this.enabled = Boolean(val);
    this.syncBodyClass();
    if (!this.enabled) this.reset();
    if (this.cb.onToggle) this.cb.onToggle(this.enabled);
  }

  setVisible(inGame) {
    if (!this.root) return;
    this.root.classList.toggle("hidden", !(inGame && this.enabled));
    if (!inGame) this.reset();
  }

  setSwapVisible(show) {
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
    this.aim.dx = 0;
    this.aim.dy = 0;
    this.crouch = false;
    if (this.btnCrouch) this.btnCrouch.classList.remove("active");
    if (this.moveBase) this.moveBase.classList.remove("active");
    if (this.aimBase) {
      this.aimBase.classList.remove("active");
      this.aimBase.classList.remove("firing");
    }
    this._resetKnob(this.moveBase, this.moveKnob);
    this._resetKnob(this.aimBase, this.aimKnob);
  }

  _resetKnob(base, knob) {
    if (knob) knob.style.transform = "translate(-50%, -50%)";
    if (base) {
      base.style.left = "";
      base.style.top = "";
      base.style.right = "";
      base.style.bottom = "";
      base.style.position = "";
    }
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
    } catch {
      // Ignore if browser blocks fullscreen (e.g. iOS Safari)
    }
    try {
      if (screen.orientation && screen.orientation.lock) {
        await screen.orientation.lock("landscape");
      }
    } catch {
      // Orientation lock not supported on all browsers
    }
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
    const bindTap = (btn, fn) => {
      if (!btn) return;
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this.cb.onInteract) this.cb.onInteract();
        fn();
      });
    };

    bindTap(this.btnCrouch, () => {
      this.crouch = !this.crouch;
      if (this.btnCrouch) this.btnCrouch.classList.toggle("active", this.crouch);
      if (this.cb.onCrouch) this.cb.onCrouch(this.crouch);
    });
    bindTap(this.btnReload, () => this.cb.action && this.cb.action("reload"));
    bindTap(this.btnMelee, () => this.cb.action && this.cb.action("melee"));
    bindTap(this.btnSwap, () => this.cb.action && this.cb.action("pickup"));
  }

  _bindJoysticks() {
    if (!this.moveBase || !this.aimBase) return;

    // LEFT STICK: Fixed corner pad (never jumps over weapon slots!)
    this.moveBase.addEventListener("pointerdown", (e) => {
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
      this._resetKnob(this.moveBase, this.moveKnob);
    };
    this.moveBase.addEventListener("pointerup", endMove);
    this.moveBase.addEventListener("pointercancel", endMove);
    this.moveBase.addEventListener("lostpointercapture", endMove);

    // RIGHT STICK: Fixed corner Aim + Auto-Fire pad (Mini Militia style!)
    this.aimBase.addEventListener("pointerdown", (e) => {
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
      this._resetKnob(this.aimBase, this.aimKnob);
    };
    this.aimBase.addEventListener("pointerup", endAim);
    this.aimBase.addEventListener("pointercancel", endAim);
    this.aimBase.addEventListener("lostpointercapture", endAim);
  }

  _updateMoveFromPoint(clientX, clientY) {
    const rx = clientX - this.move.ox;
    const ry = clientY - this.move.oy;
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
    const rx = clientX - this.aim.ox;
    const ry = clientY - this.aim.oy;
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
    // Push past 36% radius to auto-fire (inner ring lets you line up AWP shots!)
    this.aim.firing = mag >= 0.36;
    this.aimBase.classList.toggle("firing", this.aim.firing);
  }

  getInputOverride() {
    if (!this.enabled) return null;
    return {
      moveActive: this.move.active,
      mx: this.move.dx,
      my: this.move.dy,
      aimActive: this.aim.active,
      angle: this.aim.angle,
      firing: this.aim.firing,
      crouch: this.crouch,
    };
  }
}

window.MobileControls = MobileControls;
