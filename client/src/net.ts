import type { ClientMsg, ServerMsg } from '../../shared/src/index';

export interface NetHandlers {
  onMsg: (msg: ServerMsg) => void;
  onOpen?: () => void;
  onClose?: () => void;
}

export class Net {
  private ws: WebSocket | null = null;
  private handlers: NetHandlers;
  private queued: ClientMsg[] = [];
  private closedByUs = false;
  url: string;
  latency = 0;

  constructor(handlers: NetHandlers) {
    this.handlers = handlers;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    this.url = `${proto}://${location.host}/ws`;
  }

  connect(): void {
    this.closedByUs = false;
    const ws = new WebSocket(this.url);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.handlers.onOpen?.();
      for (const msg of this.queued.splice(0)) this.send(msg);
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let msg: ServerMsg;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMsg;
      } catch {
        return;
      }
      this.handlers.onMsg(msg);
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (!this.closedByUs) this.handlers.onClose?.();
    };

    ws.onerror = () => {
      /* onclose handles it */
    };
  }

  send(msg: ClientMsg): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    } else {
      this.queued.push(msg);
      if (this.queued.length > 40) this.queued.shift();
    }
  }

  close(): void {
    this.closedByUs = true;
    this.ws?.close();
    this.ws = null;
    this.queued = [];
  }

  ping(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ t: 'ping', ts: performance.now() } satisfies ClientMsg));
  }
}
