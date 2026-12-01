export class NetClient {
  constructor(onMessage, onStatus) {
    this.ws = null;
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.connected = false;
    this.lastJoin = null;
    this.reconnectTimer = null;
  }

  connect(name, roomId) {
    this.lastJoin = { name, roomId };
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
    }

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}/ws`;
    this.onStatus('Đang kết nối server...');

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.connected = true;
      this.onStatus('Đã kết nối Multiplayer');
      this.send({ type: 'join', name, roomId });
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        this.onMessage(msg);
      } catch {
        // Ignore malformed packets
      }
    };

    ws.onclose = () => {
      this.connected = false;
      this.onStatus('Mất kết nối — đang thử kết nối lại...');
      if (this.lastJoin) {
        this.reconnectTimer = setTimeout(() => {
          this.connect(this.lastJoin.name, this.lastJoin.roomId);
        }, 2500);
      }
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  send(msg) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }
}
