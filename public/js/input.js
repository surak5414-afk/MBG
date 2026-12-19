// Input handler for movement, crouch, aim, shoot, melee, throwables, heals
class InputController {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.cb = callbacks;
    this.active = false;
    this.keys = new Set();
    this.mouseDown = false;
    this.mouseX = window.innerWidth / 2;
    this.mouseY = window.innerHeight / 2;
    this.crouchToggle = false;
    this._bind();
  }

  setActive(val) {
    this.active = val;
    if (!val) {
      this.keys.clear();
      this.mouseDown = false;
      this.crouchToggle = false;
    }
  }

  _bind() {
    window.addEventListener("keydown", (e) => {
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const code = e.code;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code)) {
        if (this.active) e.preventDefault();
      }
      if (!this.active) return;

      const fresh = !this.keys.has(code);
      this.keys.add(code);

      if (!fresh) return;
      if (code === "KeyC") this.crouchToggle = !this.crouchToggle;
      if (code === "KeyR") this.cb.action("reload");
      if (code === "KeyF" || code === "KeyV") this.cb.action("melee");
      if (code === "KeyG") this.cb.action("grenade");
      if (code === "KeyM" || code === "KeyQ") this.cb.action("molotov");
      if (code === "KeyH" || code === "Digit4") this.cb.action("heal");
      if (code === "KeyT") this.cb.action("taunt");
      if (code === "KeyE") this.cb.action("pickup");
      if (code === "Digit1") this.cb.action("switch_slot", { slot: 0 });
      if (code === "Digit2") this.cb.action("switch_slot", { slot: 1 });
      if (code === "Digit3") this.cb.action("switch_slot", { slot: 2 });
    });

    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener("blur", () => {
      this.keys.clear();
      this.mouseDown = false;
    });

    this.canvas.addEventListener("mousemove", (e) => {
      const r = this.canvas.getBoundingClientRect();
      this.mouseX = e.clientX - r.left;
      this.mouseY = e.clientY - r.top;
    });

    this.canvas.addEventListener("mousedown", (e) => {
      if (!this.active) return;
      if (e.button === 0) {
        this.mouseDown = true;
      } else if (e.button === 2) {
        this.cb.action("melee");
      }
    });

    window.addEventListener("mouseup", (e) => {
      if (e.button === 0) this.mouseDown = false;
    });

    this.canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
    });

    this.canvas.addEventListener("wheel", (e) => {
      if (!this.active) return;
      this.cb.scrollSlot(e.deltaY > 0 ? 1 : -1);
    }, { passive: true });
  }

  getState(playerScreenX, playerScreenY) {
    const up = this.keys.has("KeyW") || this.keys.has("ArrowUp");
    const down = this.keys.has("KeyS") || this.keys.has("ArrowDown");
    const left = this.keys.has("KeyA") || this.keys.has("ArrowLeft");
    const right = this.keys.has("KeyD") || this.keys.has("ArrowRight");
    const crouchHold = this.keys.has("ControlLeft") || this.keys.has("ControlRight") || this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
    const crouch = crouchHold || this.crouchToggle;
    const shoot = this.mouseDown || this.keys.has("Space");
    const angle = Math.atan2(this.mouseY - playerScreenY, this.mouseX - playerScreenX);
    return { up, down, left, right, crouch, shoot, angle };
  }
}

window.InputController = InputController;
