import type { WebSocket } from 'ws';
import {
  GameSim,
  MAX_PLAYERS,
  TICK_DT,
  TICK_RATE,
  type ClientMsg,
  type LobbyPlayer,
  type ServerMsg,
} from '../../shared/src/index';
import { getLeaderboard } from './index';

export interface Client {
  id: string;
  name: string;
  ws: WebSocket;
  ready: boolean;
  room: Room | null;
  alive: boolean;
  lastInput: number;
  lastAct: number;
}

let nextPlayerId = 1;
let nextRoomSeq = 1;

const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export function newPlayerId(): string {
  return 'p' + nextPlayerId++;
}

export function makeRoomCode(existing: Set<string>): string {
  for (let i = 0; i < 200; i++) {
    let code = '';
    for (let c = 0; c < 4; c++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!existing.has(code)) return code;
  }
  return 'R' + String(nextRoomSeq++).padStart(3, '0');
}

export function send(ws: WebSocket, msg: ServerMsg): void {
  if (ws.readyState === 1) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* socket died */
    }
  }
}

export class Room {
  code: string;
  hostId = '';
  clients = new Map<string, Client>();
  sim: GameSim | null = null;
  started = false;
  hardcore = false;
  private timer: NodeJS.Timeout | null = null;
  private createdAt = Date.now();

  constructor(code: string, hardcore = false) {
    this.code = code;
    this.hardcore = hardcore;
  }

  get size(): number {
    return this.clients.size;
  }

  add(client: Client): void {
    client.room = this;
    this.clients.set(client.id, client);
    if (!this.hostId) this.hostId = client.id;
    if (this.started && this.sim) this.sim.addPlayer(client.id, client.name);
    else client.ready = false;
    send(client.ws, {
      t: 'joined',
      code: this.code,
      playerId: client.id,
      host: this.hostId === client.id,
    });
    this.broadcastLobby();
  }

  remove(client: Client): void {
    this.clients.delete(client.id);
    client.room = null;
    if (this.sim) this.sim.removePlayer(client.id);
    if (this.hostId === client.id) {
      const next = this.clients.values().next().value as Client | undefined;
      this.hostId = next ? next.id : '';
      if (next) {
        next.ready = true;
        send(next.ws, { t: 'joined', code: this.code, playerId: next.id, host: true });
      }
    }
    this.broadcastLobby();
    if (this.clients.size === 0) this.dispose();
  }

  lobbyPlayers(): LobbyPlayer[] {
    return Array.from(this.clients.values()).map((c) => ({
      id: c.id,
      name: c.name,
      ready: c.ready || c.id === this.hostId,
      host: c.id === this.hostId,
    }));
  }

  broadcastLobby(): void {
    if (this.started) return;
    const msg: ServerMsg = {
      t: 'lobby',
      code: this.code,
      host: this.hostId,
      started: this.started,
      hardcore: this.hardcore,
      players: this.lobbyPlayers(),
    };
    for (const c of this.clients.values()) send(c.ws, msg);
  }

  canStart(client: Client): boolean {
    if (client.id !== this.hostId || this.started) return false;
    for (const c of this.clients.values()) {
      if (c.id !== this.hostId && !c.ready) return false;
    }
    return true;
  }

  start(): void {
    if (this.started || this.clients.size === 0) return;
    this.started = true;
    const roster = Array.from(this.clients.values()).map((c) => ({ id: c.id, name: c.name }));
    this.sim = new GameSim('coop', roster, { hardcore: this.hardcore });
    for (const c of this.clients.values()) send(c.ws, { t: 'started', you: c.id });

    const dt = 1 / TICK_RATE;
    this.timer = setInterval(() => {
      if (!this.sim) return;
      this.sim.tick(dt);
      for (const c of this.clients.values()) {
        send(c.ws, { t: 'snap', s: this.sim.snapshotFor(c.id) });
      }
    }, TICK_DT * 1000);
  }

  handle(client: Client, msg: ClientMsg): void {
    switch (msg.t) {
      case 'input': {
        if (this.started && this.sim) {
          this.sim.setInput(client.id, msg.d);
        }
        break;
      }
      case 'act': {
        if (this.started && this.sim) {
          this.sim.action(client.id, msg.a, msg.v);
        }
        break;
      }
      case 'pick': {
        if (this.started && this.sim && typeof msg.id === 'string') {
          this.sim.pickUpgrade(client.id, msg.id);
        }
        break;
      }
      case 'vote': {
        if (this.started && this.sim && typeof msg.upgradeId === 'string') {
          this.sim.voteUpgrade(client.id, msg.upgradeId);
        }
        break;
      }
      case 'ready': {
        if (!this.started) {
          client.ready = !!msg.ready || client.id === this.hostId;
          this.broadcastLobby();
        }
        break;
      }
      case 'start': {
        if (this.canStart(client)) {
          this.start();
        } else if (client.id === this.hostId && !this.started) {
          send(client.ws, { t: 'error', msg: 'All players must be ready.' });
        } else if (this.started) {
          send(client.ws, { t: 'error', msg: 'Game already running.' });
        }
        break;
      }
      case 'leave': {
        this.remove(client);
        break;
      }
      case 'leaderboard_get': {
        const limit = typeof msg.limit === 'number' ? Math.min(100, Math.max(1, msg.limit)) : 50;
        send(client.ws, { t: 'leaderboard', entries: getLeaderboard(limit) });
        break;
      }
      case 'buy_gun': {
        if (this.started && this.sim && typeof msg.gunId === 'string' && typeof msg.slot === 'number') {
          this.sim.action(client.id, 'buy_gun', msg.gunId, msg.slot);
        }
        break;
      }
      case 'buy_med': {
        if (this.started && this.sim && typeof msg.medId === 'string') {
          this.sim.action(client.id, 'buy_med', msg.medId);
        }
        break;
      }
      case 'buy_upgrade': {
        if (this.started && this.sim && typeof msg.upgradeId === 'string') {
          this.sim.action(client.id, 'buy_upgrade', msg.upgradeId);
        }
        break;
      }
      default:
        break;
    }
  }

  dispose(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    rooms.delete(this.code);
  }

  stats(): string {
    return `room ${this.code} players=${this.clients.size} started=${this.started} age=${Math.round(
      (Date.now() - this.createdAt) / 1000,
    )}s`;
  }
}

export const rooms = new Map<string, Room>();
