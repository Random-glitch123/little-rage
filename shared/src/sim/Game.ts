import {
  ARENA_CX,
  ARENA_CY,
  ARENA_H,
  ARENA_W,
  BASE_FLASH_RADIUS,
  BASE_SPEED,
  BLEED_TIME,
  DAMAGE_REGEN_DELAY,
  DAMAGE_REGEN_RATE,
  FIRST_PREP_TIME,
  FLASH_PER_LEVEL,
  INTERACT_RANGE,
  INTERMISSION_TIME,
  MAX_ZOMBIES_ALIVE,
  PAUSE_CHOICE_TIME,
  PLAYER_RADIUS,
  REVIVE_TIME,
  SPAWN_MIN_PLAYER_DIST,
  xpForLevel,
} from '../config';
import { DOUBLE_TAP_MULT, JUGG_HEALTH, PERK_MAP, SPEED_COLA_RELOAD_MULT } from '../perks';
import type {
  BulletSnap,
  GameEvent,
  InputState,
  InteractableSnap,
  Phase,
  PickupSnap,
  PlayerSnap,
  PowerUpType,
  Snapshot,
  UpgradeCard,
  ZombieSnap,
  ZombieTier,
} from '../types';
import { UPGRADES } from '../upgrades';
import {
  PAP_COST,
  PAP_DAMAGE_MULT,
  START_WEAPON,
  WEAPONS,
  weaponName,
} from '../weapons';
import { TIERS, pickTier, waveHealthMult, waveSpeedMult, waveZombieCount } from '../zombies';
import {
  isAoeUpgrade,
  isDeathAuraUpgrade,
  isWeaponUpgrade,
  MAX_UPGRADE_LEVEL,
  weaponIdFromUpgrade,
} from '../upgrades';

export interface WeaponInst {
  def: string;
  mag: number;
  upgraded: boolean;
}

export interface SimPlayer {
  id: string;
  name: string;
  x: number;
  y: number;
  angle: number;
  input: InputState;
  weapons: (WeaponInst | null)[];
  slot: number;
  fireCd: number;
  reloadT: number;
  hp: number;
  points: number;
  xp: number;
  level: number;
  perks: string[];
  quickReviveUsed: boolean;
  downed: boolean;
  dead: boolean;
  bleed: number;
  autoRevive: number;
  reviveTarget: string | null;
  reviveT: number;
  lastHit: number;
  pending: UpgradeCard[] | null;
  pauseLeft: number;
  upgrades: Record<string, number>;
  kills: number;
  revives: number;
  totalPoints: number;
  pressInteract: boolean;
  pressReload: boolean;
  switchTo: number | null;
}

interface Zombie {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  tier: ZombieTier;
  speed: number;
  radius: number;
  damage: number;
  orbitAngle: number;
  orbitDir: number;
  orbitDist: number;
  atkCd: number;
  auraCd: number;
  hit: number;
}

interface Bullet {
  id: number;
  owner: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
}

interface Pickup {
  id: number;
  x: number;
  y: number;
  type: PowerUpType;
  ttl: number;
}

export interface Interactable {
  id: string;
  kind: 'shop' | 'pap';
  x: number;
  y: number;
  perk?: string;
}

const MOVABLE_R = PLAYER_RADIUS + 6;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function d2(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function angleLerp(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** Shared movement helper used by both the sim and client-side prediction. */
export function stepPlayer(
  p: { x: number; y: number },
  moveX: number,
  moveY: number,
  speed: number,
  dt: number,
): void {
  let mx = moveX;
  let my = moveY;
  const len = Math.hypot(mx, my);
  if (len > 1) {
    mx /= len;
    my /= len;
  }
  p.x = clamp(p.x + mx * speed * dt, MOVABLE_R, ARENA_W - MOVABLE_R);
  p.y = clamp(p.y + my * speed * dt, MOVABLE_R, ARENA_H - MOVABLE_R);
}

function newWeapon(id: string): WeaponInst {
  const def = WEAPONS[id];
  return { def: id, mag: def.mag, upgraded: false };
}

export class GameSim {
  mode: 'solo' | 'coop';
  t = 0;
  tickCount = 0;
  phase: Phase = 'intermission';
  wave = 1;
  waveTarget = 0;
  spawned = 0;
  waveKilled = 0;
  spawnAcc = 0;
  interLeft = FIRST_PREP_TIME;
  paused = false;
  zombies = new Map<number, Zombie>();
  players = new Map<string, SimPlayer>();
  bullets: Bullet[] = [];
  pickups: Pickup[] = [];
  interactables: Interactable[] = [];
  effects = { instakill: 0, doublepoints: 0, firesale: 0 };
  events: GameEvent[] = [];
  gameOverSent = false;

  private zid = 1;
  private bid = 1;
  private pickupId = 1;

  constructor(mode: 'solo' | 'coop', roster: { id: string; name: string }[] = []) {
    this.mode = mode;
    this.buildInteractables();
    for (const p of roster) this.addPlayer(p.id, p.name);
  }

  private buildInteractables(): void {
    // Central shop at arena center
    this.interactables.push({
      id: 'shop',
      kind: 'shop',
      x: ARENA_CX,
      y: ARENA_CY,
    });
  }

  addPlayer(id: string, name: string): SimPlayer {
    const i = this.players.size;
    const a = i * 2.399963;
    const r = 34 + (i % 5) * 28;
    const p: SimPlayer = {
      id,
      name: name.slice(0, 16) || 'Survivor',
      x: ARENA_CX + Math.cos(a) * r,
      y: ARENA_CY + Math.sin(a) * r,
      angle: 0,
      input: { moveX: 0, moveY: 0, angle: 0, fire: false },
      weapons: [newWeapon(START_WEAPON), null],
      slot: 0,
      fireCd: 0,
      reloadT: 0,
      hp: 100,
      points: 500,
      xp: 0,
      level: 1,
      perks: [],
      quickReviveUsed: false,
      downed: false,
      dead: false,
      bleed: 0,
      autoRevive: 0,
      reviveTarget: null,
      reviveT: 0,
      lastHit: 99,
      pending: null,
      pauseLeft: 0,
      upgrades: {},
      kills: 0,
      revives: 0,
      totalPoints: 500,
      pressInteract: false,
      pressReload: false,
      switchTo: null,
    };
    this.players.set(id, p);
    return p;
  }

  removePlayer(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    for (const other of this.players.values()) {
      if (other.reviveTarget === id) {
        other.reviveTarget = null;
        other.reviveT = 0;
      }
    }
  }

  setInput(id: string, input: InputState): void {
    const p = this.players.get(id);
    if (!p) return;
    p.input.moveX = clamp(Number(input.moveX) || 0, -1, 1);
    p.input.moveY = clamp(Number(input.moveY) || 0, -1, 1);
    p.input.angle = Number(input.angle) || 0;
    p.input.fire = Boolean(input.fire);
  }

  action(id: string, a: 'reload' | 'interact' | 'switch' | 'buy_gun' | 'buy_med' | 'buy_upgrade', v?: string | number, v2?: number): void {
    const p = this.players.get(id);
    if (!p || p.dead) return;
    if (a === 'interact') p.pressInteract = true;
    else if (a === 'reload') p.pressReload = true;
    else if (a === 'switch') p.switchTo = typeof v === 'number' ? v : null;
    else if (a === 'buy_gun') this.buyGun(p, String(v), v2!);
    else if (a === 'buy_med') this.buyMed(p, String(v));
    else if (a === 'buy_upgrade') this.buyUpgrade(p, String(v));
  }

  public buyGun(p: SimPlayer, gunId: string, slot: number): void {
    const def = WEAPONS[gunId];
    if (!def) return;
    const cost = this.getGunCost(gunId);
    if (p.points < cost) return this.deny(p);
    p.points -= cost;
    if (!p.weapons[slot]) {
      p.weapons[slot] = { def: gunId, mag: def.mag, upgraded: false };
    } else {
      p.weapons[slot] = { def: gunId, mag: def.mag, upgraded: false };
    }
    p.slot = slot;
    this.events.push({ k: 'buy', x: p.x, y: p.y, label: def.name });
  }

  private getGunCost(gunId: string): number {
    const costs: Record<string, number> = {
      mp40: 1500, stg: 2000, trench: 1800, mg42: 3000, ptrs: 4000, raygun: 5000
    };
    return costs[gunId] || 1000;
  }

  public buyMed(p: SimPlayer, medId: string): void {
    const costs: Record<string, number> = { medkit: 500, bandage: 200, stim: 1500 };
    const cost = costs[medId];
    if (!cost) return;
    if (p.points < cost) return this.deny(p);
    p.points -= cost;
    
    if (medId === 'medkit') {
      p.hp = Math.min(this.maxHp(p), p.hp + 50);
    } else if (medId === 'bandage') {
      p.hp = Math.min(this.maxHp(p), p.hp + 25);
    } else if (medId === 'stim') {
      p.hp = Math.min(this.maxHp(p), p.hp + 100);
      // Speed boost handled by upgrade system
    }
    this.events.push({ k: 'buy', x: p.x, y: p.y, label: medId });
  }

  public buyUpgrade(p: SimPlayer, upgradeId: string): void {
    const costs: Record<string, number> = {
      dmg: 1000, firerate: 1000, reload: 1000, penetration: 2000,
      speed: 1000, health: 1500, flash: 1000, points: 1500,
      aoe: 2500, deathaura: 3000
    };
    const cost = costs[upgradeId];
    if (!cost) return;
    if (p.points < cost) return this.deny(p);
    
    const cur = p.upgrades[upgradeId] || 0;
    if (cur >= 20) return this.deny(p);
    
    p.points -= cost;
    p.upgrades[upgradeId] = cur + 1;
    
    if (upgradeId === 'health') {
      const prevMax = this.maxHp(p) - 25;
      const nextMax = this.maxHp(p);
      if (nextMax > prevMax) p.hp += nextMax - prevMax;
    }
    
    this.events.push({ k: 'buy', x: p.x, y: p.y, label: upgradeId });
  }

  maxHp(p: SimPlayer): number {
    return 100 + (p.perks.includes('juggernog') ? JUGG_HEALTH : 0) + 25 * (p.upgrades.health || 0);
  }

  flashRadius(p: SimPlayer): number {
    return BASE_FLASH_RADIUS * (1 + FLASH_PER_LEVEL * (p.upgrades.flash || 0));
  }

  private speedOf(p: SimPlayer): number {
    return BASE_SPEED * (1 + 0.07 * (p.upgrades.speed || 0));
  }

  // ---------------------------------------------------------------- tick

  tick(dt: number): void {
    this.t += dt;
    this.tickCount++;
    this.events = [];
    if (this.phase === 'gameover') {
      this.decayVisuals(dt);
      return;
    }

    this.paused = false;
    for (const p of this.players.values()) if (p.pending) this.paused = true;

    if (this.paused) {
      for (const p of this.players.values()) {
        if (!p.pending) continue;
        p.pauseLeft -= dt;
        if (p.pauseLeft <= 0) {
          const pick = p.pending[Math.floor(Math.random() * p.pending.length)];
          this.pickUpgrade(p.id, pick.id);
        }
      }
    }

    for (const p of this.players.values()) this.updatePlayer(p, dt);

    if (!this.paused) {
      this.updateSpawning(dt);
      const targets = this.aliveTargets();
      for (const z of this.zombies.values()) this.updateZombie(z, dt, targets);
    }

    this.updatePickups(dt);
    this.decayVisuals(dt);

    this.effects.instakill = Math.max(0, this.effects.instakill - dt);
    this.effects.doublepoints = Math.max(0, this.effects.doublepoints - dt);
    this.effects.firesale = Math.max(0, this.effects.firesale - dt);

    if (this.phase === 'active' && this.spawned >= this.waveTarget && this.zombies.size === 0) {
      this.finishWave();
    }

    if (this.phase === 'intermission') {
      this.interLeft -= dt;
      if (this.interLeft <= 0) this.startWave(this.wave);
    }

    this.checkGameOver();
  }

  private decayVisuals(dt: number): void {
    for (const b of this.bullets) b.life -= dt;
    if (this.bullets.length) this.bullets = this.bullets.filter((b) => b.life > 0);
  }

  private aliveTargets(): SimPlayer[] {
    const alive: SimPlayer[] = [];
    const downed: SimPlayer[] = [];
    for (const p of this.players.values()) {
      if (p.dead) continue;
      if (p.downed) downed.push(p);
      else alive.push(p);
    }
    return alive.length ? alive : downed;
  }

  private checkGameOver(): void {
    if (this.phase === 'gameover' || this.players.size === 0) return;
    let anyUp = false;
    for (const p of this.players.values()) if (!p.dead && !p.downed) anyUp = true;
    if (!anyUp) {
      this.phase = 'gameover';
      if (!this.gameOverSent) {
        this.gameOverSent = true;
        this.events.push({ k: 'gameover' });
      }
    }
  }

  // ------------------------------------------------------------- player

  private updatePlayer(p: SimPlayer, dt: number): void {
    if (p.dead) return;

    if (p.downed) {
      if (p.autoRevive > 0) {
        p.autoRevive -= dt;
        if (p.autoRevive <= 0) this.revive(p, true);
      } else if (!p.perks.includes('quickrevive') || p.quickReviveUsed) {
        p.bleed -= dt;
        if (p.bleed <= 0) {
          p.dead = true;
          p.downed = false;
        }
      }
      this.consumePresses(p);
      return;
    }

    if (p.reviveTarget) {
      const mate = this.players.get(p.reviveTarget);
      if (!mate || !mate.downed || mate.dead || d2(p.x, p.y, mate.x, mate.y) > 130 * 130) {
        p.reviveTarget = null;
        p.reviveT = 0;
      } else {
        p.reviveT += dt;
        if (p.reviveT >= REVIVE_TIME) {
          this.revive(mate);
          p.revives++;
          p.reviveTarget = null;
          p.reviveT = 0;
        }
      }
    }

    const speed = this.speedOf(p) * (p.reviveTarget ? 0.55 : 1);
    stepPlayer(p, p.input.moveX, p.input.moveY, speed, dt);
    p.angle = p.input.angle;

    if (p.pressReload) this.beginReload(p);
    if (p.switchTo !== null) {
      const s = p.switchTo;
      if ((s === 0 || s === 1) && p.weapons[s]) p.slot = s;
      p.switchTo = null;
    }
    if (p.pressInteract) this.tryInteract(p);

    if (p.reloadT > 0) {
      p.reloadT -= dt;
      if (p.reloadT <= 0) this.finishReload(p);
    }

    p.fireCd -= dt;
    p.lastHit += dt;
    const max = this.maxHp(p);
    if (p.lastHit > DAMAGE_REGEN_DELAY && p.hp < max) {
      p.hp = Math.min(max, p.hp + DAMAGE_REGEN_RATE * dt);
    }

    const w = p.weapons[p.slot];
    if (w && p.input.fire && p.reloadT <= 0 && p.fireCd <= 0) {
      if (w.mag > 0) this.shoot(p, w);
      else this.beginReload(p);
    }

    this.consumePresses(p);
  }

  private consumePresses(p: SimPlayer): void {
    p.pressInteract = false;
    p.pressReload = false;
    p.switchTo = null;
  }

  private beginReload(p: SimPlayer): void {
    const w = p.weapons[p.slot];
    if (!w || p.reloadT > 0) return;
    const def = WEAPONS[w.def];
    if (w.mag >= def.mag) return;
    const reloadMult = (1 + 0.15 * (p.upgrades.reload || 0)) * (p.perks.includes('speedcola') ? SPEED_COLA_RELOAD_MULT : 1);
    p.reloadT = def.reload / reloadMult;
  }

  private finishReload(p: SimPlayer): void {
    const w = p.weapons[p.slot];
    p.reloadT = 0;
    if (!w) return;
    const def = WEAPONS[w.def];
    w.mag = def.mag;
  }

  // -------------------------------------------------------------- combat

  private shoot(p: SimPlayer, w: WeaponInst): void {
    const def = WEAPONS[w.def];
    const rateMult = (1 + 0.12 * (p.upgrades.firerate || 0)) * (p.perks.includes('doubletap') ? DOUBLE_TAP_MULT : 1);
    p.fireCd = 1 / Math.max(0.2, def.rate * rateMult);
    w.mag--;

    let dmg = def.damage * (1 + 0.15 * (p.upgrades.dmg || 0)) * (w.upgraded ? PAP_DAMAGE_MULT : 1);
    if (this.effects.instakill > 0) dmg = 1e6;

    this.events.push({ k: 'shot', x: p.x, y: p.y, p: p.id, w: w.def });

    for (let i = 0; i < def.pellets; i++) {
      const a = p.angle + (Math.random() - 0.5) * def.spread;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const hit = this.rayHit(p.x, p.y, dx, dy, def.range);
      const ex = hit ? p.x + dx * hit.t * 0.98 : p.x + dx * def.range;
      const ey = hit ? p.y + dy * hit.t * 0.98 : p.y + dy * def.range;
      this.bullets.push({ id: this.bid++, owner: p.id, x1: p.x, y1: p.y, x2: ex, y2: ey, life: 0.07 });

      if (!hit) continue;
      const z = this.zombies.get(hit.id);
      if (!z) continue;
      this.damageZombie(z, dmg, p);
      this.events.push({ k: 'hit', x: ex, y: ey });
      if (def.splash) this.splash(ex, ey, def.splash, dmg * 0.6, p);
      // AOE upgrade: explosive rounds on every hit
      const aoeLvl = p.upgrades.aoe || 0;
      if (aoeLvl > 0) {
        const radius = 90 + 20 * aoeLvl;
        const aoeDmg = dmg * (0.35 + 0.05 * aoeLvl);
        this.splash(ex, ey, radius, aoeDmg, p);
      }
      // Penetration upgrade: continue ray to hit more zombies
      const penLvl = p.upgrades.penetration || 0;
      if (penLvl > 0) {
        let penRange = def.range - hit.t;
        let penX = ex;
        let penY = ey;
        let penDmg = dmg * (0.5 + 0.1 * penLvl);
        for (let i = 0; i < penLvl; i++) {
          const nextHit = this.rayHit(penX, penY, dx, dy, penRange);
          if (!nextHit) break;
          const nz = this.zombies.get(nextHit.id);
          if (!nz) break;
          this.damageZombie(nz, penDmg, p);
          this.events.push({ k: 'hit', x: penX + dx * nextHit.t, y: penY + dy * nextHit.t });
          penX += dx * nextHit.t;
          penY += dy * nextHit.t;
          penRange -= nextHit.t;
          penDmg *= 0.7;
        }
      }
    }
  }

  private rayHit(
    px: number,
    py: number,
    dx: number,
    dy: number,
    range: number,
  ): { id: number; t: number } | null {
    let best: { id: number; t: number } | null = null;
    for (const z of this.zombies.values()) {
      const ox = z.x - px;
      const oy = z.y - py;
      const t = ox * dx + oy * dy;
      if (t < 0 || t > range) continue;
      const cx = px + dx * t;
      const cy = py + dy * t;
      const rr = z.radius + 6;
      if ((z.x - cx) ** 2 + (z.y - cy) ** 2 <= rr * rr) {
        if (!best || t < best.t) best = { id: z.id, t };
      }
    }
    return best;
  }

  private splash(x: number, y: number, radius: number, dmg: number, owner: SimPlayer): void {
    const r2 = radius * radius;
    for (const z of Array.from(this.zombies.values())) {
      if (d2(x, y, z.x, z.y) <= r2) this.damageZombie(z, dmg, owner);
    }
  }

  private damageZombie(z: Zombie, dmg: number, owner: SimPlayer): void {
    if (z.hp <= 0) return;
    z.hp -= dmg;
    z.hit = 0.12;
    if (z.hp <= 0) this.killZombie(z, owner);
  }

  private killZombie(z: Zombie, owner: SimPlayer): void {
    this.zombies.delete(z.id);
    this.waveKilled++;

    const tier = TIERS[z.tier];
    let pts = tier.points;
    if (this.effects.doublepoints > 0) pts *= 2;
    pts = Math.round(pts * (1 + 0.1 * (owner.upgrades.points || 0)));

    this.givePoints(owner, pts);
    owner.kills++;
    owner.xp += Math.round(tier.points * 1.5);
    this.levelCheck(owner);

    if (z.tier === 'mutated') {
      // mutated zombies always drop points
      this.givePoints(owner, 80);
    }

    for (const other of this.players.values()) {
      if (other.id !== owner.id && !other.dead) this.givePoints(other, Math.round(pts * 0.3), true);
    }

    this.events.push({ k: 'kill', x: z.x, y: z.y, tier: z.tier, p: owner.id, pts });

    const dropChance =
      z.tier === 'mutated' || z.tier === 'radioactive'
        ? 0.28
        : z.tier === 'fast' || z.tier === 'baby'
          ? 0.12
          : 0.1;
    if (this.pickups.length < 6 && Math.random() < dropChance) {
      this.spawnPickup(z.x, z.y, this.rollPowerUp());
    }
  }

  private splashDamagePlayer(p: SimPlayer, dmg: number): void {
    if (p.dead || p.downed) return;
    p.hp -= dmg;
    p.lastHit = 0;
    if (p.hp <= 0) this.downPlayer(p);
  }

  private downPlayer(p: SimPlayer): void {
    p.hp = 0;
    p.downed = true;
    p.reviveTarget = null;
    p.reviveT = 0;
    p.reloadT = 0;
    p.bleed = BLEED_TIME;
    this.events.push({ k: 'down', x: p.x, y: p.y, p: p.id });

    if (p.perks.includes('quickrevive') && !p.quickReviveUsed) {
      p.autoRevive = 3;
    } else if (this.mode === 'solo' && this.players.size === 1) {
      p.dead = true;
      p.downed = false;
    }
  }

  private revive(p: SimPlayer, viaQuickRevive = false): void {
    if (!p.downed) return;
    p.downed = false;
    p.dead = false;
    p.hp = Math.round(this.maxHp(p) * 0.55);
    p.bleed = 0;
    p.autoRevive = 0;
    if (viaQuickRevive) {
      p.perks = p.perks.filter((x) => x !== 'quickrevive');
      p.quickReviveUsed = true;
    }
    this.events.push({ k: 'revive', x: p.x, y: p.y, p: p.id });
  }

  private givePoints(p: SimPlayer, pts: number, silent = false): void {
    p.points += pts;
    p.totalPoints += pts;
    if (!silent) {
      // no per-tick event; the kill event carries the payload
    }
  }

  private levelCheck(p: SimPlayer): void {
    while (p.xp >= xpForLevel(p.level)) {
      p.xp -= xpForLevel(p.level);
      p.level++;
      const pool = UPGRADES.slice();
      const picks: UpgradeCard[] = [];
      while (picks.length < 3 && pool.length) {
        const i = Math.floor(Math.random() * pool.length);
        picks.push(pool.splice(i, 1)[0]);
      }
      p.pending = picks;
      p.pauseLeft = PAUSE_CHOICE_TIME;
      this.events.push({ k: 'levelup', x: p.x, y: p.y, p: p.id });
    }
  }

  pickUpgrade(playerId: string, upgradeId: string): void {
    const p = this.players.get(playerId);
    if (!p || !p.pending) return;
    if (!p.pending.some((u) => u.id === upgradeId)) return;

    // --- weapon unlocks (replaces mystery box) ---
    if (isWeaponUpgrade(upgradeId)) {
      const wid = weaponIdFromUpgrade(upgradeId);
      if (wid && WEAPONS[wid]) {
        // give to slot 1 if empty, otherwise refill mag + give points
        if (!p.weapons[1]) {
          p.weapons[1] = newWeapon(wid);
          p.slot = 1;
        } else {
          const w = p.weapons[1];
          const def = WEAPONS[w.def];
          w.mag = def.mag;
          this.givePoints(p, 500);
        }
        this.events.push({
          k: 'buy',
          x: p.x,
          y: p.y,
          label: 'Unlocked ' + WEAPONS[wid].name,
        });
        p.pending = null;
        p.pauseLeft = 0;
        return;
      }
    }

    // --- cap normal upgrades at MAX_UPGRADE_LEVEL ---
    const cur = p.upgrades[upgradeId] || 0;
    if (cur >= MAX_UPGRADE_LEVEL) {
      // already maxed, give points instead
      this.givePoints(p, 500);
      p.pending = null;
      p.pauseLeft = 0;
      return;
    }

    p.upgrades[upgradeId] = cur + 1;

    const prevMax = this.maxHp(p);
    const nextMax = this.maxHp(p);
    if (nextMax > prevMax) p.hp += nextMax - prevMax;
    p.pending = null;
    p.pauseLeft = 0;
  }

  // ---------------------------------------------------------- interaction

  private tryInteract(p: SimPlayer): void {
    let bestMate: SimPlayer | null = null;
    let bestD = 120 * 120;
    for (const other of this.players.values()) {
      if (other.id === p.id || !other.downed || other.dead) continue;
      const d = d2(p.x, p.y, other.x, other.y);
      if (d < bestD) {
        bestD = d;
        bestMate = other;
      }
    }
    if (bestMate) {
      p.reviveTarget = bestMate.id;
      p.reviveT = 0;
      return;
    }

    let target: Interactable | null = null;
    let td = INTERACT_RANGE * INTERACT_RANGE;
    for (const it of this.interactables) {
      const d = d2(p.x, p.y, it.x, it.y);
      if (d < td) {
        td = d;
        target = it;
      }
    }
    if (!target) return;
    this.useInteractable(p, target);
  }

  private useInteractable(p: SimPlayer, it: Interactable): void {
    if (it.kind === 'shop') {
      // Shop interaction - just signal to client to open shop UI
      this.events.push({ k: 'shop_open', x: it.x, y: it.y, playerId: p.id });
      return;
    }

    if (it.kind === 'pap') {
      const w = p.weapons[p.slot];
      if (!w || w.upgraded) return this.deny(p);
      if (p.points < PAP_COST) return this.deny(p);
      p.points -= PAP_COST;
      w.upgraded = true;
      w.mag = WEAPONS[w.def].mag;
      this.events.push({ k: 'buy', x: it.x, y: it.y, label: 'Pack-a-Punch' });
      return;
    }
  }

  private deny(p: SimPlayer): void {
    this.events.push({ k: 'deny', x: p.x, y: p.y });
  }

  // -------------------------------------------------------------- zombies

  private updateSpawning(dt: number): void {
    if (this.phase !== 'active') return;
    if (this.spawned >= this.waveTarget) return;
    const rate = Math.min(45, 3 + this.wave * 0.8);
    this.spawnAcc += dt * rate;
    while (this.spawnAcc >= 1 && this.spawned < this.waveTarget) {
      if (this.zombies.size >= MAX_ZOMBIES_ALIVE) break;
      this.spawnAcc -= 1;
      this.spawnZombie();
      this.spawned++;
    }
  }

  private spawnZombie(): void {
    const tier = pickTier(this.wave, Math.random);
    const def = TIERS[tier];
    const hp = Math.round(def.hp * waveHealthMult(this.wave));
    const speed = def.speed * waveSpeedMult(this.wave);

    let x = ARENA_CX;
    let y = ARENA_CY;
    const players = Array.from(this.players.values()).filter((p) => !p.dead);
    for (let attempt = 0; attempt < 12; attempt++) {
      x = 60 + Math.random() * (ARENA_W - 120);
      y = 60 + Math.random() * (ARENA_H - 120);
      let ok = true;
      for (const p of players) {
        if (d2(x, y, p.x, p.y) < SPAWN_MIN_PLAYER_DIST * SPAWN_MIN_PLAYER_DIST) {
          ok = false;
          break;
        }
      }
      if (ok) break;
      if (attempt === 11) {
        const a = Math.random() * Math.PI * 2;
        const r = SPAWN_MIN_PLAYER_DIST + 120;
        x = clamp(ARENA_CX + Math.cos(a) * r, 60, ARENA_W - 60);
        y = clamp(ARENA_CY + Math.sin(a) * r, 60, ARENA_H - 60);
      }
    }

    const z: Zombie = {
      id: this.zid++,
      x,
      y,
      hp,
      maxHp: hp,
      tier,
      speed,
      radius: def.radius,
      damage: def.damage,
      orbitAngle: Math.random() * Math.PI * 2,
      orbitDir: Math.random() < 0.5 ? -1 : 1,
      orbitDist: 26 + Math.random() * 150,
      atkCd: Math.random() * 0.5,
      auraCd: 0,
      hit: 0,
    };
    this.zombies.set(z.id, z);
  }

  private updateZombie(z: Zombie, dt: number, targets: SimPlayer[]): void {
    if (z.hit > 0) z.hit = Math.max(0, z.hit - dt);
    if (!targets.length) return;

    let target = targets[0];
    let bd = Infinity;
    for (const p of targets) {
      const d = d2(p.x, p.y, z.x, z.y);
      if (d < bd) {
        bd = d;
        target = p;
      }
    }

    z.orbitAngle += z.orbitDir * 0.22 * dt * (0.6 + (z.speed / 120) * 0.5);
    const tx = target.x + Math.cos(z.orbitAngle) * z.orbitDist;
    const ty = target.y + Math.sin(z.orbitAngle) * z.orbitDist;

    let dx = tx - z.x;
    let dy = ty - z.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;

    if (len > 4) {
      z.x = clamp(z.x + dx * z.speed * dt, 20, ARENA_W - 20);
      z.y = clamp(z.y + dy * z.speed * dt, 20, ARENA_H - 20);
    }

    z.atkCd -= dt;
    const reach = z.radius + PLAYER_RADIUS + 6;
    const pd = Math.sqrt(d2(z.x, z.y, target.x, target.y));
    if (pd <= reach && z.atkCd <= 0 && !target.downed && !target.dead) {
      z.atkCd = 0.75;
      // Death Touch / late-game: zombies that get close just die
      const daLvl = target.upgrades.deathaura || 0;
      const closeKill = daLvl > 0 || this.wave >= 12;
      if (closeKill) {
        this.killZombie(z, target);
        target.kills++;
        target.xp += TIERS[z.tier].points;
        this.levelCheck(target);
        this.givePoints(target, TIERS[z.tier].points);
        this.events.push({
          k: 'kill',
          x: z.x,
          y: z.y,
          tier: z.tier,
          p: target.id,
          pts: TIERS[z.tier].points,
        });
      } else {
        this.splashDamagePlayer(target, z.damage);
      }
    }

    if (z.tier === 'radioactive') {
      z.auraCd -= dt;
      if (z.auraCd <= 0) {
        z.auraCd = 0.8;
        for (const p of this.players.values()) {
          if (p.dead || p.downed) continue;
          if (d2(z.x, z.y, p.x, p.y) < 70 * 70) this.splashDamagePlayer(p, 8);
        }
      }
    }
  }

  // -------------------------------------------------------------- pickups

  private rollPowerUp(): PowerUpType {
    const table: [PowerUpType, number][] = [
      ['bonuspoints', 34],
      ['doublepoints', 18],
      ['instakill', 16],
      ['maxammo', 14],
      ['firesale', 10],
      ['nuke', 8],
    ];
    const total = table.reduce((a, b) => a + b[1], 0);
    let roll = Math.random() * total;
    for (const [type, w] of table) {
      roll -= w;
      if (roll <= 0) return type;
    }
    return 'bonuspoints';
  }

  private spawnPickup(x: number, y: number, type: PowerUpType): void {
    this.pickups.push({
      id: this.pickupId++,
      x: clamp(x, 40, ARENA_W - 40),
      y: clamp(y, 40, ARENA_H - 40),
      type,
      ttl: 25,
    });
  }

  private updatePickups(dt: number): void {
    if (!this.pickups.length) return;
    this.pickups = this.pickups.filter((pu) => {
      pu.ttl -= dt;
      if (pu.ttl <= 0) return false;
      for (const p of this.players.values()) {
        if (p.dead || p.downed) continue;
        if (d2(p.x, p.y, pu.x, pu.y) < 42 * 42) {
          this.applyPickup(p, pu.type, pu.x, pu.y);
          return false;
        }
      }
      return true;
    });
  }

  private applyPickup(p: SimPlayer, type: PowerUpType, x: number, y: number): void {
    this.events.push({ k: 'powerup', x, y, type });
    switch (type) {
      case 'maxammo':
        for (const pl of this.players.values()) {
          for (const w of pl.weapons) {
            if (!w) continue;
            const def = WEAPONS[w.def];
            w.mag = def.mag;
          }
        }
        break;
      case 'instakill':
        this.effects.instakill = 30;
        break;
      case 'doublepoints':
        this.effects.doublepoints = 30;
        break;
      case 'firesale':
        this.effects.firesale = 30;
        break;
      case 'bonuspoints':
        this.givePoints(p, 500);
        break;
      case 'nuke':
        this.nuke();
        break;
    }
  }

  private nuke(): void {
    const zs = Array.from(this.zombies.values());
    this.zombies.clear();
    for (const z of zs) {
      this.waveKilled++;
      for (const p of this.players.values()) {
        if (!p.dead) this.givePoints(p, 400);
      }
      this.events.push({
        k: 'kill',
        x: Math.round(z.x),
        y: Math.round(z.y),
        tier: z.tier,
        p: '',
        pts: 400,
      });
    }
    // collapse hundreds of kill events into a few visual ones
    if (this.events.length > 24) {
      this.events = this.events.filter((e, i) => e.k !== 'kill' || i % 40 === 0);
    }
  }

  // ----------------------------------------------------------------- wave

  private startWave(n: number): void {
    this.phase = 'active';
    this.wave = n;
    this.waveTarget = waveZombieCount(n);
    this.spawned = 0;
    this.waveKilled = 0;
    this.spawnAcc = 0;
    this.interLeft = 0;
    this.events.push({ k: 'wave', n });
  }

  private finishWave(): void {
    this.phase = 'intermission';
    this.interLeft = INTERMISSION_TIME;
    this.wave++;
    for (const p of this.players.values()) {
      if (!p.dead && !p.downed) this.givePoints(p, 250);
    }
  }

  // ------------------------------------------------------------- snapshot

  snapshotFor(viewerId?: string): Snapshot {
    const viewer = viewerId ? this.players.get(viewerId) : undefined;
    const vx = viewer ? viewer.x : ARENA_CX;
    const vy = viewer ? viewer.y : ARENA_CY;
    const vr = viewer
      ? viewer.dead
        ? 4000
        : this.flashRadius(viewer) + 100
      : 4000;
    const vr2 = vr * vr;

    const zombies: ZombieSnap[] = [];
    for (const z of this.zombies.values()) {
      if (d2(z.x, z.y, vx, vy) > vr2) continue;
      zombies.push({
        id: z.id,
        x: Math.round(z.x * 10) / 10,
        y: Math.round(z.y * 10) / 10,
        hp: Math.ceil(z.hp),
        maxHp: z.maxHp,
        tier: z.tier,
        hit: Math.round(z.hit * 100) / 100,
      });
    }

    const players: PlayerSnap[] = [];
    for (const p of this.players.values()) {
      const w = p.weapons;
      players.push({
        id: p.id,
        name: p.name,
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
        angle: Math.round(p.angle * 1000) / 1000,
        hp: Math.ceil(p.hp),
        maxHp: this.maxHp(p),
        downed: p.downed,
        dead: p.dead,
        points: p.points,
        level: p.level,
        xp: Math.round(p.xp),
        xpNext: xpForLevel(p.level),
        perks: p.perks.slice(),
        weapons: w.map((wi) =>
          wi
            ? {
                id: wi.def,
                name: weaponName(wi.def, wi.upgraded),
                mag: wi.mag,
                upgraded: wi.upgraded,
              }
            : null,
        ),
        slot: p.slot,
        flash: Math.round(this.flashRadius(p)),
        upgrades: p.upgrades,
        kills: p.kills,
        revives: p.revives,
        choosing: !!p.pending,
        pending: p.id === viewerId ? p.pending : null,
        pauseLeft: Math.ceil(p.pauseLeft),
        reviveProgress: p.reviveTarget ? Math.min(1, p.reviveT / REVIVE_TIME) : 0,
      });
    }

    const bullets: BulletSnap[] = this.bullets.map((b) => ({
      id: b.id,
      owner: b.owner,
      x1: Math.round(b.x1),
      y1: Math.round(b.y1),
      x2: Math.round(b.x2),
      y2: Math.round(b.y2),
      t: Math.max(0, Math.min(1, b.life / 0.07)),
    }));

    const pickups: PickupSnap[] = this.pickups.map((pu) => ({
      id: pu.id,
      x: Math.round(pu.x),
      y: Math.round(pu.y),
      type: pu.type,
      ttl: Math.ceil(pu.ttl),
    }));

    const interactables: InteractableSnap[] = this.interactables.map((it) => {
      if (it.kind === 'shop') {
        return { id: it.id, kind: it.kind, x: it.x, y: it.y, label: 'Shop', cost: 0 };
      }
      return { id: it.id, kind: it.kind, x: it.x, y: it.y, label: 'Pack-a-Punch', cost: PAP_COST };
    });

    return {
      tick: this.tickCount,
      mode: this.mode,
      phase: this.phase,
      wave: this.wave,
      waveTarget: this.waveTarget,
      waveKilled: this.waveKilled,
      zombiesLeft: Math.max(0, this.waveTarget - this.waveKilled),
      interLeft: Math.max(0, this.interLeft),
      paused: this.paused,
      players,
      zombies,
      bullets,
      pickups,
      interactables,
      effects: {
        instakill: Math.ceil(this.effects.instakill),
        doublepoints: Math.ceil(this.effects.doublepoints),
        firesale: Math.ceil(this.effects.firesale),
      },
      events: this.events.slice(),
      you: viewerId ?? null,
    };
  }
}

export { angleLerp };
