import type { FromServer, ToServer } from './shared/types';

type Handler = (msg: FromServer) => void;

function serverUrl(): string {
  const p = new URLSearchParams(location.search);
  const explicit = p.get('server');
  if (explicit) return explicit;
  const host = location.host;
  if (host && !host.startsWith('localhost') && !host.startsWith('127.0.0.1')) {
    // production: same-origin wss
    const ws = location.protocol === 'https:' ? 'wss://' : 'ws://';
    return `${ws}${host}/ws`;
  }
  // dev: vite dev server proxies /ws to the node server
  const ws = location.protocol === 'https:' ? 'wss://' : 'ws://';
  return `${ws}${host}/ws`;
}

export class Net {
  ws: WebSocket | null = null;
  onMsg: Handler = () => {};
  onOpen = () => {};
  onClose = () => {};
  private url = serverUrl();
  private roomCode: string | null = null;
  private retryDelay = 0;

  connect(code: string | null, name?: string, onOpenExtra?: (code: string) => void) {
    this.close();
    this.roomCode = code;
    const u = new URL(this.url);
    if (code) u.searchParams.set('room', code);
    if (name) u.searchParams.set('name', encodeURIComponent(name));
    this.ws = new WebSocket(u.toString());
    this.ws.onopen = () => {
      this.retryDelay = 0;
      this.onOpen();
      if (code === null) this.send({ t: 'create' } as ToServer);
      else this.send({ t: 'join', name: name ?? 'Puppy' });
      onOpenExtra?.(code ?? '');
    };
    this.ws.onmessage = (e) => {
      let msg: FromServer;
      try {
        msg = JSON.parse(String(e.data));
      } catch {
        return;
      }
      this.onMsg(msg);
    };
    this.ws.onclose = () => {
      this.onClose();
      if (this.ws) this.ws = null;
      // auto-reconnect to same room
      if (this.roomCode !== null && this.retryDelay < 8000) {
        const d = this.retryDelay || 1000;
        this.retryDelay = Math.min(this.retryDelay * 1.6, 8000);
        setTimeout(() => this.connect(this.roomCode, name, onOpenExtra), d);
      }
    };
  }

  reconnect() {
    if (this.roomCode === null) return;
    this.connect(this.roomCode, undefined, undefined);
  }

  send(msg: ToServer) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  close() {
    this.roomCode = null;
    this.ws?.close();
    this.ws = null;
  }
}
