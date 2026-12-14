import Phaser from 'phaser';
import { SPLAT_KEY } from './pixelart';
import type { ZombieTier } from '../../../shared/src/index';

interface Shot {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: number;
  life: number;
  max: number;
  width: number;
}

interface Flame {
  x: number;
  y: number;
  r: number;
  life: number;
  max: number;
  color: number;
}

interface Arc {
  points: { x: number; y: number }[];
  life: number;
  max: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: number;
  size: number;
}

export interface FxLight {
  x: number;
  y: number;
  r: number;
  color: number;
  life: number;
  max: number;
}

interface FloatText {
  text: Phaser.GameObjects.Text;
  life: number;
}

interface Splat {
  sprite: Phaser.GameObjects.Image;
  life: number;
}

const MAX_SPLATS = 70;

export class Fx {
  private scene: Phaser.Scene;
  private g: Phaser.GameObjects.Graphics;
  private shots: Shot[] = [];
  private flames: Flame[] = [];
  private arcs: Arc[] = [];
  private particles: Particle[] = [];
  private floaters: FloatText[] = [];
  private splats: Splat[] = [];
  lights: FxLight[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.g = scene.add.graphics().setDepth(30);
  }

  shot(x1: number, y1: number, x2: number, y2: number, color: number, width = 2): void {
    this.shots.push({ x1, y1, x2, y2, color, life: 0.1, max: 0.1, width });
    this.lights.push({ x: x2, y: y2, r: 110, color, life: 0.08, max: 0.08 });
  }

  turretShot(x1: number, y1: number, x2: number, y2: number, color: number): void {
    this.shots.push({ x1, y1, x2, y2, color, life: 0.09, max: 0.09, width: 3 });
    this.lights.push({ x: x2, y: y2, r: 130, color, life: 0.1, max: 0.1 });
  }

  flame(x: number, y: number, radius: number): void {
    this.flames.push({ x, y, r: radius, life: 0.28, max: 0.28, color: 0xff8a2a });
    this.lights.push({ x, y, r: radius * 2.4, color: 0xff9a3a, life: 0.22, max: 0.22 });
    for (let i = 0; i < 7; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 90,
        vy: (Math.random() - 0.5) * 90,
        life: 0.25 + Math.random() * 0.2,
        max: 0.45,
        color: Math.random() < 0.5 ? 0xffb347 : 0xff5a2a,
        size: 2 + Math.random() * 3,
      });
    }
  }

  arc(x1: number, y1: number, x2: number, y2: number): void {
    const pts: { x: number; y: number }[] = [{ x: x1, y: y1 }];
    const segs = 5;
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const nx = -(y2 - y1);
      const ny = x2 - x1;
      const len = Math.hypot(nx, ny) || 1;
      const off = (Math.random() - 0.5) * 22;
      pts.push({
        x: x1 + (x2 - x1) * t + (nx / len) * off,
        y: y1 + (y2 - y1) * t + (ny / len) * off,
      });
    }
    pts.push({ x: x2, y: y2 });
    this.arcs.push({ points: pts, life: 0.16, max: 0.16 });
    this.lights.push({ x: x2, y: y2, r: 130, color: 0x6fb8ff, life: 0.12, max: 0.12 });
  }

  hit(x: number, y: number): void {
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 110;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 30,
        life: 0.28 + Math.random() * 0.22,
        max: 0.5,
        color: Math.random() < 0.4 ? 0xff5a5a : 0x9e1626,
        size: 1 + Math.random() * 2,
      });
    }
  }

  kill(x: number, y: number, tier: ZombieTier, pts?: number): void {
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 50 + Math.random() * 180;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        life: 0.4 + Math.random() * 0.5,
        max: 0.9,
        color: Math.random() < 0.3 ? 0xd9569a : Math.random() < 0.5 ? 0xc42432 : 0x7a1020,
        size: 1 + Math.random() * 3,
      });
    }
    if (pts) this.floatText(x, y - 16, `+${pts}`, 0xffb347);
    this.splat(x, y, tier);
  }

  splat(x: number, y: number, _tier: ZombieTier): void {
    if (this.splats.length >= MAX_SPLATS) {
      const old = this.splats.shift();
      old?.sprite.destroy();
    }
    const sprite = this.scene.add
      .image(x, y, SPLAT_KEY)
      .setDepth(2)
      .setAlpha(0.75)
      .setRotation(Math.random() * Math.PI * 2)
      .setScale(0.7 + Math.random() * 0.8);
    this.splats.push({ sprite, life: 26 });
  }

  floatText(x: number, y: number, text: string, color: number): void {
    if (this.floaters.length > 24) {
      const old = this.floaters.shift();
      old?.text.destroy();
    }
    const t = this.scene.add
      .text(x, y, text, {
        fontFamily: '"Press Start 2P", monospace',
        fontSize: '8px',
        color: `#${color.toString(16).padStart(6, '0')}`,
      })
      .setOrigin(0.5)
      .setDepth(32)
      .setStroke('#0a0506', 3);
    this.floaters.push({ text: t, life: 0.9 });
  }

  update(dt: number): void {
    for (const shot of this.shots) shot.life -= dt;
    for (const f of this.flames) f.life -= dt;
    for (const a of this.arcs) a.life -= dt;
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 260 * dt;
      p.vx *= 0.98;
    }
    for (const l of this.lights) l.life -= dt;
    for (const s of this.splats) s.life -= dt;
    for (const f of this.floaters) {
      f.life -= dt;
      f.text.y -= dt * 22;
      f.text.setAlpha(Math.max(0, f.life / 0.9));
    }

    this.shots = this.shots.filter((s) => s.life > 0);
    this.flames = this.flames.filter((f) => f.life > 0);
    this.arcs = this.arcs.filter((a) => a.life > 0);
    this.particles = this.particles.filter((p) => p.life > 0);
    this.lights = this.lights.filter((l) => l.life > 0);
    this.floaters = this.floaters.filter((f) => {
      if (f.life <= 0) {
        f.text.destroy();
        return false;
      }
      return true;
    });
    this.splats = this.splats.filter((s) => {
      if (s.life <= 0) {
        s.sprite.destroy();
        return false;
      }
      if (s.life < 4) s.sprite.setAlpha(Math.max(0, s.life / 4) * 0.75);
      return true;
    });

    this.g.clear();
    for (const shot of this.shots) {
      const a = shot.life / shot.max;
      this.g.lineStyle(shot.width + 1, 0x0a0506, a * 0.7);
      this.g.lineBetween(shot.x1, shot.y1, shot.x2, shot.y2);
      this.g.lineStyle(shot.width, shot.color, a);
      this.g.lineBetween(shot.x1, shot.y1, shot.x2, shot.y2);
      this.g.fillStyle(0xfff2c4, a);
      this.g.fillCircle(shot.x1, shot.y1, 3 + shot.width);
    }
    for (const f of this.flames) {
      const a = f.life / f.max;
      this.g.fillStyle(0xff5a1e, a * 0.25);
      this.g.fillCircle(f.x, f.y, f.r);
      this.g.fillStyle(0xffa02a, a * 0.4);
      this.g.fillCircle(f.x, f.y, f.r * 0.6);
      this.g.fillStyle(0xffe08a, a * 0.5);
      this.g.fillCircle(f.x, f.y, f.r * 0.25);
    }
    for (const arc of this.arcs) {
      const a = arc.life / arc.max;
      this.g.lineStyle(4, 0x2a6b9a, a * 0.7);
      this.g.beginPath();
      this.g.moveTo(arc.points[0].x, arc.points[0].y);
      for (let i = 1; i < arc.points.length; i++) this.g.lineTo(arc.points[i].x, arc.points[i].y);
      this.g.strokePath();
      this.g.lineStyle(1, 0xd8f6ff, a);
      this.g.beginPath();
      this.g.moveTo(arc.points[0].x, arc.points[0].y);
      for (let i = 1; i < arc.points.length; i++) this.g.lineTo(arc.points[i].x, arc.points[i].y);
      this.g.strokePath();
    }
    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.max);
      this.g.fillStyle(p.color, a);
      this.g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
  }

  clear(): void {
    this.shots = [];
    this.flames = [];
    this.arcs = [];
    this.particles = [];
    this.lights = [];
    for (const f of this.floaters) f.text.destroy();
    this.floaters = [];
    for (const s of this.splats) s.sprite.destroy();
    this.splats = [];
    this.g.clear();
  }
}
