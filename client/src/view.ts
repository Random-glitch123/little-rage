import type {
  PickupSnap,
  PlayerSnap,
  Snapshot,
  TurretSnap,
  ZombieSnap,
} from '../../shared/src/index';

interface Frame {
  snap: Snapshot;
  at: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export interface Sampled {
  snap: Snapshot;
  players: PlayerSnap[];
  zombies: ZombieSnap[];
  turrets: TurretSnap[];
  pickups: PickupSnap[];
  at: number;
}

export class SnapshotBuffer {
  private frames: Frame[] = [];

  push(snap: Snapshot, at = performance.now()): void {
    this.frames.push({ snap, at });
    if (this.frames.length > 24) this.frames.shift();
  }

  get latest(): Snapshot | null {
    return this.frames.length ? this.frames[this.frames.length - 1].snap : null;
  }

  clear(): void {
    this.frames = [];
  }

  sample(now: number, delay = 90): Sampled | null {
    if (!this.frames.length) return null;
    const target = now - delay;
    let a = this.frames[0];
    let b = this.frames[0];

    if (target >= this.frames[this.frames.length - 1].at) {
      a = this.frames[this.frames.length - 1];
      b = a;
    } else if (target > this.frames[0].at) {
      for (let i = 0; i < this.frames.length - 1; i++) {
        const cur = this.frames[i];
        const nxt = this.frames[i + 1];
        if (cur.at <= target && nxt.at >= target) {
          a = cur;
          b = nxt;
          break;
        }
      }
    }

    const span = b.at - a.at;
    const t = span > 0 ? Math.max(0, Math.min(1, (target - a.at) / span)) : 1;

    return {
      snap: b.snap,
      players: this.interpPlayers(a.snap.players, b.snap.players, t),
      zombies: this.interpZombies(a.snap.zombies, b.snap.zombies, t),
      turrets: this.interpTurrets(a.snap.turrets, b.snap.turrets, t),
      pickups: b.snap.pickups,
      at: b.at,
    };
  }

  private interpPlayers(from: PlayerSnap[], to: PlayerSnap[], t: number): PlayerSnap[] {
    const map = new Map<string, PlayerSnap>();
    for (const p of from) map.set(p.id, p);
    return to.map((p) => {
      const prev = map.get(p.id);
      if (!prev || t >= 1) return p;
      return {
        ...p,
        x: lerp(prev.x, p.x, t),
        y: lerp(prev.y, p.y, t),
        angle: lerpAngle(prev.angle, p.angle, t),
      };
    });
  }

  private interpZombies(from: ZombieSnap[], to: ZombieSnap[], t: number): ZombieSnap[] {
    const map = new Map<number, ZombieSnap>();
    for (const z of from) map.set(z.id, z);
    return to.map((z) => {
      const prev = map.get(z.id);
      if (!prev || t >= 1) return z;
      let angle = z.angle;
      if (prev.angle !== z.angle) {
        let d = z.angle - prev.angle;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        if (Math.abs(d) < 1.2) angle = prev.angle + d * t;
      }
      return {
        ...z,
        x: lerp(prev.x, z.x, t),
        y: lerp(prev.y, z.y, t),
        angle,
      };
    });
  }

  private interpTurrets(from: TurretSnap[], to: TurretSnap[], t: number): TurretSnap[] {
    const map = new Map<number, TurretSnap>();
    for (const s of from) map.set(s.id, s);
    return to.map((s) => {
      const prev = map.get(s.id);
      if (!prev || t >= 1) return s;
      return {
        ...s,
        angle: lerpAngle(prev.angle, s.angle, t),
      };
    });
  }
}
