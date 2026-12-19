// WebSocket networking layer for Mallu Battlegrounds
class NetClient {
  constructor() {
    this.ws = null;
    this.connected = false;
    this.handlers = {};
    this.reconnectTimer = null;
    this.pingMs = 0;
  }

  on(type, fn) {
    if (!this.handlers[type]) this.handlers[type] = [];
    this.handlers[type].push(fn);
  }

  emit(type, data) {
    const list = this.handlers[type];
    if (list) list.forEach((fn) => fn(data));
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${location.host}/ws`;
    this.ws = new WebSocket(url);

    this.ws.onopen = () => {
      this.connected = true;
      this.emit("_open", {});
      this._startPing();
    };

    this.ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.t === "pong") {
        this.pingMs = Math.round(performance.now() - (msg.ts || 0));
        return;
      }
      this.emit(msg.t, msg);
    };

    this.ws.onclose = () => {
      this.connected = false;
      this.emit("_close", {});
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => this.connect(), 1600);
    };

    this.ws.onerror = () => {
      this.emit("_error", {});
    };
  }

  _startPing() {
    clearInterval(this._pingInt);
    this._pingInt = setInterval(() => {
      if (this.connected) this.send({ t: "ping", ts: performance.now() });
    }, 4000);
  }

  send(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }
}

window.NetClient = NetClient;
