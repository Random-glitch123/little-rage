import type { WebSocket } from 'ws';
import {
  CHAT_MAX_LEN,
  GameSim,
  MAX_CHAT,
  MAX_PLAYERS,
  SNAPSHOT_RATE,
  TICK_DT,
  WAVE_DEFAULT,
  WAVE_MAX,
  WAVE_MIN,
  type ChatMessage,
  type ClientMsg,
  type GameEvent,
  type GameMode,
  type LobbyPlayer,
  type ServerMsg,
} from '../../shared/src/index';
import { addToLeaderboard, getLeaderboard } from './leaderboard';

export interface Client {
  id: string;
  name: string;
  ws: WebSocket;
  ready: boolean;
  room: Room | null;
  alive: boolean;
  lastInput: number;
  lastAct: number;
  lastChat: number;
  lastBuild: number;
}

let nextPlayerId = 1;
let nextRoomSeq = 1;

const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export function newPlayerId(): string {
  return 'p' + nextPlayerId++;
}

export function makeRoomCode(existing: Set<string>): string {
  for (let i = 0; i < 400; i++) {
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

function clampWaves(n: unknown): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return WAVE_DEFAULT;
  return Math.max(WAVE_MIN, Math.min(WAVE_MAX, v));
}

function sanitizeChat(text: unknown): string {
  return String(text ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, CHAT_MAX_LEN);
}

export class Room {
  code: string;
  hostId = '';
  clients = new Map<string, Client>();
  sim: GameSim | null = null;
  started = false;
  mode: GameMode = 'wave';
  targetWaves = WAVE_DEFAULT;
  chat: ChatMessage[] = [];
  private timer: NodeJS.Timeout | null = null;
  private createdAt = Date.now();
  private snapAcc = 0;
  private recorded = false;
  private overFor = 0;

  constructor(code: string) {
    this.code = code;
  }

  get size(): number {
    return this.clients.size;
  }

  add(client: Client): void {
    client.room = this;
    client.ready = false;
    this.clients.set(client.id, client);
    if (!this.hostId) this.hostId = client.id;
    send(client.ws, {
      t: 'joined',
      code: this.code,
      playerId: client.id,
      host: this.hostId === client.id,
    });
    for (const msg of this.chat) send(client.ws, { t: 'chat', msg: { ...msg, history: true } });
    this.broadcastLobby();
    this.broadcastMode();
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
      mode: this.mode,
      targetWaves: this.targetWaves,
      players: this.lobbyPlayers(),
    };
    for (const c of this.clients.values()) send(c.ws, msg);
  }

  broadcastMode(): void {
    const msg: ServerMsg = {
      t: 'game_mode_set',
      mode: this.mode,
      targetWaves: this.targetWaves,
    };
    for (const c of this.clients.values()) send(c.ws, msg);
  }

  private broadcast(msg: ServerMsg): void {
    for (const c of this.clients.values()) send(c.ws, msg);
  }

  private pushChat(client: Client, text: string): void {
    const clean = sanitizeChat(text);
    if (!clean) return;
    const msg: ChatMessage = {
      id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: client.name,
      text: clean,
      at: Date.now(),
    };
    this.chat.push(msg);
    if (this.chat.length > MAX_CHAT) this.chat.shift();
    this.broadcast({ t: 'chat', msg });
  }

  canStart(client: Client): boolean {
    if (client.id !== this.hostId) return false;
    for (const c of this.clients.values()) {
      if (c.id !== this.hostId && !c.ready) return false;
    }
    return true;
  }

  restart(): void {
    if (!this.sim || this.sim.phase !== 'gameover' || this.clients.size === 0) return;
    this.recorded = false;
    this.overFor = 0;
    this.chat = [];
    this.startSim();
  }

  private startSim(): void {
    if (this.clients.size === 0) return;
    this.started = true;
    const roster = Array.from(this.clients.values()).map((c) => ({ id: c.id, name: c.name }));
    this.sim = new GameSim('coop', roster, {
      gameMode: this.mode,
      targetWaves: this.targetWaves,
    });
    for (const c of this.clients.values()) {
      send(c.ws, {
        t: 'started',
        you: c.id,
        mode: this.mode,
        targetWaves: this.targetWaves,
      });
      send(c.ws, { t: 'dungeon_map', map: this.sim.dungeonWire() });
      send(c.ws, { t: 'tech_tree', tech: this.sim.tech });
    }
    this.snapAcc = 0;
  }

  start(): void {
    if (!this.sim) {
      this.recorded = false;
      this.startSim();
      this.ensureTimer();
      return;
    }
    if (this.sim.phase === 'gameover') {
      this.restart();
      this.ensureTimer();
    }
  }

  private ensureTimer(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), Math.round(TICK_DT * 1000));
  }

  private tick(): void {
    const sim = this.sim;
    if (!sim) return;
    sim.tick(TICK_DT);

    for (const ev of sim.events) this.relayEvent(ev, sim);

    if (sim.phase === 'gameover') {
      this.overFor += TICK_DT;
      if (!this.recorded && this.overFor > 1.5) {
        this.recorded = true;
        this.recordScore(sim);
      }
    }

    this.snapAcc += TICK_DT;
    if (this.snapAcc >= 1 / SNAPSHOT_RATE) {
      this.snapAcc = 0;
      for (const c of this.clients.values()) {
        send(c.ws, { t: 'snap', s: sim.snapshotFor(c.id) });
      }
    }

    if (sim.phase === 'gameover' && this.overFor > 45) {
      // Park idle matches so they stop consuming CPU.
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
    }
  }

  private relayEvent(ev: GameEvent, sim: GameSim): void {
    switch (ev.k) {
      case 'strength':
        this.broadcast({ t: 'zombie_strength', percent: ev.percent, mult: ev.mult });
        break;
      case 'wave_start':
        this.broadcast({ t: 'wave_start', wave: ev.wave, total: ev.total });
        break;
      case 'wave_end':
        this.broadcast({ t: 'wave_end', wave: ev.wave });
        break;
      case 'tech_unlocked':
        this.broadcast({
          t: 'tech_unlocked',
          node: ev.node,
          tech: { points: sim.tech.points, unlocked: [...sim.tech.unlocked] },
        });
        break;
      default:
        break;
    }
  }

  private recordScore(sim: GameSim): void {
    const summary = sim.getScoreSummary();
    if (summary.kills <= 0 && !summary.victory && summary.time < 5) return;
    const names = Array.from(this.clients.values()).map((c) => c.name);
    const name = names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0] || 'Survivor';
    addToLeaderboard({
      name: name.slice(0, 20),
      mode: this.mode,
      time: summary.time,
      wave: summary.wave,
      kills: summary.kills,
      victory: summary.victory,
      at: Date.now(),
    });
  }

  handle(client: Client, msg: ClientMsg): void {
    switch (msg.t) {
      case 'input':
        if (this.started && this.sim) this.sim.setInput(client.id, msg.d);
        break;
      case 'act':
        if (this.started && this.sim) this.sim.action(client.id, msg.a);
        break;
      case 'tech_unlock':
        if (this.started && this.sim && typeof msg.node === 'string') {
          this.sim.unlockTech(client.id, msg.node);
          send(client.ws, { t: 'tech_tree', tech: this.sim.tech });
        }
        break;
      case 'turret_build':
        if (this.started && this.sim) {
          this.sim.buildTurret(client.id, msg.type, Number(msg.x), Number(msg.y));
        }
        break;
      case 'turret_remove':
        if (this.started && this.sim) this.sim.removeTurret(client.id, Number(msg.turretId));
        break;
      case 'wall_build':
        if (this.started && this.sim) {
          this.sim.buildWall(client.id, Number(msg.x), Number(msg.y));
        }
        break;
      case 'shop_buy':
        if (this.started && this.sim && msg.item === 'medkit') {
          this.sim.buyMedkit(client.id);
        }
        break;
      case 'workshop_repair':
        if (
          this.started &&
          this.sim &&
          (msg.kind === 'repair' || msg.kind === 'fixkit' || msg.kind === 'upgrade')
        ) {
          this.sim.repairWorkshop(client.id, msg.kind);
        }
        break;
      case 'chat':
        this.pushChat(client, msg.text);
        break;
      case 'game_mode_vote': {
        if (client.id !== this.hostId || this.started) break;
        this.mode = msg.mode === 'endless' ? 'endless' : 'wave';
        this.targetWaves = clampWaves(msg.targetWaves ?? this.targetWaves);
        this.broadcastMode();
        this.broadcastLobby();
        break;
      }
      case 'ready':
        if (!this.started) {
          client.ready = !!msg.ready || client.id === this.hostId;
          this.broadcastLobby();
        }
        break;
      case 'start':
        if (this.started) {
          if (this.sim?.phase === 'gameover' && client.id === this.hostId) this.restart();
          else if (this.sim?.phase !== 'gameover') send(client.ws, { t: 'error', msg: 'Game already running.' });
          break;
        }
        if (this.canStart(client)) this.start();
        else if (client.id === this.hostId) send(client.ws, { t: 'error', msg: 'All players must be ready.' });
        else send(client.ws, { t: 'error', msg: 'Only the host can start the match.' });
        break;
      case 'kick': {
        if (client.id !== this.hostId || msg.id === this.hostId) break;
        const target = this.clients.get(msg.id);
        if (!target) break;
        send(target.ws, { t: 'closed', reason: 'You were kicked by the host.' });
        this.remove(target);
        try {
          target.ws.close();
        } catch {
          /* ignore */
        }
        break;
      }
      case 'leave':
        this.remove(client);
        break;
      case 'leaderboard_get':
        send(client.ws, {
          t: 'leaderboard',
          entries: getLeaderboard(msg.mode, msg.limit),
        });
        break;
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
    return `room ${this.code} mode=${this.mode} players=${this.clients.size} started=${this.started} age=${Math.round(
      (Date.now() - this.createdAt) / 1000,
    )}s`;
  }
}

export const rooms = new Map<string, Room>();
