import Phaser from 'phaser';
import {
  FLASHLIGHT_SPREAD,
  TOUCH_VISIBILITY,
  TURRET_LAMP_RADIUS,
  TURRET_LAMP_SPREAD,
  WALL_LENGTH,
  WORKSHOP_LAMP_RADIUS,
  WORLD_H,
  WORLD_W,
  activePlatformCount,
  turretPlatforms,
  wallSegment,
} from '../../../shared/src/index';
import type { Dungeon } from '../../../shared/src/dungeon';
import type { TurretType } from '../../../shared/src/index';
import type { App } from '../app';
import type { Sampled } from '../view';
import { buildDungeonTexture } from '../render/DungeonRenderer';
import {
  pickupKey,
  SHADOW_KEY,
  WORKSHOP_KEY,
  ensurePixelArt,
  playerFrameKey,
  turretKey,
  zombieDisplayScale,
  zombieFrameKey,
} from '../render/pixelart';
import { Fx } from '../render/fx';

interface PlayerView {
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

interface ZombieView {
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Image;
}

interface TurretView {
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Image;
}

const PLAYER_SCALE = 1.15;
const TURRET_SCALE = 1.15;
const ZOOM = 1.08;

export class GameScene extends Phaser.Scene {
  private app: App;
  private dungeon: Dungeon | null = null;
  private mapImage: Phaser.GameObjects.Image | null = null;
  private workshopSprite: Phaser.GameObjects.Image | null = null;
  fx!: Fx;
  private dark: HTMLCanvasElement | null = null;
  private dctx: CanvasRenderingContext2D | null = null;
  private darkW = 0;
  private darkH = 0;
  private matchActive = false;

  private players = new Map<string, PlayerView>();
  private zombies = new Map<number, ZombieView>();
  private turrets = new Map<number, TurretView>();
  private pickups = new Map<number, Phaser.GameObjects.Image>();
  private turretBars!: Phaser.GameObjects.Graphics;
  private platformGfx!: Phaser.GameObjects.Graphics;
  private wallGfx!: Phaser.GameObjects.Graphics;

  private keys: Record<string, Phaser.Input.Keyboard.Key> = {};
  private pointerFiring = false;
  private lastSend = 0;
  private lastSample: Sampled | null = null;

  constructor(app: App) {
    super({ key: 'game' });
    this.app = app;
  }

  create(): void {
    ensurePixelArt(this);
    this.cameras.main.setBounds(0, 0, WORLD_W, WORLD_H);
    this.cameras.main.setZoom(ZOOM);
    this.cameras.main.setBackgroundColor('#050607');
    this.cameras.main.roundPixels = true;
    this.fx = new Fx(this);
    this.turretBars = this.add.graphics().setDepth(14);
    this.platformGfx = this.add.graphics().setDepth(2);
    this.wallGfx = this.add.graphics().setDepth(8);

    const keyboard = this.input.keyboard;
    if (keyboard) {
      const map: [string, number][] = [
        ['W', Phaser.Input.Keyboard.KeyCodes.W],
        ['A', Phaser.Input.Keyboard.KeyCodes.A],
        ['S', Phaser.Input.Keyboard.KeyCodes.S],
        ['D', Phaser.Input.Keyboard.KeyCodes.D],
        ['SPACE', Phaser.Input.Keyboard.KeyCodes.SPACE],
        ['R', Phaser.Input.Keyboard.KeyCodes.R],
        ['E', Phaser.Input.Keyboard.KeyCodes.E],
        ['B', Phaser.Input.Keyboard.KeyCodes.B],
        ['T', Phaser.Input.Keyboard.KeyCodes.T],
        ['ESC', Phaser.Input.Keyboard.KeyCodes.ESC],
        ['ENTER', Phaser.Input.Keyboard.KeyCodes.ENTER],
        ['ONE', Phaser.Input.Keyboard.KeyCodes.ONE],
        ['TWO', Phaser.Input.Keyboard.KeyCodes.TWO],
        ['THREE', Phaser.Input.Keyboard.KeyCodes.THREE],
        ['FOUR', Phaser.Input.Keyboard.KeyCodes.FOUR],
        ['FIVE', Phaser.Input.Keyboard.KeyCodes.FIVE],
        ['SIX', Phaser.Input.Keyboard.KeyCodes.SIX],
        ['SEVEN', Phaser.Input.Keyboard.KeyCodes.SEVEN],
        ['EIGHT', Phaser.Input.Keyboard.KeyCodes.EIGHT],
      ];
      for (const [name, code] of map) {
        // Never capture native keys: chat input must receive W/A/S/D/SPACE.
        this.keys[name] = keyboard.addKey(code, false);
      }
    }

    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!this.matchActive) return;
      if (!pointer.leftButtonDown()) return;
      if (!this.app.isTyping() && !this.app.isOverlayOpen()) this.pointerFiring = true;
    });
    this.input.on('pointerup', () => {
      this.pointerFiring = false;
    });
    this.input.on('gameout', () => {
      this.pointerFiring = false;
    });

    this.dark = document.createElement('canvas');
    this.dark.id = 'darkness';
    const root = document.getElementById('game-root');
    if (root) root.appendChild(this.dark);
    this.dctx = this.dark.getContext('2d');
  }

  // ------------------------------------------------------------- lifecycle

  startMatch(dungeon: Dungeon): void {
    this.endMatch();
    this.dungeon = dungeon;
    const key = buildDungeonTexture(this, dungeon);
    this.mapImage = this.add
      .image(0, 0, key)
      .setOrigin(0)
      .setDisplaySize(WORLD_W, WORLD_H)
      .setDepth(0);
    this.workshopSprite = this.add
      .image(dungeon.workshop.x, dungeon.workshop.y, WORKSHOP_KEY)
      .setDepth(8);
    this.tweens.add({
      targets: this.workshopSprite,
      scaleX: { from: 1, to: 1.015 },
      scaleY: { from: 1, to: 1.015 },
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    this.cameras.main.setBounds(0, 0, WORLD_W, WORLD_H);
    this.cameras.main.centerOn(dungeon.workshop.x, dungeon.workshop.y);
    this.cameras.main.setZoom(ZOOM);
    this.fx.clear();
    this.matchActive = true;
    this.lastSample = null;
    this.pointerFiring = false;
    if (this.dark) this.dark.style.display = 'block';
  }

  endMatch(): void {
    this.matchActive = false;
    this.lastSample = null;
    this.fx?.clear();
    for (const v of this.players.values()) {
      v.sprite.destroy();
      v.shadow.destroy();
      v.label.destroy();
    }
    this.players.clear();
    for (const v of this.zombies.values()) {
      v.sprite.destroy();
      v.shadow.destroy();
    }
    this.zombies.clear();
    for (const v of this.turrets.values()) {
      v.sprite.destroy();
      v.shadow.destroy();
    }
    this.turrets.clear();
    for (const p of this.pickups.values()) p.destroy();
    this.pickups.clear();
    this.mapImage?.destroy();
    this.mapImage = null;
    this.workshopSprite?.destroy();
    this.workshopSprite = null;
    this.turretBars?.clear();
    this.platformGfx?.clear();
    this.wallGfx?.clear();
    this.dungeon = null;
    if (this.dark) this.dark.style.display = 'none';
  }

  selectionChanged(): void {
    // Turret purchases and pad unlocks are reflected in the snapshot.
  }

  // ---------------------------------------------------------------- update

  update(time: number, delta: number): void {
    if (!this.matchActive || !this.dungeon) return;
    const dt = Math.min(0.05, delta / 1000);
    const sample = this.app.sample(performance.now());
    if (!sample) return;
    this.lastSample = sample;

    this.syncWorkshop(sample);
    this.syncPlatforms(sample);
    this.syncWalls(sample);
    this.syncPlayers(sample, time);
    this.syncZombies(sample, time);
    this.syncTurrets(sample);
    this.syncPickups(sample, time);

    const me = sample.players.find((p) => p.id === this.app.playerId) ?? null;
    this.updateCamera(me, dt);
    this.updateInput(sample, me, time);
    this.drawTurretBars(sample);
    this.fx.update(dt);
    this.drawDarkness(sample, time);
  }

  // --------------------------------------------------------------- syncing

  private syncWorkshop(sample: Sampled): void {
    if (!this.workshopSprite) return;
    this.workshopSprite.setPosition(sample.snap.workshop.x, sample.snap.workshop.y);
    if (sample.snap.workshop.hp <= 0) this.workshopSprite.setTint(0x442322);
  }

  /** Draw every turret platform around the workshop; active pads are lit. */
  private syncPlatforms(sample: Sampled): void {
    const g = this.platformGfx;
    g.clear();
    const ws = sample.snap.workshop;
    const pads = turretPlatforms(ws.x, ws.y);
    const active = activePlatformCount(this.app.tech.unlocked);
    for (const pad of pads) {
      const unlocked = pad.index < active;
      const occupied = sample.turrets.some(
        (t) => Math.hypot(t.x - pad.x, t.y - pad.y) < 50,
      );
      g.fillStyle(0x07090b, unlocked ? 0.55 : 0.35);
      g.fillCircle(pad.x, pad.y, 31);
      g.lineStyle(4, unlocked ? 0x6b4a22 : 0x2a2d31, unlocked ? 0.95 : 0.55);
      g.strokeCircle(pad.x, pad.y, 29);
      if (unlocked) {
        g.lineStyle(2, occupied ? 0x8a5a1e : 0xffb347, occupied ? 0.5 : 0.85);
        g.strokeCircle(pad.x, pad.y, 24);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
          g.fillStyle(occupied ? 0x6b4a22 : 0xffb347, 0.85);
          g.fillRect(
            pad.x + Math.cos(a) * 29 - 2,
            pad.y + Math.sin(a) * 29 - 2,
            4,
            4,
          );
        }
      } else {
        g.lineStyle(2, 0x3a3d42, 0.5);
        g.strokeCircle(pad.x, pad.y, 21);
        g.lineBetween(pad.x - 7, pad.y, pad.x + 7, pad.y);
        g.lineBetween(pad.x, pad.y - 7, pad.x, pad.y + 7);
      }
    }
  }

  /** Barricades are 90px wooden wall segments drawn from the snapshot. */
  private syncWalls(sample: Sampled): void {
    const g = this.wallGfx;
    g.clear();
    for (const w of sample.snap.walls) {
      const seg = wallSegment(w.x, w.y, w.angle, WALL_LENGTH);
      g.lineStyle(20, 0x160d08, 0.9);
      g.lineBetween(seg.x1, seg.y1, seg.x2, seg.y2);
      g.lineStyle(16, 0x6b4423, 1);
      g.lineBetween(seg.x1, seg.y1, seg.x2, seg.y2);
      g.lineStyle(10, 0x8a5a2c, 1);
      g.lineBetween(seg.x1, seg.y1, seg.x2, seg.y2);
      g.lineStyle(3, 0xa9773f, 0.85);
      g.lineBetween(seg.x1, seg.y1, seg.x2, seg.y2);
      // plank seams + dark iron end caps
      const nx = Math.cos(w.angle);
      const ny = Math.sin(w.angle);
      g.lineStyle(2, 0x3a2412, 0.8);
      for (const off of [-22, 0, 22]) {
        const cx = w.x + nx * off;
        const cy = w.y + ny * off;
        const px = -Math.sin(w.angle) * 8;
        const py = Math.cos(w.angle) * 8;
        g.lineBetween(cx - px, cy - py, cx + px, cy + py);
      }
      g.fillStyle(0x1f2328, 1);
      for (const end of [
        [seg.x1, seg.y1],
        [seg.x2, seg.y2],
      ]) {
        g.fillCircle(end[0], end[1], 5);
      }
      if (w.hp < w.maxHp) {
        const bw = 38;
        const bx = w.x - bw / 2;
        const by = w.y - 30;
        g.fillStyle(0x080405, 0.9);
        g.fillRect(bx - 1, by - 1, bw + 2, 5);
        g.fillStyle(0x5a1715, 1);
        g.fillRect(bx, by, bw, 3);
        g.fillStyle(0xffb347, 1);
        g.fillRect(bx, by, Math.max(0, (w.hp / w.maxHp) * bw), 3);
      }
    }
  }

  private syncPlayers(sample: Sampled, time: number): void {
    const seen = new Set<string>();
    const playerCount = Math.max(1, sample.players.length);
    sample.players.forEach((p, index) => {
      seen.add(p.id);
      let view = this.players.get(p.id);
      if (!view) {
        const shadow = this.add.image(p.x, p.y + 10, SHADOW_KEY).setDepth(6).setAlpha(0.7);
        const sprite = this.add.sprite(p.x, p.y, playerFrameKey(index, 0)).setDepth(11);
        const label = this.add
          .text(p.x, p.y - 24, p.name, {
            fontFamily: '"Press Start 2P", monospace',
            fontSize: '6px',
            color: '#ffd8d2',
          })
          .setOrigin(0.5, 1)
          .setDepth(40)
          .setStroke('#0a0506', 3);
        label.setVisible(p.id !== this.app.playerId);
        view = { sprite, shadow, label };
        this.players.set(p.id, view);
      }
      const frame = Math.floor(time / 125 + index) % 4;
      view.sprite.setTexture(playerFrameKey(index % playerCount, frame));
      view.sprite.setPosition(p.x, p.y);
      view.sprite.setRotation(p.angle);
      view.sprite.setScale(PLAYER_SCALE);
      view.sprite.setAlpha(p.dead ? 0.28 : p.invuln ? 0.72 : 1);
      view.sprite.setDepth(11 + p.y * 0.0001);
      view.shadow.setPosition(p.x, p.y + 9).setScale(PLAYER_SCALE * 0.9, 0.8);
      view.shadow.setVisible(!p.dead);
      view.label.setPosition(p.x, p.y - 26);
      if (p.dead) {
        view.label.setText(`${p.name} ${Math.ceil(p.respawnIn)}s`);
      } else {
        view.label.setText(p.name);
      }
    });
    for (const [id, view] of Array.from(this.players.entries())) {
      if (seen.has(id)) continue;
      view.sprite.destroy();
      view.shadow.destroy();
      view.label.destroy();
      this.players.delete(id);
    }
  }

  private syncZombies(sample: Sampled, time: number): void {
    const seen = new Set<number>();
    for (const z of sample.zombies) {
      seen.add(z.id);
      let view = this.zombies.get(z.id);
      if (!view) {
        const shadow = this.add.image(z.x, z.y + 13, SHADOW_KEY).setDepth(6).setAlpha(0.55);
        const sprite = this.add.sprite(z.x, z.y, zombieFrameKey(z.tier, 0)).setDepth(10);
        view = { sprite, shadow };
        this.zombies.set(z.id, view);
      }
      const frame = Math.floor(time / 140 + z.id * 0.37) % 4;
      const scale = zombieDisplayScale(z.tier);
      const hpFrac = z.hp / Math.max(1, z.maxHp);
      view.sprite.setTexture(zombieFrameKey(z.tier, frame));
      view.sprite.setPosition(z.x, z.y);
      view.sprite.setRotation(z.angle);
      view.sprite.setScale(scale * (hpFrac < 0.5 ? 0.97 : 1));
      view.sprite.setDepth(10 + z.y * 0.0001);
      if (z.hit) view.sprite.setTintFill(0xfff0e6);
      else view.sprite.clearTint();
      view.shadow.setPosition(z.x, z.y + 13).setScale(scale * 0.95, 0.7);
    }
    for (const [id, view] of Array.from(this.zombies.entries())) {
      if (seen.has(id)) continue;
      view.sprite.destroy();
      view.shadow.destroy();
      this.zombies.delete(id);
    }
  }

  private syncTurrets(sample: Sampled): void {
    const seen = new Set<number>();
    const auto = this.app.tech.unlocked.includes('t_auto');
    for (const t of sample.turrets) {
      seen.add(t.id);
      let view = this.turrets.get(t.id);
      if (!view) {
        const shadow = this.add.image(t.x, t.y + 12, SHADOW_KEY).setDepth(6).setAlpha(0.6);
        const sprite = this.add.sprite(t.x, t.y, turretKey(t.type)).setDepth(9);
        view = { sprite, shadow };
        this.turrets.set(t.id, view);
      }
      view.sprite.setPosition(t.x, t.y);
      view.sprite.setRotation(t.angle);
      view.sprite.setScale(TURRET_SCALE);
      // Automated turrets get a warm powered tint.
      if (auto) view.sprite.setTint(0xffe6bd);
      else view.sprite.clearTint();
      view.sprite.setDepth(9 + t.y * 0.0001);
      view.shadow.setPosition(t.x, t.y + 12).setScale(1.15, 0.75);
    }
    for (const [id, view] of Array.from(this.turrets.entries())) {
      if (seen.has(id)) continue;
      view.sprite.destroy();
      view.shadow.destroy();
      this.turrets.delete(id);
    }
  }

  private syncPickups(sample: Sampled, time: number): void {
    const seen = new Set<number>();
    for (const p of sample.pickups) {
      seen.add(p.id);
      let sprite = this.pickups.get(p.id);
      if (!sprite) {
        sprite = this.add.image(p.x, p.y, pickupKey(p.type)).setDepth(7);
        sprite.setScale(0.9);
        this.pickups.set(p.id, sprite);
      }
      sprite.setPosition(p.x, p.y + Math.sin(time / 260 + p.id) * 4);
      sprite.setRotation(p.type === 'tech' ? time / 900 : Math.sin(time / 400 + p.id) * 0.12);
      sprite.setAlpha(p.ttl < 8 ? 0.45 + Math.sin(time / 90) * 0.35 : 1);
    }
    for (const [id, sprite] of Array.from(this.pickups.entries())) {
      if (seen.has(id)) continue;
      sprite.destroy();
      this.pickups.delete(id);
    }
  }

  private drawTurretBars(sample: Sampled): void {
    this.turretBars.clear();
    for (const t of sample.turrets) {
      if (t.hp >= t.maxHp) continue;
      const w = 34;
      const x = t.x - w / 2;
      const y = t.y - 30;
      this.turretBars.fillStyle(0x080405, 0.9);
      this.turretBars.fillRect(x - 1, y - 1, w + 2, 5);
      this.turretBars.fillStyle(0x5a1715, 1);
      this.turretBars.fillRect(x, y, w, 3);
      this.turretBars.fillStyle(0xff4b3e, 1);
      this.turretBars.fillRect(x, y, Math.max(0, (t.hp / t.maxHp) * w), 3);
    }
  }

  // ----------------------------------------------------------------- input

  private updateCamera(me: Sampled['players'][number] | null, dt: number): void {
    const cam = this.cameras.main;
    const targetX = (me ? me.x : cam.midPoint.x) - cam.width / 2;
    const targetY = (me ? me.y : cam.midPoint.y) - cam.height / 2;
    const k = Math.min(1, dt * 9);
    cam.scrollX += (targetX - cam.scrollX) * k;
    cam.scrollY += (targetY - cam.scrollY) * k;
  }

  private updateInput(
    sample: Sampled,
    me: Sampled['players'][number] | null,
    _time: number,
  ): void {
    this.handleHotkeys();

    const typing = this.app.isTyping();
    const overlay = this.app.isOverlayOpen();
    let moveX = 0;
    let moveY = 0;
    if (!typing && !overlay && me && !me.dead) {
      if (this.keys.W?.isDown) moveY -= 1;
      if (this.keys.S?.isDown) moveY += 1;
      if (this.keys.A?.isDown) moveX -= 1;
      if (this.keys.D?.isDown) moveX += 1;
      const len = Math.hypot(moveX, moveY);
      if (len > 1) {
        moveX /= len;
        moveY /= len;
      }
    }

    const pointer = this.input.activePointer;
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const angle = me ? Math.atan2(world.y - me.y, world.x - me.x) : 0;
    const canFight = !typing && !overlay;
    const fire =
      canFight && (this.pointerFiring || Boolean(this.keys.SPACE?.isDown)) && Boolean(me && !me.dead);

    const now = performance.now();
    if (now - this.lastSend >= 33) {
      this.lastSend = now;
      this.app.sendInput({ moveX, moveY, angle, fire });
    }

    this.app.ui.setReticle(pointer.x, pointer.y, !typing && !overlay);
  }

  private handleHotkeys(): void {
    const just = (k?: Phaser.Input.Keyboard.Key): boolean =>
      Boolean(k && Phaser.Input.Keyboard.JustDown(k));
    const typing = this.app.isTyping();

    if (just(this.keys.ESC)) {
      this.app.ui.escape();
      return;
    }
    if (typing) return;
    if (just(this.keys.T)) this.app.ui.toggleTech();
    if (just(this.keys.E) && !this.app.isOverlayOpen()) this.app.sendAction('operate');
    if (just(this.keys.R) && !this.app.isOverlayOpen()) this.app.sendAction('repair');
    if (just(this.keys.ENTER)) this.app.ui.focusChat();
  }

  // -------------------------------------------------------------- darkness

  private drawDarkness(sample: Sampled, time: number): void {
    const canvas = this.dark;
    const ctx = this.dctx;
    if (!canvas || !ctx) return;
    const w = Math.max(1, Math.round(this.scale.width));
    const h = Math.max(1, Math.round(this.scale.height));
    if (this.darkW !== w || this.darkH !== h) {
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      this.darkW = w;
      this.darkH = h;
    }
    const cam = this.cameras.main;
    const view = cam.worldView;
    const zoom = cam.zoom;
    const sx = (x: number): number => (x - view.x) * zoom;
    const sy = (y: number): number => (y - view.y) * zoom;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(3, 4, 6, 0.935)';
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'destination-out';

    const cutRadial = (x: number, y: number, r: number, strength: number): void => {
      if (r <= 1) return;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgba(0,0,0,${strength})`);
      grad.addColorStop(0.55, `rgba(0,0,0,${strength * 0.82})`);
      grad.addColorStop(0.8, `rgba(0,0,0,${strength * 0.32})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };

    const cutCone = (
      x: number,
      y: number,
      angle: number,
      spread: number,
      r: number,
      strength: number,
    ): void => {
      if (r <= 1) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      grad.addColorStop(0, `rgba(0,0,0,${strength})`);
      grad.addColorStop(0.4, `rgba(0,0,0,${strength * 0.9})`);
      grad.addColorStop(0.75, `rgba(0,0,0,${strength * 0.5})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, -spread / 2, spread / 2);
      ctx.closePath();
      ctx.fill();
      // bright core near the source
      ctx.fillStyle = `rgba(0,0,0,${Math.min(0.9, strength + 0.1)})`;
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(r * 0.16, 90), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // players: always-on flashlight + touch halo
    for (const p of sample.players) {
      if (p.dead) continue;
      const x = sx(p.x);
      const y = sy(p.y);
      cutCone(x, y, p.angle, FLASHLIGHT_SPREAD, p.flashRadius * zoom, 0.99);
      cutRadial(x, y, TOUCH_VISIBILITY * zoom, 0.62);
    }

    // workshop lamps
    const ws = sample.snap.workshop;
    const wsMult = this.app.tech.unlocked.includes('ws3') ? 1.45 : 1;
    cutRadial(sx(ws.x), sy(ws.y), WORKSHOP_LAMP_RADIUS * wsMult * zoom, 0.94);

    // turret lamps
    for (const t of sample.turrets) {
      cutCone(
        sx(t.x),
        sy(t.y),
        t.angle,
        TURRET_LAMP_SPREAD,
        TURRET_LAMP_RADIUS * zoom,
        0.96,
      );
    }

    // Supply caches give off a faint pulse so they can be spotted in the dark.
    for (const pu of sample.pickups) {
      let nearest = Infinity;
      for (const p of sample.players) {
        if (p.dead) continue;
        const d = Math.hypot(p.x - pu.x, p.y - pu.y);
        if (d < nearest) nearest = d;
      }
      if (nearest > 1050) continue;
      const fade = Math.max(0.35, 1 - Math.max(0, nearest - 420) / 630);
      const pulse = 0.86 + Math.sin(time / 240 + pu.id) * 0.14;
      cutRadial(sx(pu.x), sy(pu.y), 52 * zoom * pulse, 0.78 * fade);
    }

    // muzzle / explosion flashes
    for (const l of this.fx.lights) {
      const a = Math.max(0, l.life / l.max);
      cutRadial(sx(l.x), sy(l.y), l.r * zoom * (0.7 + a * 0.5), 0.85 * a);
    }

    // faint warm tint inside light where the overlay was erased
    ctx.globalCompositeOperation = 'lighter';
    for (const p of sample.players) {
      if (p.dead) continue;
      ctx.save();
      ctx.translate(sx(p.x), sy(p.y));
      ctx.rotate(p.angle);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, p.flashRadius * zoom);
      grad.addColorStop(0, 'rgba(255, 212, 150, 0.10)');
      grad.addColorStop(0.6, 'rgba(255, 190, 120, 0.045)');
      grad.addColorStop(1, 'rgba(255, 180, 100, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, p.flashRadius * zoom, -FLASHLIGHT_SPREAD / 2, FLASHLIGHT_SPREAD / 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    const wg = ctx.createRadialGradient(sx(ws.x), sy(ws.y), 0, sx(ws.x), sy(ws.y), WORKSHOP_LAMP_RADIUS * wsMult * zoom);
    wg.addColorStop(0, 'rgba(255, 96, 64, 0.12)');
    wg.addColorStop(0.6, 'rgba(255, 80, 50, 0.05)');
    wg.addColorStop(1, 'rgba(255, 70, 40, 0)');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.arc(sx(ws.x), sy(ws.y), WORKSHOP_LAMP_RADIUS * wsMult * zoom, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalCompositeOperation = 'source-over';
  }
}
