import Phaser from 'phaser';
import {
  ARENA_CX,
  ARENA_CY,
  ARENA_H,
  ARENA_W,
  BASE_FLASH_RADIUS,
  stepPlayer,
  type GameEvent,
  type InputState,
  type InteractableSnap,
  type PlayerSnap,
  type PowerUpType,
  type Snapshot,
  type ZombieSnap,
  upgradeTotalLevel,
  upgradeMaxTotal,
  UPGRADE_MAP,
} from '../../../shared/src/index';
import type { App } from '../app';
import { sfx } from '../audio';
import type { NetClient } from '../net';
import type { GameSim } from '../../../shared/src/index';
import { SnapshotBuffer, type Sampled } from '../view';

export interface ArenaData {
  mode: 'solo' | 'coop';
  sim?: GameSim;
  net?: NetClient;
  selfId: string;
  app: App;
}

interface LocalTracer {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
}

interface MachineView {
  img: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  last: string;
}

const POWERUP_NAMES: Record<PowerUpType, string> = {
  maxammo: 'MAX AMMO',
  instakill: 'INSTA-KILL',
  doublepoints: 'DOUBLE POINTS',
  nuke: 'NUKE',
  firesale: 'FIRE SALE',
  bonuspoints: 'BONUS POINTS',
};

function playerKey(id: string, self: boolean): string {
  if (self) return 'player_self';
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997;
  return 'player_' + (h % 6);
}

export class ArenaScene extends Phaser.Scene {
  private app!: App;
  private mode: 'solo' | 'coop' = 'solo';
  private sim?: GameSim;
  private net?: NetClient;
  private selfId = 'me';

  private buffer = new SnapshotBuffer();
  private soloAcc = 0;
  private sendAcc = 0;
  private hudAt = 0;
  private fps = 60;
  private fpsAcc = 0;
  private fpsFrames = 0;

  private selfPos = { x: ARENA_CX, y: ARENA_CY };
  private camPos = { x: ARENA_CX, y: ARENA_CY };
  private localAim = 0;

  private lastSnap: Snapshot | null = null;
  private lastSelf: PlayerSnap | null = null;
  private prevHp = 0;

  private keys!: Record<string, Phaser.Input.Keyboard.Key>;

  private playerSprites = new Map<string, { img: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text }>();
  private zombieSprites = new Map<number, Phaser.GameObjects.Image>();
  private pickupSprites = new Map<number, Phaser.GameObjects.Container>();
  private machines = new Map<string, MachineView>();
  private tracers: LocalTracer[] = [];
  private tracerG!: Phaser.GameObjects.Graphics;
  private flashImg!: Phaser.GameObjects.Image;
  private darkG!: Phaser.GameObjects.Graphics;
  private vignette!: Phaser.GameObjects.Image;
  private wallG!: Phaser.GameObjects.Graphics;

  constructor() {
    super('ArenaScene');
  }

  init(data: ArenaData): void {
    this.mode = data.mode;
    this.sim = data.sim;
    this.net = data.net;
    this.selfId = data.selfId;
    this.app = data.app;
  }

  create(): void {
    this.app.scene = this;
    this.buffer.clear();
    this.lastSnap = null;
    this.lastSelf = null;
    this.prevHp = 0;
    this.soloAcc = 0;
    this.sendAcc = 0;

    this.playerSprites.forEach((s) => {
      s.img.destroy();
      s.label.destroy();
    });
    this.playerSprites.clear();
    this.zombieSprites.forEach((s) => s.destroy());
    this.zombieSprites.clear();
    this.pickupSprites.forEach((c) => c.destroy());
    this.pickupSprites.clear();
    this.machines.forEach((m) => {
      m.img.destroy();
      m.label.destroy();
    });
    this.machines.clear();

    const simPlayer = this.sim?.players.get(this.selfId);
    this.selfPos = { x: simPlayer?.x ?? ARENA_CX, y: simPlayer?.y ?? ARENA_CY };
    this.camPos = { ...this.selfPos };

    this.game.canvas.style.cursor = 'crosshair';
    this.events.once('shutdown', () => {
      this.game.canvas.style.cursor = 'default';
      if (this.app.scene === this) this.app.scene = null;
    });

    this.buildWorld();

    this.tracerG = this.add.graphics().setDepth(30);
    this.darkG = this.add.graphics().setScrollFactor(0).setDepth(999);
    this.flashImg = this.add
      .image(0, 0, 'flash')
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(1000);
    this.vignette = this.add
      .image(0, 0, 'vignette')
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(998)
      .setAlpha(0.9);

    const cam = this.cameras.main;
    cam.setBounds(0, 0, ARENA_W, ARENA_H);
    cam.setBackgroundColor('#070a09');
    cam.centerOn(this.camPos.x, this.camPos.y);

    const keyboard = this.input.keyboard;
    if (keyboard) {
      this.keys = keyboard.addKeys('W,A,S,D,R,E,ONE,TWO,THREE') as Record<
        string,
        Phaser.Input.Keyboard.Key
      >;
      keyboard.addCapture(['W', 'A', 'S', 'D', 'R', 'E', 'ONE', 'TWO', 'THREE']);
    } else {
      this.keys = {};
    }
    this.input.mouse?.disableContextMenu();

    this.app.ui.hideUpgrade();
  }

  private buildWorld(): void {
    this.add
      .tileSprite(ARENA_CX, ARENA_CY, ARENA_W, ARENA_H, 'floor')
      .setDepth(-100);

    this.wallG = this.add.graphics().setDepth(-90);
    this.wallG.lineStyle(10, 0x0c1210, 1);
    this.wallG.strokeRect(6, 6, ARENA_W - 12, ARENA_H - 12);
    this.wallG.lineStyle(2, 0x2a3b33, 0.9);
    this.wallG.strokeRect(14, 14, ARENA_W - 28, ARENA_H - 28);

    // subtle decorative rings around the machine plaza
    this.wallG.lineStyle(2, 0x1e2c26, 0.7);
    this.wallG.strokeCircle(ARENA_CX, ARENA_CY, 430);
    this.wallG.lineStyle(1, 0x18241f, 0.5);
    this.wallG.strokeCircle(ARENA_CX, ARENA_CY, 640);

    // rubble speckles
    for (let i = 0; i < 120; i++) {
      const x = 40 + Math.random() * (ARENA_W - 80);
      const y = 40 + Math.random() * (ARENA_H - 80);
      const r = 4 + Math.random() * 16;
      this.wallG.fillStyle(0x0d1411, 0.5);
      this.wallG.fillCircle(x, y, r);
    }

    // corner accents
    const c = 70;
    this.wallG.lineStyle(4, 0xe8392b, 0.32);
    const corners: [number, number, number, number][] = [
      [20, 20, 1, 1],
      [ARENA_W - 20, 20, -1, 1],
      [20, ARENA_H - 20, 1, -1],
      [ARENA_W - 20, ARENA_H - 20, -1, -1],
    ];
    for (const [x, y, sx, sy] of corners) {
      this.wallG.beginPath();
      this.wallG.moveTo(x, y + sy * c);
      this.wallG.lineTo(x, y);
      this.wallG.lineTo(x + sx * c, y);
      this.wallG.strokePath();
    }
  }

  // ------------------------------------------------------------ network

  onNetworkSnapshot(snap: Snapshot): void {
    this.buffer.push(snap, performance.now());
    this.handleSnapshot(snap);
  }

  private handleSnapshot(snap: Snapshot): void {
    this.lastSnap = snap;
    const self = snap.players.find((p) => p.id === this.selfId) ?? null;
    this.lastSelf = self;

    if (self) {
      if (this.mode === 'coop' && !self.dead && !self.downed) {
        const d = Math.hypot(self.x - this.selfPos.x, self.y - this.selfPos.y);
        if (d > 90) {
          this.selfPos.x = self.x;
          this.selfPos.y = self.y;
        } else {
          this.selfPos.x += (self.x - this.selfPos.x) * 0.14;
          this.selfPos.y += (self.y - this.selfPos.y) * 0.14;
        }
      } else {
        this.selfPos.x = self.x;
        this.selfPos.y = self.y;
      }
      if (this.prevHp > 0 && self.hp < this.prevHp - 0.5) {
        this.app.ui.damageFlash();
        sfx.hit(0.5);
      }
      this.prevHp = self.hp;
    }

    for (const e of snap.events) this.handleEvent(e, snap);

    if (snap.phase === 'gameover' && self) {
      this.app.gameOver(
        {
          name: self.name,
          wave: snap.wave,
          points: self.points,
          kills: self.kills,
          level: self.level,
          at: Date.now(),
        },
        snap,
      );
    }
  }

  private handleEvent(e: GameEvent, snap: Snapshot): void {
    const dist = (x: number, y: number): number => Math.hypot(x - this.selfPos.x, y - this.selfPos.y);
    const vol = (x: number, y: number): number =>
      Phaser.Math.Clamp(1 - dist(x, y) / 1300, 0.04, 1);

    switch (e.k) {
      case 'shot': {
        const v = vol(e.x, e.y);
        const pitch = e.w === 'raygun' ? 620 : e.w === 'ptrs' ? 110 : 240;
        sfx.shoot(v * (e.p === this.selfId ? 1 : 0.8), pitch);
        if (e.p === this.selfId) {
          const len = 460;
          this.tracers.push({
            x1: this.selfPos.x,
            y1: this.selfPos.y,
            x2: this.selfPos.x + Math.cos(this.localAim) * len,
            y2: this.selfPos.y + Math.sin(this.localAim) * len,
            life: 0.07,
          });
          this.muzzle(this.selfPos.x, this.selfPos.y, this.localAim);
        }
        break;
      }
      case 'hit': {
        if (dist(e.x, e.y) < 1100) {
          this.burst(e.x, e.y, 'blood', 3);
          sfx.hit(vol(e.x, e.y));
        }
        break;
      }
      case 'kill': {
        if (dist(e.x, e.y) < 1100) {
          this.burst(e.x, e.y, 'blood', e.tier === 'baby' ? 3 : 6);
          sfx.kill(vol(e.x, e.y));
          if (e.p === this.selfId) this.popText(e.x, e.y, `+${e.pts}`, '#ffd24a');
        }
        break;
      }
      case 'buy':
        this.app.ui.toast(`Bought ${e.label}`);
        sfx.buy();
        break;
      case 'deny':
        if (dist(e.x, e.y) < 400) {
          this.app.ui.toast('Not enough points', true);
          sfx.deny();
        }
        break;
      case 'levelup':
        if (e.p === this.selfId) {
          sfx.levelup();
          this.app.ui.toast('LEVEL UP — choose an upgrade');
        }
        break;
      case 'down': {
        const p = snap.players.find((pl) => pl.id === e.p);
        this.app.ui.toast(`${p?.name ?? 'A survivor'} is down!`, true);
        sfx.down();
        break;
      }
      case 'revive': {
        const p = snap.players.find((pl) => pl.id === e.p);
        this.app.ui.toast(`${p?.name ?? 'A survivor'} revived`);
        sfx.revive();
        break;
      }
      case 'powerup':
        this.app.ui.toast(POWERUP_NAMES[e.type] ?? e.type);
        sfx.powerup();
        break;
      case 'wave':
        this.app.ui.toast(`WAVE ${e.n}`);
        sfx.wave();
        break;
      case 'gameover':
        sfx.gameover();
        break;
      case 'shop_open':
        if (e.playerId === this.selfId) {
          this.app.ui.showShop();
        }
        break;
    }
  }

  // -------------------------------------------------------------- input

  private readInput(): InputState {
    const k = this.keys;
    let mx = 0;
    let my = 0;
    if (k.A?.isDown) mx -= 1;
    if (k.D?.isDown) mx += 1;
    if (k.W?.isDown) my -= 1;
    if (k.S?.isDown) my += 1;

    const ptr = this.input.activePointer;
    let angle = this.localAim;
    const world = ptr.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
    if (world) {
      angle = Math.atan2(world.y - this.selfPos.y, world.x - this.selfPos.x);
    }
    const fire = ptr.leftButtonDown() && this.lastSelf != null && !this.lastSelf.downed && !this.lastSelf.dead;
    return { moveX: mx, moveY: my, angle, fire };
  }

  private act(a: 'reload' | 'interact' | 'switch', v?: number): void {
    if (this.mode === 'solo' && this.sim) {
      this.sim.action(this.selfId, a, v);
    } else {
      this.net?.act(a, v);
    }
  }

  // --------------------------------------------------------------- loop

  update(time: number, delta: number): void {
    if (!this.app || !this.app.gameRunning) return;
    if (!this.sys || !this.sys.isActive() || !this.cameras || !this.cameras.main) return;
    const dt = Math.min(0.05, delta / 1000);

    this.fpsAcc += dt;
    this.fpsFrames++;
    if (this.fpsAcc > 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsAcc);
      this.fpsAcc = 0;
      this.fpsFrames = 0;
    }

    const input = this.readInput();
    this.localAim = input.angle;

    if (this.mode === 'solo' && this.sim) {
      this.sim.setInput(this.selfId, input);
      this.soloAcc += dt;
      const step = 1 / 30;
      let guard = 0;
      while (this.soloAcc >= step && guard < 5) {
        this.sim.tick(step);
        this.soloAcc -= step;
        guard++;
        const snap = this.sim.snapshotFor(this.selfId);
        this.buffer.push(snap, performance.now());
        this.handleSnapshot(snap);
        if (this.lastSnap?.phase === 'gameover') break;
      }
    }

    if (this.mode === 'coop' && this.net) {
      this.sendAcc += dt;
      if (this.sendAcc >= 0.05) {
        this.sendAcc = 0;
        this.net.input(input);
      }
      if (this.lastSelf && !this.lastSelf.downed && !this.lastSelf.dead) {
        stepPlayer(this.selfPos, input.moveX, input.moveY, 250, dt);
        this.selfPos.x = Phaser.Math.Clamp(this.selfPos.x, 30, ARENA_W - 30);
        this.selfPos.y = Phaser.Math.Clamp(this.selfPos.y, 30, ARENA_H - 30);
      }
    }

    this.handleActions();

    if (!this.app.gameRunning || !this.cameras.main) return;

    const delay = this.mode === 'coop' ? 100 : 0;
    const sample = this.buffer.sample(performance.now(), delay);
    this.camPos.x += (this.selfPos.x - this.camPos.x) * Math.min(1, dt * 14);
    this.camPos.y += (this.selfPos.y - this.camPos.y) * Math.min(1, dt * 14);
    this.cameras.main.centerOn(this.camPos.x, this.camPos.y);

    if (sample) {
      this.renderSample(sample, dt);
      this.updatePromptAndHud(sample);
    }

    this.updateDarkness();
  }

  private handleActions(): void {
    const k = this.keys;
    if (!k.R) return;

    const self = this.lastSelf;
    if (self?.pending) {
      if (Phaser.Input.Keyboard.JustDown(k.ONE)) this.app.chooseUpgrade(self.pending[0]?.id ?? '');
      if (Phaser.Input.Keyboard.JustDown(k.TWO)) this.app.chooseUpgrade(self.pending[1]?.id ?? '');
      if (Phaser.Input.Keyboard.JustDown(k.THREE)) this.app.chooseUpgrade(self.pending[2]?.id ?? '');
      return;
    }

    if (Phaser.Input.Keyboard.JustDown(k.R)) {
      this.act('reload');
      sfx.reload();
    }
    if (Phaser.Input.Keyboard.JustDown(k.E)) this.act('interact');
    if (Phaser.Input.Keyboard.JustDown(k.ONE)) this.act('switch', 0);
    if (Phaser.Input.Keyboard.JustDown(k.TWO)) this.act('switch', 1);
  }

  // ------------------------------------------------------------ render

  private renderSample(sample: Sampled, dt: number): void {
    const selfId = this.selfId;
    const seenPlayers = new Set<string>();

    for (const p of sample.players) {
      seenPlayers.add(p.id);
      const isSelf = p.id === selfId;
      const key = playerKey(p.id, isSelf);
      let entry = this.playerSprites.get(p.id);
      if (!entry) {
        const img = this.add.image(p.x, p.y, key).setDepth(20);
        const label = this.add
          .text(p.x, p.y - 30, isSelf ? 'you' : p.name, {
            fontFamily: 'ui-monospace, Consolas, monospace',
            fontSize: '10px',
            color: isSelf ? '#ffe08a' : '#b9cfc3',
          })
          .setOrigin(0.5)
          .setDepth(26);
        entry = { img, label };
        this.playerSprites.set(p.id, entry);
      }
      if (entry.img.texture.key !== key) entry.img.setTexture(key);
      const px = isSelf ? this.selfPos.x : p.x;
      const py = isSelf ? this.selfPos.y : p.y;
      entry.img.setPosition(px, py);
      entry.img.setRotation(isSelf ? this.localAim : p.angle);
      entry.img.setAlpha(p.dead ? 0.18 : p.downed ? 0.55 : 1);
      if (p.downed) entry.img.setTint(0xff8a7a);
      else entry.img.clearTint();
      entry.label.setPosition(px, py - 30);
      entry.label.setText(p.dead ? `${p.name} (dead)` : p.downed ? `${p.name} DOWN` : isSelf ? 'you' : p.name);
      entry.label.setColor(p.downed ? '#ff8f83' : isSelf ? '#ffe08a' : '#b9cfc3');
      entry.label.setVisible(!p.dead);
      entry.img.setDepth(p.downed ? 19 : 20);
    }
    for (const [id, entry] of this.playerSprites) {
      if (!seenPlayers.has(id)) {
        entry.img.destroy();
        entry.label.destroy();
        this.playerSprites.delete(id);
      }
    }

    const seenZ = new Set<number>();
    for (const z of sample.zombies) {
      seenZ.add(z.id);
      let img = this.zombieSprites.get(z.id);
      const key = 'z_' + z.tier;
      if (!img) {
        img = this.add.image(z.x, z.y, key).setDepth(10);
        this.zombieSprites.set(z.id, img);
      }
      img.setTexture(key);
      img.setPosition(z.x, z.y);
      img.setRotation(Math.atan2(this.selfPos.y - z.y, this.selfPos.x - z.x));
      if (z.hit > 0) img.setTintFill(0xffffff);
      else img.clearTint();
    }
    for (const [id, img] of this.zombieSprites) {
      if (!seenZ.has(id)) {
        img.destroy();
        this.zombieSprites.delete(id);
      }
    }

    this.renderPickups(sample.snap);
    this.renderMachines(sample.snap.interactables);
    this.renderTracers(sample.snap, dt);
  }

  private renderPickups(snap: Snapshot): void {
    const seen = new Set<number>();
    for (const pu of snap.pickups) {
      seen.add(pu.id);
      let c = this.pickupSprites.get(pu.id);
      if (!c) {
        c = this.add.container(pu.x, pu.y).setDepth(8);
        const orb = this.add.image(0, 0, 'orb_' + pu.type);
        const icon = this.add.image(0, 0, 'icon_' + pu.type).setScale(1);
        c.add([orb, icon]);
        this.pickupSprites.set(pu.id, c);
      }
      c.setPosition(pu.x, pu.y + Math.sin(this.time.now / 240 + pu.id) * 3);
      c.setAlpha(pu.ttl < 5 && Math.floor(this.time.now / 140) % 2 === 0 ? 0.4 : 1);
    }
    for (const [id, c] of this.pickupSprites) {
      if (!seen.has(id)) {
        c.destroy();
        this.pickupSprites.delete(id);
      }
    }
  }

  private renderMachines(list: InteractableSnap[]): void {
    for (const it of list) {
      let m = this.machines.get(it.id);
      if (!m) {
        const key =
          it.kind === 'shop'
            ? 'machine_shop'
            : 'machine_' + it.kind;
        const img = this.add.image(it.x, it.y, key).setDepth(5).setScale(1.15);
        const label = this.add
          .text(it.x, it.y - 56, '', {
            fontFamily: 'ui-monospace, Consolas, monospace',
            fontSize: '11px',
            align: 'center',
            color: '#d7e4dc',
            backgroundColor: 'rgba(6,10,8,0.65)',
            padding: { x: 5, y: 3 },
          })
          .setOrigin(0.5, 1)
          .setDepth(25);
        m = { img, label, last: '' };
        this.machines.set(it.id, m);
      }
      const text = `${it.label}\n${it.cost} pts`;
      if (m.last !== text) {
        m.label.setText(text);
        m.last = text;
      }
    }
  }

  private renderTracers(snap: Snapshot, dt: number): void {
    this.tracerG.clear();
    for (const b of snap.bullets) {
      if (b.owner === this.selfId) continue;
      this.tracerG.lineStyle(2, 0xffe9a8, 0.9 * b.t);
      this.tracerG.beginPath();
      this.tracerG.moveTo(b.x1, b.y1);
      this.tracerG.lineTo(b.x2, b.y2);
      this.tracerG.strokePath();
    }

    for (const t of this.tracers) {
      t.life -= dt;
      const a = Math.max(0, t.life / 0.07);
      this.tracerG.lineStyle(2, 0xfff3c4, 0.85 * a);
      this.tracerG.beginPath();
      this.tracerG.moveTo(t.x1, t.y1);
      this.tracerG.lineTo(t.x2, t.y2);
      this.tracerG.strokePath();
    }
    this.tracers = this.tracers.filter((t) => t.life > 0);

    this.tracerG.setDepth(30);
  }

  private updateDarkness(): void {
    const cam = this.cameras.main;
    const w = this.scale.width;
    const h = this.scale.height;
    const wv = cam.worldView;
    if (!wv || wv.width <= 0) return;

    const px = ((this.selfPos.x - wv.x) / wv.width) * w;
    const py = ((this.selfPos.y - wv.y) / wv.height) * h;
    const flash = Math.max(140, this.lastSelf?.flash ?? BASE_FLASH_RADIUS) * (w / wv.width);

    const s = flash / 150;
    this.flashImg.setPosition(px, py).setScale(s);

    const half = 256 * s;
    const left = px - half;
    const right = px + half;
    const top = py - half;
    const bottom = py + half;

    this.darkG.clear();
    this.darkG.fillStyle(0x000000, 1);
    if (top > 0) this.darkG.fillRect(0, 0, w, top);
    if (bottom < h) this.darkG.fillRect(0, bottom, w, h - bottom);
    const segTop = Math.max(0, top);
    const segH = Math.min(h, bottom) - segTop;
    if (segH > 0) {
      if (left > 0) this.darkG.fillRect(0, segTop, left, segH);
      if (right < w) this.darkG.fillRect(right, segTop, w - right, segH);
    }

    this.vignette.setPosition(w / 2, h / 2).setDisplaySize(w, h);
  }

  private muzzle(x: number, y: number, angle: number): void {
    const img = this.add
      .image(x + Math.cos(angle) * 26, y + Math.sin(angle) * 26, 'spark')
      .setDepth(31)
      .setTint(0xfff0b0)
      .setScale(2.2);
    this.tweens.add({
      targets: img,
      alpha: 0,
      scale: 0.4,
      duration: 90,
      onComplete: () => img.destroy(),
    });
  }

  private burst(x: number, y: number, key: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const img = this.add
        .image(x, y, key)
        .setDepth(15)
        .setScale(0.5 + Math.random() * 0.9)
        .setAlpha(0.9);
      const a = Math.random() * Math.PI * 2;
      const d = 8 + Math.random() * 42;
      this.tweens.add({
        targets: img,
        x: x + Math.cos(a) * d,
        y: y + Math.sin(a) * d,
        alpha: 0,
        scale: 0.15,
        duration: 260 + Math.random() * 260,
        onComplete: () => img.destroy(),
      });
    }
  }

  private popText(x: number, y: number, text: string, color: string): void {
    const t = this.add
      .text(x, y, text, {
        fontFamily: 'ui-monospace, Consolas, monospace',
        fontSize: '14px',
        color,
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(40);
    this.tweens.add({
      targets: t,
      y: y - 36,
      alpha: 0,
      duration: 720,
      onComplete: () => t.destroy(),
    });
  }

  // --------------------------------------------------------------- hud

  private updatePromptAndHud(_sample: Sampled): void {
    const self = this.lastSelf;
    const snap = this.lastSnap;
    if (!self || !snap) return;

    let prompt: string | null = null;
    let promptKind: 'buy' | 'revive' | null = null;

    let bestMate: PlayerSnap | null = null;
    let bestD = 130 * 130;
    for (const p of snap.players) {
      if (p.id === self.id || !p.downed || p.dead) continue;
      const d =
        (p.x - this.selfPos.x) * (p.x - this.selfPos.x) + (p.y - this.selfPos.y) * (p.y - this.selfPos.y);
      if (d < bestD) {
        bestD = d;
        bestMate = p;
      }
    }

    if (!self.downed && !self.dead) {
      if (bestMate) {
        prompt = ` revive ${bestMate.name}`;
        promptKind = 'revive';
      } else {
        let best: InteractableSnap | null = null;
        let bd = 120 * 120;
        for (const it of snap.interactables) {
          const d =
            (it.x - this.selfPos.x) * (it.x - this.selfPos.x) +
            (it.y - this.selfPos.y) * (it.y - this.selfPos.y);
          if (d < bd) {
            bd = d;
            best = it;
          }
        }
        if (best) {
          const afford = self.points >= best.cost;
          prompt = ` ${best.label} · ${best.cost}${afford ? '' : '  (need points)'}`;
          promptKind = 'buy';
        }
      }
    }

    const now = performance.now();
    if (now - this.hudAt >= 100) {
      this.hudAt = now;
      this.app.ui.updateHud({
        self,
        snap,
        prompt,
        promptKind,
        ping: this.net?.ping ?? 0,
        fps: this.fps,
        upgradeTotal: upgradeTotalLevel(self.upgrades ?? {}),
        upgradeMax: upgradeMaxTotal(Object.keys(UPGRADE_MAP).length),
      });
    }
  }
}
