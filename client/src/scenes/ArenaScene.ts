import Phaser from 'phaser';
import {
  ARENA_CX,
  ARENA_CY,
  ARENA_H,
  ARENA_W,
  BASE_FLASH_RADIUS,
  PLAYER_RADIUS,
  collideCircleWithWalls,
  generateHardcoreWalls,
  stepPlayer,
  type GameEvent,
  type InputState,
  type InteractableSnap,
  type PlayerSnap,
  type PowerUpType,
  type Snapshot,
  type WallRect,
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
import { LightShader } from '../rendering/LightShader';
import { ParticleSystem } from '../rendering/ParticleSystem';
import { SPRITE_SCALE } from '../rendering/PixelArtAssets';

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
  w: string;
}

interface TracerStyle {
  color: number;
  width: number;
  length: number;
}

const WEAPON_TRACER_STYLES: Record<string, TracerStyle> = {
  m1911: { color: 0xffe9a8, width: 2, length: 900 },
  mp40: { color: 0xffd27a, width: 2, length: 820 },
  stg: { color: 0xffc46b, width: 2, length: 1000 },
  trench: { color: 0xff8c3a, width: 3, length: 520 },
  mg42: { color: 0xffcf5a, width: 2, length: 1000 },
  ptrs: { color: 0xff4a3a, width: 4, length: 1600 },
  raygun: { color: 0x6dffc0, width: 3, length: 1200 },
};

function tracerStyle(weapon: string | undefined): TracerStyle {
  return (weapon && WEAPON_TRACER_STYLES[weapon]) || { color: 0xfff3c4, width: 2, length: 900 };
}

interface MachineView {
  img: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  last: string;
}

interface PlayerSpriteData {
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  currentAnim: string;
  isMoving: boolean;
  isShooting: boolean;
  shootTimer: number;
}

const POWERUP_NAMES: Record<PowerUpType, string> = {
  maxammo: 'MAX AMMO',
  instakill: 'INSTA-KILL',
  doublepoints: 'DOUBLE POINTS',
  nuke: 'NUKE',
  firesale: 'FIRE SALE',
  bonuspoints: 'BONUS POINTS',
};

const WEAPON_MUZZLE_KEYS: Record<string, string> = {
  m1911: 'muzzle_flash',
  stg: 'muzzle_flash',
  mp40: 'muzzle_flash',
  mg42: 'muzzle_flash',
  trench: 'muzzle_flash_shotgun',
  raygun: 'muzzle_flash_raygun',
  ptrs: 'muzzle_flash_ptrs',
};

const WEAPON_PROJECTILE_KEYS: Record<string, string> = {
  m1911: 'bullet_spark',
  stg: 'bullet_spark',
  mp40: 'bullet_spark',
  mg42: 'bullet_spark',
  trench: 'bullet_spark',
  raygun: 'proj_raygun',
  ptrs: 'proj_ptrs',
};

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

  private playerSprites = new Map<string, PlayerSpriteData>();
  private zombieSprites = new Map<number, Phaser.GameObjects.Sprite>();
  private pickupSprites = new Map<number, Phaser.GameObjects.Sprite>();
  private machines = new Map<string, MachineView>();
  private tracers: LocalTracer[] = [];
  private lastPendingSig = '';
  private tracerG!: Phaser.GameObjects.Graphics;

  private lightShader!: LightShader;
  private particleSystem!: ParticleSystem;
  private flashlightEnabled = true;
  private flashlightAngle = 0;

  private wallG!: Phaser.GameObjects.Graphics;
  private mazeG!: Phaser.GameObjects.Graphics;
  private mazeWalls: WallRect[] = [];
  private renderedMazeSeed = -1;
  private floorTileSprite!: Phaser.GameObjects.TileSprite;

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
    this.lastPendingSig = '';

    this.playerSprites.forEach((s) => {
      s.sprite.destroy();
      s.label.destroy();
    });
    this.playerSprites.clear();
    this.zombieSprites.forEach((s) => s.destroy());
    this.zombieSprites.clear();
    this.pickupSprites.forEach((s) => s.destroy());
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
      this.lightShader.destroy();
      if (this.app.scene === this) this.app.scene = null;
    });

    this.lightShader = new LightShader(this, {
      enableFlashlight: true,
      flashlightRadius: BASE_FLASH_RADIUS,
      flashlightSpread: Math.PI / 3,
    });
    this.particleSystem = new ParticleSystem(this);

    const cam = this.cameras.main;
    cam.setBounds(0, 0, ARENA_W, ARENA_H);
    cam.setBackgroundColor('#070a09');
    cam.setZoom(1.15);
    cam.centerOn(this.camPos.x, this.camPos.y);

    const keyboard = this.input.keyboard;
    if (keyboard) {
      this.keys = keyboard.addKeys('W,A,S,D,R,E,ONE,TWO,THREE,F,SHIFT') as Record<
        string,
        Phaser.Input.Keyboard.Key
      >;
      keyboard.addCapture(['W', 'A', 'S', 'D', 'R', 'E', 'ONE', 'TWO', 'THREE', 'F', 'SHIFT']);
    } else {
      this.keys = {};
    }
    this.input.mouse?.disableContextMenu();

    this.app.ui.hideUpgrade();

    // Tracer graphics
    this.tracerG = this.add.graphics().setDepth(30);

    // Build world with pixel art
    this.buildWorld();
  }

  private buildWorld(): void {
    // Floor using the first 8x8 floor frame. Keep the TileSprite's internal
    // size at world/SPRITE_SCALE and scale it up, so each tile is 8*4 = 32px.
    this.floorTileSprite = this.add
      .tileSprite(ARENA_CX, ARENA_CY, ARENA_W / SPRITE_SCALE, ARENA_H / SPRITE_SCALE, 'floor_tile', 0)
      .setDepth(-100)
      .setScale(SPRITE_SCALE);

    // Wall graphics (procedural but pixel-art style)
    this.wallG = this.add.graphics().setDepth(-90);
    this.mazeG = this.add.graphics().setDepth(-95);
    this.mazeWalls = [];
    this.renderedMazeSeed = -1;
    this.wallG.lineStyle(10 * SPRITE_SCALE, 0x0c1210, 1);
    this.wallG.strokeRect(6, 6, ARENA_W - 12, ARENA_H - 12);
    this.wallG.lineStyle(2 * SPRITE_SCALE, 0x2a3b33, 0.9);
    this.wallG.strokeRect(14, 14, ARENA_W - 28, ARENA_H - 28);

    // Decorative rings
    this.wallG.lineStyle(2 * SPRITE_SCALE, 0x1e2c26, 0.7);
    this.wallG.strokeCircle(ARENA_CX, ARENA_CY, 430);
    this.wallG.lineStyle(1 * SPRITE_SCALE, 0x18241f, 0.5);
    this.wallG.strokeCircle(ARENA_CX, ARENA_CY, 640);

    // Rubble speckles
    for (let i = 0; i < 120; i++) {
      const x = 40 + Math.random() * (ARENA_W - 80);
      const y = 40 + Math.random() * (ARENA_H - 80);
      const r = 4 + Math.random() * 16;
      this.wallG.fillStyle(0x0d1411, 0.5);
      this.wallG.fillCircle(x, y, r);
    }

    // Corner accents
    const c = 70;
    this.wallG.lineStyle(4 * SPRITE_SCALE, 0xe8392b, 0.32);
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

  private updateMaze(snap: Snapshot): void {
    if (!this.mazeG) return;
    if (!snap.hardcore) {
      if (this.renderedMazeSeed !== -1) {
        this.mazeG.clear();
        this.mazeWalls = [];
        this.renderedMazeSeed = -1;
      }
      return;
    }
    if (snap.mazeSeed === this.renderedMazeSeed) return;

    this.renderedMazeSeed = snap.mazeSeed;
    this.mazeWalls = generateHardcoreWalls(snap.mazeSeed);
    const g = this.mazeG;
    g.clear();

    for (const wall of this.mazeWalls) {
      // dark outer edge / base
      g.fillStyle(0x050806, 1);
      g.fillRect(wall.x - 2, wall.y - 2, wall.w + 4, wall.h + 4);
      g.fillStyle(0x0c1210, 1);
      g.fillRect(wall.x, wall.y, wall.w, wall.h);
      g.fillStyle(0x1b2621, 1);
      g.fillRect(wall.x + 4, wall.y + 4, wall.w - 8, wall.h - 8);
      g.fillStyle(0x33463c, 1);

      if (wall.w >= wall.h) {
        g.fillRect(wall.x + 4, wall.y + 4, wall.w - 8, 3);
        g.fillStyle(0x070d0a, 1);
        g.fillRect(wall.x + 4, wall.y + wall.h - 6, wall.w - 8, 2);
        g.fillStyle(0x2a3b33, 1);
        for (let x = wall.x + 16; x < wall.x + wall.w - 10; x += 40) {
          g.fillRect(x, wall.y + 11, 4, 3);
        }
      } else {
        g.fillRect(wall.x + 4, wall.y + 4, 3, wall.h - 8);
        g.fillStyle(0x070d0a, 1);
        g.fillRect(wall.x + wall.w - 6, wall.y + 4, 2, wall.h - 8);
        g.fillStyle(0x2a3b33, 1);
        for (let y = wall.y + 16; y < wall.y + wall.h - 10; y += 40) {
          g.fillRect(wall.x + 11, y, 3, 4);
        }
      }
    }
  }

  private handleSnapshot(snap: Snapshot): void {
    this.updateMaze(snap);
    this.lastSnap = snap;
    const self = snap.players.find((p) => p.id === this.selfId) ?? null;
    this.lastSelf = self;

    const pendingSig = self?.pending?.map((c) => c.id).join(',') ?? '';
    if (pendingSig && pendingSig !== this.lastPendingSig && snap.mode === 'coop') {
      sfx.vote();
    }
    this.lastPendingSig = pendingSig;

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
        // Play hurt animation
        const playerData = this.playerSprites.get(self.id);
        if (playerData && !playerData.isShooting) {
          playerData.sprite.play('player_hurt');
          playerData.currentAnim = 'player_hurt';
          this.time.delayedCall(200, () => {
            if (playerData.sprite.active) {
              playerData.sprite.play(playerData.isMoving ? 'player_walk' : 'player_idle');
              playerData.currentAnim = playerData.isMoving ? 'player_walk' : 'player_idle';
            }
          });
        }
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
          const style = tracerStyle(e.w);
          // Shotguns fan their pellets into a visible cone.
          const pellets = e.w === 'trench' ? 5 : 1;
          const fan = e.w === 'trench' ? 0.085 : 0;
          for (let i = 0; i < pellets; i++) {
            const a =
              this.localAim + (pellets > 1 ? (i / (pellets - 1) - 0.5) * 2 * fan : 0);
            this.tracers.push({
              x1: this.selfPos.x,
              y1: this.selfPos.y,
              x2: this.selfPos.x + Math.cos(a) * style.length,
              y2: this.selfPos.y + Math.sin(a) * style.length,
              life: 0.07,
              w: e.w,
            });
          }
          this.muzzle(this.selfPos.x, this.selfPos.y, this.localAim, e.w);
        }
        break;
      }
      case 'hit': {
        if (dist(e.x, e.y) < 1100) {
          this.particleSystem.bloodSplatter(e.x, e.y, 1);
          if (e.w) {
            const style = tracerStyle(e.w);
            this.particleSystem.impactSparks(
              e.x,
              e.y,
              style.color,
              e.w === 'raygun' ? 10 : e.w === 'trench' ? 5 : 3,
            );
          }
          sfx.hit(vol(e.x, e.y));
        }
        break;
      }
      case 'wall': {
        if (dist(e.x, e.y) < 1100) {
          const style = tracerStyle(e.w);
          this.particleSystem.impactSparks(e.x, e.y, style.color, e.w === 'trench' ? 9 : 6);
          sfx.hit(vol(e.x, e.y) * 0.7);
        }
        break;
      }
      case 'chain': {
        this.particleSystem.chainLightning(e.x1, e.y1, e.x2, e.y2);
        if (dist(e.x2, e.y2) < 1300) sfx.chain();
        break;
      }
      case 'gravity': {
        this.particleSystem.gravityWell(e.x, e.y);
        if (dist(e.x, e.y) < 1300) sfx.gravity();
        break;
      }
      case 'toxic': {
        this.particleSystem.poisonCloud(e.x, e.y);
        if (dist(e.x, e.y) < 1300) sfx.toxic();
        break;
      }
      case 'friendly': {
        this.particleSystem.bloodSplatter(e.x, e.y, 1.2);
        const target = snap.players.find((pl) => pl.id === e.target);
        if (e.p === this.selfId) {
          this.app.ui.toast(`You hit ${target?.name ?? 'a teammate'}!`, true);
        } else if (e.target === this.selfId) {
          this.app.ui.toast(`${snap.players.find((pl) => pl.id === e.p)?.name ?? 'A teammate'} shot you!`, true);
        }
        sfx.hit(vol(e.x, e.y));
        break;
      }
      case 'kill': {
        if (dist(e.x, e.y) < 1100) {
          this.particleSystem.bloodSplatter(e.x, e.y, e.tier === 'baby' ? 0.5 : 1.5);
          sfx.kill(vol(e.x, e.y));
          if (e.p === this.selfId) this.popText(e.x, e.y, `+${e.pts}`, '#ffd24a');
          
          // Check for lifesteal effect
          const killer = snap.players.find(p => p.id === e.p);
          if (killer && killer.upgrades.lifesteal) {
            this.particleSystem.healEffect(e.x, e.y);
            if (e.p === this.selfId) sfx.lifesteal();
          }
          
          // Check for death touch visual
          if (killer && killer.upgrades.deathaura) {
            this.particleSystem.deathTouchFlash(e.x, e.y);
          }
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
        // Revive particle effect
        if (p) {
          this.particleSystem.healEffect(p.x, p.y);
        }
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
        if (snap.hardcore) sfx.hardcoreDeath();
        else sfx.gameover();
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

    // Flashlight toggle
    if (Phaser.Input.Keyboard.JustDown(this.keys.F)) {
      this.flashlightEnabled = !this.flashlightEnabled;
      this.lightShader.setFlashlightEnabled(this.flashlightEnabled);
    }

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

    if (this.mode === 'solo' && this.sim) {
      this.sim.setInput(this.selfId, this.readInput());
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

    const input = this.readInput();
    this.localAim = input.angle;

    if (this.mode === 'coop' && this.net) {
      this.sendAcc += dt;
      if (this.sendAcc >= 0.05) {
        this.sendAcc = 0;
        this.net.input(input);
      }
      if (this.lastSelf && !this.lastSelf.downed && !this.lastSelf.dead) {
        stepPlayer(this.selfPos, input.moveX, input.moveY, 250, dt);
        if (this.lastSnap?.hardcore) {
          collideCircleWithWalls(this.selfPos, PLAYER_RADIUS, this.mazeWalls);
        }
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

    // Update rendering systems
    this.updateRenderingSystems(dt);
  }

  private updateRenderingSystems(dt: number): void {
    if (!this.lastSnap || !this.lastSelf) return;

    this.flashlightAngle = this.localAim;

    // Update light shader
    this.lightShader.update(dt);
    this.lightShader.render(
      this.selfPos.x,
      this.selfPos.y,
      this.flashlightAngle,
      this.flashlightEnabled
    );

    // Add death touch aura light if player has it
    if (this.lastSelf.upgrades.deathaura) {
      this.lightShader.addDeathAuraLight(this.selfPos.x, this.selfPos.y, this.selfId);
    } else {
      this.lightShader.removeDeathAuraLight(this.selfId);
    }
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
      // Play reload animation
      const playerData = this.playerSprites.get(this.selfId);
      if (playerData && !playerData.isShooting) {
        playerData.sprite.play('player_reload');
        playerData.currentAnim = 'player_reload';
        this.time.delayedCall(500, () => {
          if (playerData.sprite.active) {
            playerData.sprite.play(playerData.isMoving ? 'player_walk' : 'player_idle');
            playerData.currentAnim = playerData.isMoving ? 'player_walk' : 'player_idle';
          }
        });
      }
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
      let entry = this.playerSprites.get(p.id);
      
      if (!entry) {
        const sprite = this.add.sprite(p.x, p.y, 'player').setDepth(20).setScale(SPRITE_SCALE);
        sprite.play('player_idle');
        const label = this.add
          .text(p.x, p.y - 40, isSelf ? 'you' : p.name, {
            fontFamily: '"Press Start 2P", ui-monospace, Consolas, monospace',
            fontSize: '8px',
            color: isSelf ? '#ffe08a' : '#b9cfc3',
          })
          .setOrigin(0.5)
          .setDepth(26);
        entry = { 
          sprite, 
          label, 
          currentAnim: 'player_idle', 
          isMoving: false, 
          isShooting: false, 
          shootTimer: 0 
        };
        this.playerSprites.set(p.id, entry);
      }

      const px = isSelf ? this.selfPos.x : p.x;
      const py = isSelf ? this.selfPos.y : p.y;
      entry.sprite.setPosition(px, py);
      entry.sprite.setRotation(isSelf ? this.localAim : p.angle);
      entry.sprite.setAlpha(p.dead ? 0.18 : p.downed ? 0.55 : 1);
      if (p.downed) entry.sprite.setTint(0xff8a7a);
      else entry.sprite.clearTint();
      entry.label.setPosition(px, py - 40);
      entry.label.setText(p.dead ? `${p.name} (dead)` : p.downed ? `${p.name} DOWN` : isSelf ? 'you' : p.name);
      entry.label.setColor(p.downed ? '#ff8f83' : isSelf ? '#ffe08a' : '#b9cfc3');
      entry.label.setVisible(!p.dead);
      entry.sprite.setDepth(p.downed ? 19 : 20);

      // Handle animations - estimate movement from position change
      const isMoving = !isSelf && (Math.abs(p.x - entry.sprite.x) > 0.5 || Math.abs(p.y - entry.sprite.y) > 0.5);
      const wasMoving = entry.isMoving;
      entry.isMoving = isMoving;

      // Shooting animation (only for self) - use local input fire state
      const isFiring = this.input.activePointer.leftButtonDown() && !p.dead && !p.downed;
      if (p.id === selfId && isFiring) {
        entry.shootTimer = 0.15;
      }
      if (entry.shootTimer > 0) {
        entry.shootTimer -= dt;
        if (!entry.isShooting) {
          entry.isShooting = true;
          entry.sprite.play('player_shoot');
          entry.currentAnim = 'player_shoot';
        }
      } else if (entry.isShooting) {
        entry.isShooting = false;
        entry.sprite.play(isMoving ? 'player_walk' : 'player_idle');
        entry.currentAnim = isMoving ? 'player_walk' : 'player_idle';
      } else if (isMoving !== wasMoving) {
        entry.sprite.play(isMoving ? 'player_walk' : 'player_idle');
        entry.currentAnim = isMoving ? 'player_walk' : 'player_idle';
      }
    }
    for (const [id, entry] of this.playerSprites) {
      if (!seenPlayers.has(id)) {
        entry.sprite.destroy();
        entry.label.destroy();
        this.playerSprites.delete(id);
      }
    }

    const seenZ = new Set<number>();
    for (const z of sample.zombies) {
      seenZ.add(z.id);
      let sprite = this.zombieSprites.get(z.id);
      const animKey = `zombie_${z.tier}`;
      
      if (!sprite) {
        sprite = this.add.sprite(z.x, z.y, animKey).setDepth(10).setScale(SPRITE_SCALE);
        sprite.play(`${animKey}_idle`);
        this.zombieSprites.set(z.id, sprite);
      }
      
      sprite.setPosition(z.x, z.y);
      sprite.setRotation(Math.atan2(this.selfPos.y - z.y, this.selfPos.x - z.x));
      
      if (z.hit > 0) {
        sprite.setTintFill(0xffffff);
      } else {
        sprite.clearTint();
      }

      // Play walk animation if moving (we can infer from position change, but for now use idle)
      // In a full implementation, we'd track velocity
    }
    for (const [id, sprite] of this.zombieSprites) {
      if (!seenZ.has(id)) {
        sprite.destroy();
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
      let sprite = this.pickupSprites.get(pu.id);
      const animKey = `pickup_${pu.type}_anim`;
      
      if (!sprite) {
        sprite = this.add.sprite(pu.x, pu.y, `pickup_${pu.type}`).setDepth(8).setScale(SPRITE_SCALE);
        if (this.anims.exists(animKey)) {
          sprite.play(animKey);
        }
        this.pickupSprites.set(pu.id, sprite);
      }
      
      sprite.setPosition(pu.x, pu.y + Math.sin(this.time.now / 240 + pu.id) * 3);
      sprite.setAlpha(pu.ttl < 5 && Math.floor(this.time.now / 140) % 2 === 0 ? 0.4 : 1);
    }
    for (const [id, sprite] of this.pickupSprites) {
      if (!seen.has(id)) {
        sprite.destroy();
        this.pickupSprites.delete(id);
      }
    }
  }

  private renderMachines(list: InteractableSnap[]): void {
    for (const it of list) {
      let m = this.machines.get(it.id);
      if (!m) {
        const key = it.kind === 'shop' ? 'shop_building' : 'pap_machine';
        const img = this.add.image(it.x, it.y, key).setDepth(5).setScale(SPRITE_SCALE * 2);
        const label = this.add
          .text(it.x, it.y - 70, '', {
            fontFamily: '"Press Start 2P", ui-monospace, Consolas, monospace',
            fontSize: '8px',
            align: 'center',
            color: '#d7e4dc',
            backgroundColor: 'rgba(6,10,8,0.8)',
            padding: { x: 4, y: 3 },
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
    
    // Other players' bullets
    for (const b of snap.bullets) {
      if (b.owner === this.selfId) continue;
      const style = tracerStyle(b.w);
      this.tracerG.lineStyle(style.width * SPRITE_SCALE, style.color, 0.9 * b.t);
      this.tracerG.beginPath();
      this.tracerG.moveTo(b.x1, b.y1);
      this.tracerG.lineTo(b.x2, b.y2);
      this.tracerG.strokePath();
    }

    // Local tracers
    for (const t of this.tracers) {
      t.life -= dt;
      const style = tracerStyle(t.w);
      const a = Math.max(0, t.life / 0.07);
      this.tracerG.lineStyle(style.width * SPRITE_SCALE, style.color, 0.85 * a);
      this.tracerG.beginPath();
      this.tracerG.moveTo(t.x1, t.y1);
      this.tracerG.lineTo(t.x2, t.y2);
      this.tracerG.strokePath();
    }
    this.tracers = this.tracers.filter((t) => t.life > 0);
    this.tracerG.setDepth(30);
  }

  private muzzle(x: number, y: number, angle: number, weaponType: string = 'default'): void {
    const muzzleKey = WEAPON_MUZZLE_KEYS[weaponType] || 'muzzle_flash';
    const projectileKey = WEAPON_PROJECTILE_KEYS[weaponType] || 'bullet_spark';
    
    // Muzzle flash sprite
    const mx = x + Math.cos(angle) * 26;
    const my = y + Math.sin(angle) * 26;
    
    const flashSprite = this.add
      .sprite(mx, my, muzzleKey)
      .setDepth(31)
      .setScale(SPRITE_SCALE)
      .setRotation(angle);
    
    // Play muzzle flash animation (3 frames)
    flashSprite.play(`${muzzleKey}_anim`);
    flashSprite.once('animationcomplete', () => flashSprite.destroy());

    // Muzzle flash particles
    this.particleSystem.muzzleFlash(x, y, angle, weaponType);

    // Muzzle flash light
    this.lightShader.addMuzzleFlash(
      mx,
      my,
      angle,
      weaponType
    );

    // Projectile trail for special weapons
    if (weaponType === 'raygun' || weaponType === 'ptrs') {
      this.addProjectileTrail(x, y, angle, projectileKey, weaponType);
    }
  }

  private addProjectileTrail(x: number, y: number, angle: number, projectileKey: string, weaponType: string): void {
    const range = weaponType === 'ptrs' ? 1600 : 1200;
    const endX = x + Math.cos(angle) * range;
    const endY = y + Math.sin(angle) * range;
    
    // Add light along the path
    if (weaponType === 'raygun') {
      this.lightShader.addLight({
        x: endX,
        y: endY,
        radius: 80,
        color: 0x7dffb0,
        intensity: 1.5,
        falloff: 0.5,
        type: 'explosion',
        lifetime: 0.1,
        age: 0,
      });
      this.particleSystem.chainLightning(x, y, endX, endY);
    } else if (weaponType === 'ptrs') {
      this.lightShader.addLight({
        x: endX,
        y: endY,
        radius: 100,
        color: 0xff4444,
        intensity: 2,
        falloff: 0.3,
        type: 'explosion',
        lifetime: 0.15,
        age: 0,
      });
    }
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
      })
    }
  }

  private popText(x: number, y: number, text: string, color: string): void {
    const t = this.add
      .text(x, y, text, {
        fontFamily: '"Press Start 2P", ui-monospace, Consolas, monospace',
        fontSize: '10px',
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
    })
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
      })
    }
  }
}

export default ArenaScene;