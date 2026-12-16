import Phaser from 'phaser';
import {
  TURRET_DEFS,
  MAX_WALLS,
  WALL_COST,
  WALL_LENGTH,
  WALL_THICKNESS,
  WORKSHOP_INTERACT_RANGE,
  WORKSHOP_RADIUS,
  activeTurretPlatforms,
  circleClearOfWalls,
  dungeonFromWire,
  segmentDistance,
  wallAngleForPlayer,
  wallSegment,
  type Dungeon,
  type GameEvent,
  type GameMode,
  type ServerMsg,
  type Snapshot,
  type TechState,
  type TurretType,
  TECH_MAP,
} from '../../shared/src/index';
import { type Sampled, SnapshotBuffer } from './view';
import { Sfx } from './audio';
import { Net } from './net';
import { UI, type UICallbacks } from './ui';
import { GameScene } from './scenes/GameScene';

export class App {
  ui!: UI;
  private buffer = new SnapshotBuffer();
  private net: Net;
  private sfx = new Sfx();
  private scene!: GameScene;
  game!: Phaser.Game;

  playerId = '';
  roomCode = '';
  isHost = false;
  started = false;
  mode: GameMode = 'wave';
  targetWaves = 10;
  tech: TechState = { points: 0, unlocked: ['core'] };
  dungeon: Dungeon | null = null;
  private techSig = '';
  private gameOverShown = false;
  private lastRequestedLb: GameMode = 'wave';
  private lastShotSfx = 0;
  private lastDenySfx = 0;
  private leaving = false;
  private reconnectTimer = 0;

  constructor() {
    const callbacks: UICallbacks = {
      create: (name, mode, waves) => this.createRoom(name, mode, waves),
      join: (code, name) => this.joinRoom(code, name),
      leave: () => this.leaveRoom(true),
      ready: (value) => this.net.send({ t: 'ready', ready: value }),
      start: () => this.net.send({ t: 'start' }),
      kick: (id) => this.net.send({ t: 'kick', id }),
      chat: (text) => this.net.send({ t: 'chat', text }),
      setMode: (mode, waves) => this.net.send({ t: 'game_mode_vote', mode, targetWaves: waves }),
      unlockTech: (node) => this.net.send({ t: 'tech_unlock', node }),
      removeTurret: (id) => this.net.send({ t: 'turret_remove', turretId: id }),
      repairTurret: () => this.net.send({ t: 'act', a: 'repair' }),
      workshop: (kind) => this.net.send({ t: 'workshop_repair', kind }),
      shopMedkit: () => this.net.send({ t: 'shop_buy', item: 'medkit' }),
      shopWall: () => this.buyWall(),
      shopTurret: (type) => this.buyTurret(type),
      leaderboard: (mode) => {
        this.lastRequestedLb = mode;
        this.net.send({ t: 'leaderboard_get', mode, limit: 50 });
      },
      retry: () => this.retry(),
      quit: () => this.leaveRoom(true),
    };
    this.ui = new UI(callbacks);

    this.scene = new GameScene(this);
    this.game = new Phaser.Game({
      type: Phaser.WEBGL,
      parent: 'game-root',
      backgroundColor: '#050607',
      pixelArt: true,
      roundPixels: true,
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.NO_CENTER,
        width: window.innerWidth,
        height: window.innerHeight,
      },
      render: {
        antialias: false,
        pixelArt: true,
        roundPixels: true,
        powerPreference: 'high-performance',
      },
      scene: [this.scene],
    });

    this.net = new Net({
      onMsg: (msg) => this.onMsg(msg),
      onOpen: () => {
        this.net.ping();
        if (!this.started) this.ui.setMenuError('');
      },
      onClose: () => {
        if (this.leaving) return;
        this.resetSession();
        this.ui.showMenu('DISCONNECTED FROM THE SERVER. RETRYING…');
        if (!this.reconnectTimer) {
          this.reconnectTimer = window.setTimeout(() => {
            this.reconnectTimer = 0;
            this.net.connect();
          }, 1500);
        }
      },
    });
    this.net.connect();

    const wake = (): void => this.sfx.ensure();
    document.addEventListener('pointerdown', wake, { once: true });
    document.addEventListener('keydown', wake, { once: true });
    window.setInterval(() => this.net.ping(), 3000);

    this.ui.showMenu();
  }

  // ------------------------------------------------------------- lifecycle

  private createRoom(name: string, mode: GameMode, waves: number): void {
    this.ui.setMenuError('');
    this.net.send({ t: 'create', name, mode, targetWaves: waves });
  }

  private joinRoom(code: string, name: string): void {
    if (code.length !== 4) {
      this.ui.setMenuError('ROOM CODES ARE 4 CHARACTERS.');
      return;
    }
    this.net.send({ t: 'join', code, name });
  }

  leaveRoom(showMenu: boolean): void {
    this.leaving = true;
    this.net.send({ t: 'leave' });
    this.resetSession();
    this.scene.endMatch();
    if (showMenu) this.ui.showMenu();
    this.leaving = false;
  }

  private resetSession(): void {
    this.started = false;
    this.roomCode = '';
    this.isHost = false;
    this.playerId = '';
    this.tech = { points: 0, unlocked: ['core'] };
    this.techSig = '';
    this.gameOverShown = false;
    this.buffer.clear();
    this.dungeon = null;
    this.scene.endMatch();
    document.getElementById('game-root')?.classList.remove('active');
  }

  private retry(): void {
    this.net.send({ t: 'start' });
  }

  // ---------------------------------------------------------------- helpers

  sample(now: number): Sampled | null {
    return this.buffer.sample(now, 95);
  }

  get latest(): Snapshot | null {
    return this.buffer.latest;
  }

  sendInput(d: { moveX: number; moveY: number; angle: number; fire: boolean }): void {
    this.net.send({ t: 'input', d });
  }

  sendAction(a: 'reload' | 'operate' | 'repair'): void {
    this.net.send({ t: 'act', a });
  }

  isTyping(): boolean {
    return this.ui.isTyping();
  }

  isOverlayOpen(): boolean {
    return this.ui.isOverlayOpen();
  }

  private nearWorkshop(me: Snapshot['players'][number], snap: Snapshot): boolean {
    return (
      !me.dead &&
      Math.hypot(me.x - snap.workshop.x, me.y - snap.workshop.y) <= WORKSHOP_INTERACT_RANGE
    );
  }

  /** Buy a turret from the workshop tab and place it on the next free active pad. */
  private buyTurret(type: TurretType): void {
    const snap = this.buffer.latest;
    const me = snap?.players.find((p) => p.id === this.playerId);
    const def = TURRET_DEFS[type];
    if (!snap || !me || !def) return;
    if (!this.nearWorkshop(me, snap)) {
      this.ui.toast('WALK INTO THE WORKSHOP TO BUY DEFENCES', 'error');
      return;
    }
    if (!this.tech.unlocked.includes(def.unlock)) {
      this.ui.toast('TURRET LOCKED — UNLOCK IT IN THE TECH TREE', 'error');
      return;
    }
    if (snap.scrap < def.cost) {
      this.ui.toast('NOT ENOUGH TEAM SCRAP', 'error');
      return;
    }
    const pads = activeTurretPlatforms(snap.workshop.x, snap.workshop.y, this.tech.unlocked);
    const free = pads.find(
      (pad) => !snap.turrets.some((t) => Math.hypot(t.x - pad.x, t.y - pad.y) < 50),
    );
    if (!free) {
      this.ui.toast('NO FREE TURRET PLATFORM — UNLOCK MORE IN THE TECH TREE', 'error');
      return;
    }
    this.net.send({ t: 'turret_build', type, x: Math.round(free.x), y: Math.round(free.y) });
  }

  /** Buy a barricade and place it just outside the workshop ring. */
  private buyWall(): void {
    const snap = this.buffer.latest;
    const me = snap?.players.find((p) => p.id === this.playerId);
    const dungeon = this.dungeon;
    if (!snap || !me || !dungeon) return;
    if (!this.nearWorkshop(me, snap)) {
      this.ui.toast('WALK INTO THE WORKSHOP TO BUY DEFENCES', 'error');
      return;
    }
    if (!this.tech.unlocked.includes('shop_wall') || snap.walls.length >= MAX_WALLS) {
      this.ui.toast('WALLS UNAVAILABLE', 'error');
      return;
    }
    if (snap.scrap < WALL_COST) {
      this.ui.toast('NOT ENOUGH TEAM SCRAP', 'error');
      return;
    }
    const ws = snap.workshop;
    const baseAngle = Math.atan2(me.y - ws.y, me.x - ws.x);
    const angle = wallAngleForPlayer(me.angle);
    const radius = WORKSHOP_RADIUS + 38;
    const pads = activeTurretPlatforms(ws.x, ws.y, this.tech.unlocked);
    for (let i = 0; i <= 24; i++) {
      const offset = i === 0 ? 0 : (i % 2 === 1 ? 1 : -1) * Math.ceil(i / 2) * 0.24;
      const a = baseAngle + offset;
      const x = Math.round(ws.x + Math.cos(a) * radius);
      const y = Math.round(ws.y + Math.sin(a) * radius);
      if (Math.hypot(x - me.x, y - me.y) > 400) continue;
      if (!circleClearOfWalls(dungeon, x, y, 18)) continue;
      if (pads.some((pad) => Math.hypot(x - pad.x, y - pad.y) < 46)) continue;
      const seg = wallSegment(x, y, angle, WALL_LENGTH);
      let blocked = false;
      for (const w of snap.walls) {
        const other = wallSegment(w.x, w.y, w.angle, WALL_LENGTH);
        if (segmentDistance(seg, other) < WALL_THICKNESS + 10) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      this.net.send({ t: 'wall_build', x, y });
      return;
    }
    this.ui.toast('NO ROOM TO PLACE A WALL AROUND THE WORKSHOP', 'error');
  }

  // ------------------------------------------------------------------- net

  private onMsg(msg: ServerMsg): void {
    switch (msg.t) {
      case 'joined':
        this.playerId = msg.playerId;
        this.roomCode = msg.code;
        this.isHost = msg.host;
        break;
      case 'lobby':
        this.roomCode = msg.code;
        this.isHost = msg.host === this.playerId;
        this.mode = msg.mode;
        this.targetWaves = msg.targetWaves;
        if (!this.started) {
          this.ui.showLobby(
            {
              code: msg.code,
              host: msg.host,
              players: msg.players,
              mode: msg.mode,
              targetWaves: msg.targetWaves,
            },
            this.playerId,
            this.isHost,
          );
        }
        break;
      case 'error':
        if (this.started) this.ui.toast(msg.msg, 'error');
        else this.ui.setMenuError(msg.msg);
        break;
      case 'started': {
        this.started = true;
        this.mode = msg.mode;
        this.targetWaves = msg.targetWaves;
        this.gameOverShown = false;
        this.tech = { points: 0, unlocked: ['core'] };
        this.techSig = '';
        this.buffer.clear();
        this.dungeon = null;
        this.ui.closeGameOver();
        this.ui.showGame();
        this.scene.endMatch();
        this.sfx.ensure();
        break;
      }
      case 'dungeon_map': {
        this.dungeon = dungeonFromWire(msg.map);
        if (this.started) this.scene.startMatch(this.dungeon);
        break;
      }
      case 'snap':
        this.onSnapshot(msg.s);
        break;
      case 'chat':
        this.ui.addChat(msg.msg);
        break;
      case 'closed':
        this.resetSession();
        this.ui.showMenu(msg.reason || 'CONNECTION CLOSED.');
        break;
      case 'leaderboard': {
        this.ui.setLeaderboard(msg.entries, this.lastRequestedLb);
        if (this.ui.gameOverOpen) this.ui.setGameOverBoard(msg.entries);
        break;
      }
      case 'zombie_strength': {
        this.ui.toast(
          `ZOMBIES ARE NOW ${msg.percent}% STRENGTH`,
          'strength',
          `${msg.mult.toFixed(2)}× HP · ${msg.mult.toFixed(2)}× DAMAGE`,
        );
        this.sfx.strength();
        break;
      }
      case 'wave_start':
        this.ui.toast(`WAVE ${msg.wave} INCOMING`, 'wave', `${msg.total} ZOMBIES`);
        this.sfx.wave();
        break;
      case 'wave_end':
        this.ui.toast(`WAVE ${msg.wave} CLEARED`, 'good', 'REGROUP · REPAIR · RESEARCH');
        this.sfx.victory();
        break;
      case 'tech_tree':
        this.setTech(msg.tech);
        break;
      case 'tech_unlocked': {
        this.setTech(msg.tech);
        const node = TECH_MAP[msg.node];
        this.ui.toast(`${node ? node.name : msg.node} RESEARCHED`, 'good');
        this.sfx.build();
        break;
      }
      case 'game_mode_set':
        this.mode = msg.mode;
        this.targetWaves = msg.targetWaves;
        this.ui.setModeState(msg.mode, msg.targetWaves);
        break;
      case 'pong':
        this.net.latency = performance.now() - msg.ts;
        break;
      default:
        break;
    }
  }

  private setTech(tech: TechState): void {
    this.tech = { points: tech.points, unlocked: [...tech.unlocked] };
    this.techSig = `${tech.points}:${tech.unlocked.join(',')}`;
    this.ui.updateTech(this.tech);
    this.scene.selectionChanged();
  }

  private onSnapshot(snap: Snapshot): void {
    this.buffer.push(snap);
    this.mode = snap.gameMode;
    const sig = `${snap.tech.points}:${snap.tech.unlocked.join(',')}`;
    if (sig !== this.techSig) {
      this.tech = { points: snap.tech.points, unlocked: [...snap.tech.unlocked] };
      this.techSig = sig;
      this.ui.updateTech(this.tech);
    }
    this.ui.updateHUD(snap, this.tech);
    this.handleEvents(snap.events, snap);

    if (snap.phase === 'gameover' && !this.gameOverShown) {
      this.gameOverShown = true;
      this.lastRequestedLb = snap.gameMode;
      this.net.send({ t: 'leaderboard_get', mode: snap.gameMode, limit: 50 });
      // The server records the score ~1.5s after game over; refresh once it is written.
      window.setTimeout(() => {
        this.net.send({ t: 'leaderboard_get', mode: snap.gameMode, limit: 50 });
      }, 2200);
      this.ui.showGameOver(snap, this.isHost, this.ui.leaderboard);
      this.ui.toast(
        snap.victory ? 'WORKSHOP SAVED' : 'WORKSHOP DESTROYED',
        snap.victory ? 'good' : 'danger',
        snap.victory ? 'ALL WAVES CLEARED' : 'THE HORDE BROKE THROUGH',
      );
      if (snap.victory) this.sfx.victory();
      else this.sfx.gameover();
      this.pointerReset();
    }
  }

  private pointerReset(): void {
    this.scene.input.manager.activePointer.reset();
  }

  private handleEvents(events: GameEvent[], snap: Snapshot): void {
    const self = snap.you;
    const now = performance.now();
    for (const ev of events) {
      switch (ev.k) {
        case 'shot':
          this.scene.fx.shot(ev.x, ev.y, ev.x2, ev.y2, ev.color, 2);
          if (ev.p === self || now - this.lastShotSfx > 70) {
            this.lastShotSfx = now;
            this.sfx.shot();
          }
          break;
        case 'turret_shot':
          this.scene.fx.turretShot(ev.x, ev.y, ev.x2, ev.y2, ev.color);
          if (now - this.lastShotSfx > 90) {
            this.lastShotSfx = now;
            if (ev.type === 'heavy') this.sfx.heavy();
            else this.sfx.turret();
          }
          break;
        case 'flame':
          this.scene.fx.flame(ev.x, ev.y, ev.radius);
          break;
        case 'arc':
          this.scene.fx.arc(ev.x1, ev.y1, ev.x2, ev.y2);
          break;
        case 'hit':
          this.scene.fx.hit(ev.x, ev.y);
          break;
        case 'kill':
          this.scene.fx.kill(ev.x, ev.y, ev.tier, ev.pts);
          this.sfx.kill();
          break;
        case 'friendly':
          this.scene.fx.floatText(ev.x, ev.y, 'FRIENDLY FIRE!', 0xff5a4a);
          break;
        case 'build':
          this.scene.fx.floatText(ev.x, ev.y - 20, 'TURRET ONLINE', 0x7dffb0);
          this.sfx.build();
          break;
        case 'wall_build':
          this.scene.fx.floatText(ev.x, ev.y - 20, 'BARRICADE BUILT', 0xffb347);
          this.sfx.build();
          break;
        case 'wall_down':
          this.scene.fx.floatText(ev.x, ev.y - 20, 'BARRICADE DOWN', 0xff5a4a);
          break;
        case 'repair':
          this.scene.fx.floatText(ev.x, ev.y - 20, 'REPAIRED', 0x7dffb0);
          break;
        case 'pickup': {
          const kind = ev.kind ?? 'tech';
          const amount = ev.amount ?? 0;
          if (kind === 'scrap') {
            this.scene.fx.floatText(ev.x, ev.y - 12, `+${amount} SCRAP`, 0xffb347);
          } else if (kind === 'ammo') {
            this.scene.fx.floatText(ev.x, ev.y - 12, `+${amount} AMMO`, 0xa8d86a);
          } else if (kind === 'medkit') {
            this.scene.fx.floatText(ev.x, ev.y - 12, `+${amount} HP`, 0x7dffb0);
          } else {
            this.scene.fx.floatText(ev.x, ev.y - 12, '+1 TECH', 0xff7fd0);
          }
          this.sfx.pickup();
          break;
        }
        case 'deny':
          if (now - this.lastDenySfx > 220) {
            this.lastDenySfx = now;
            this.sfx.deny();
          }
          this.scene.fx.floatText(ev.x, ev.y - 24, 'DENIED', 0xff5a4a);
          break;
        case 'down':
          this.scene.fx.floatText(ev.x, ev.y - 24, 'DOWN', 0xff5a4a);
          if (ev.p === self) this.ui.toast('YOU ARE DOWN — RESPAWNING AT THE WORKSHOP', 'danger');
          break;
        case 'respawn':
          this.scene.fx.floatText(ev.x, ev.y - 24, 'BACK IN THE FIGHT', 0x7dffb0);
          break;
        case 'workshop_hit':
          break;
        case 'strength':
        case 'wave_start':
        case 'wave_end':
        case 'tech_unlocked':
        case 'gameover':
          break;
        default:
          break;
      }
    }
  }
}
