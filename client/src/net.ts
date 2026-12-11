import type { ClientMsg, InputState, ServerMsg, Snapshot, LeaderboardEntry } from '../../shared/src/index';

export type NetEvents = {
  lobby: (msg: Extract<ServerMsg, { t: 'lobby' }>) => void;
  started: (you: string) => void;
  snapshot: (s: Snapshot) => void;
  error: (msg: string) => void;
  closed: (reason: string) => void;
  leaderboard: (entries: LeaderboardEntry[]) => void;
};

export function defaultServerUrl(): string {
  const env = (import.meta as { env?: Record<string, string> }).env ?? {};
  if (env.VITE_SERVER_URL) return env.VITE_SERVER_URL;
  if (typeof location !== 'undefined') {
    // If on Render or production, use the Render WebSocket URL
    if (location.hostname.includes('render.com') || location.hostname.includes('onrender.com')) {
      return 'wss://little-rage.onrender.com';
    }
    if (location.protocol === 'https:') {
      return 'wss://' + location.host;
    }
    if (location.hostname) {
      return 'ws://' + location.hostname + ':8080';
    }
  }
  return 'ws://localhost:8080';
}

export class NetClient {
  ws: WebSocket | null = null;
  playerId = '';
  code = '';
  isHost = false;
  ping = 0;
  events: Partial<NetEvents> = {};
  private pingTimer: number | null = null;
  private closedByUs = false;
  private serverUrl = '';

  get connected(): boolean {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  connect(url: string): Promise<void> {
    this.serverUrl = url.replace(/^ws/, 'http').replace(/\/+$/, '');
    return new Promise((resolve, reject) => {
      let settled = false;
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch (err) {
        reject(err);
        return;
      }
      this.ws = ws;
      const timeout = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          ws.close();
        } catch {
          /* noop */
        }
        reject(new Error('Connection timed out'));
      }, 8000);

      ws.onopen = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        this.startPing();
        resolve();
      };
      ws.onerror = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        reject(new Error('Could not reach the server'));
      };
      ws.onclose = (ev) => {
        this.stopPing();
        this.events.closed?.(this.closedByUs ? 'left' : ev.reason || 'connection lost');
      };
      ws.onmessage = (ev) => this.onMessage(String(ev.data));
    });
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = window.setInterval(() => {
      this.send({ t: 'ping', ts: performance.now() });
    }, 2000);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  private onMessage(raw: string): void {
    let msg: ServerMsg;
    try {
      msg = JSON.parse(raw) as ServerMsg;
    } catch {
      return;
    }
    switch (msg.t) {
      case 'joined':
        this.playerId = msg.playerId;
        this.code = msg.code;
        this.isHost = msg.host;
        break;
      case 'lobby':
        this.code = msg.code;
        this.isHost = msg.host === this.playerId;
        this.events.lobby?.(msg);
        break;
      case 'started':
        this.events.started?.(msg.you);
        break;
      case 'snap':
        this.events.snapshot?.(msg.s);
        break;
      case 'error':
        this.events.error?.(msg.msg);
        break;
      case 'pong':
        this.ping = Math.round(performance.now() - msg.ts);
        break;
      case 'closed':
        this.events.closed?.(msg.reason);
        break;
      case 'leaderboard':
        this.events.leaderboard?.(msg.entries);
        break;
    }
  }

  send(msg: ClientMsg): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  createRoom(name: string, hardcore = false): void {
    this.send({ t: 'create', name, hardcore });
  }

  joinRoom(code: string, name: string): void {
    this.send({ t: 'join', code, name });
  }

  ready(ready: boolean): void {
    this.send({ t: 'ready', ready });
  }

  start(): void {
    this.send({ t: 'start' });
  }

  input(d: InputState): void {
    this.send({ t: 'input', d });
  }

  act(a: 'reload' | 'interact' | 'switch', v?: number): void {
    this.send({ t: 'act', a, v });
  }

  pick(id: string): void {
    this.send({ t: 'pick', id });
  }

  vote(upgradeId: string): void {
    this.send({ t: 'vote', upgradeId });
  }

  buyGun(gunId: string, slot: number, cost: number): void {
    this.send({ t: 'buy_gun', gunId, slot, cost });
  }

  buyMed(medId: string, cost: number): void {
    this.send({ t: 'buy_med', medId, cost });
  }

  buyUpgrade(upgradeId: string, cost: number): void {
    this.send({ t: 'buy_upgrade', upgradeId, cost });
  }

  leave(): void {
    if (this.connected) this.send({ t: 'leave' });
  }

  getLeaderboard(limit = 50): void {
    if (this.connected) {
      this.send({ t: 'leaderboard_get', limit });
    } else {
      // HTTP fallback for when not connected
      fetch(this.getHttpLeaderboardUrl(limit))
        .then((r) => r.json())
        .then((data) => this.events.leaderboard?.(data.entries ?? []))
        .catch(() => this.events.leaderboard?.([]));
    }
  }

  getHttpLeaderboardUrl(limit: number): string {
    const base = this.serverUrl.replace(/^ws/, 'http').replace(/\/+$/, '');
    return `${base}/leaderboard?limit=${limit}`;
  }

  close(): void {
    this.closedByUs = true;
    this.stopPing();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        /* noop */
      }
    }
    this.ws = null;
  }
}
