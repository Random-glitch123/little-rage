import {
  BASE_SPEED,
  ENDLESS_STRENGTH_INTERVAL,
  FIX_KIT_COST,
  FIX_KIT_FRACTION,
  FLASHLIGHT_RANGE,
  FLASHLIGHT_SPREAD,
  FRIENDLY_FIRE_MULT,
  MAX_WALLS,
  MEDKIT_COST,
  MEDKIT_HEAL,
  MAX_ZOMBIES_ALIVE,
  PLAYER_MAX_HP,
  PLAYER_REGEN_DELAY,
  PLAYER_REGEN_RATE,
  PLAYER_RESPAWN_TIME,
  PLAYER_RADIUS,
  PREP_TIME,
  INTERMISSION_TIME,
  REPAIR_AMOUNT,
  REPAIR_COST,
  START_SCRAP,
  START_TECH_POINTS,
  TILE,
  TOUCH_VISIBILITY,
  TURRET_LAMP_RADIUS,
  TURRET_LAMP_SPREAD,
  TURRET_REPAIR_COST,
  TURRET_REPAIR_FRACTION,
  TURRET_REMOVE_REFUND,
  WALL_COST,
  WALL_HP,
  WALL_LENGTH,
  WALL_THICKNESS,
  WAVE_DEFAULT,
  WEAPON,
  WORKSHOP_BASE_HP,
  WORKSHOP_HP_PER_LEVEL,
  WORKSHOP_INTERACT_RANGE,
  WORKSHOP_LAMP_RADIUS,
  WORKSHOP_MAX_LEVEL,
  WORKSHOP_RADIUS,
  WORKSHOP_UPGRADE_COST,
  TECH_DROP_CHANCE,
  TECH_DROP_CHANCE_SCAVENGER,
  LOOT_MAX,
  LOOT_INITIAL,
  LOOT_SPAWN_INTERVAL,
  LOOT_TTL,
  LOOT_MIN_WORKSHOP_DIST,
  LOOT_PICKUP_RADIUS,
  LOOT_SCRAP_AMOUNT,
  LOOT_MEDKIT_AMOUNT,
} from '../config';
import {
  circleClearOfWalls,
  collideCircle,
  generateDungeon,
  raycastWalls,
  revealTiles,
  serializeDungeon,
  type Dungeon,
} from '../dungeon';
import {
  TURRET_DEFS,
  TURRET_HP,
  activeTurretPlatforms,
  turretTechDamageMult,
} from '../turrets';
import {
  collideWallCircle,
  closestPointOnSegment,
  raySegmentDistance,
  segmentDistance,
  wallAngleForPlayer,
  wallSegment,
} from '../walls';
import { TECH_MAP, techAvailable } from '../tech';
import {
  TIERS,
  difficultyMultiplier,
  endlessClusterRate,
  endlessClusterSize,
  endlessStrengthMultiplier,
  pickTier,
  waveSpawnDuration,
  waveStrengthMultiplier,
  waveZombieCount,
} from '../zombies';
import type {
  DungeonWire,
  GameEvent,
  GameMode,
  InputState,
  Phase,
  PickupSnap,
  PickupType,
  PlayerSnap,
  SimMode,
  Snapshot,
  TechState,
  TurretSnap,
  TurretType,
  WallSnap,
  WorkshopSnap,
  ZombieSnap,
  ZombieTier,
} from '../types';

export interface SimPlayer {
  id: string;
  name: string;
  x: number;
  y: number;
  angle: number;
  input: InputState;
  hp: number;
  kills: number;
  dead: boolean;
  respawnAt: number;
  invulnUntil: number;
  lastDamageAt: number;
  fireCd: number;
  reloadT: number;
  mag: number;
  operatingTurret: number | null;
}

interface Zombie {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  tier: ZombieTier;
  speed: number;
  radius: number;
  damage: number;
  hit: number;
  attackCd: number;
  targetPlayer: string | null;
  retarget: number;
}

interface Turret {
  id: number;
  owner: string;
  type: TurretType;
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
  fireCd: number;
  operator: string | null;
  targetId: number | null;
  retarget: number;
  firing: boolean;
}

interface Wall {
  id: number;
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
}

interface WorldPickup {
  id: number;
  x: number;
  y: number;
  type: PickupType;
  ttl: number;
}

export interface GameOptions {
  gameMode?: GameMode;
  targetWaves?: number;
  seed?: number;
}

const FLOW_CELL = TILE;
const FLOW_COLS = 100;
const FLOW_ROWS = 100;
const FLOW_CELLS = FLOW_COLS * FLOW_ROWS;
const BOID_CELL = 128;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function d2(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function normAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function angleDiff(a: number, b: number): number {
  return Math.abs(normAngle(a - b));
}

function angleLerp(a: number, b: number, t: number): number {
  return a + normAngle(b - a) * t;
}

function stepCircle(
  ent: { x: number; y: number },
  dx: number,
  dy: number,
  speed: number,
  dt: number,
): void {
  ent.x += dx * speed * dt;
  ent.y += dy * speed * dt;
}

export class GameSim {
  mode: SimMode;
  gameMode: GameMode;
  map: Dungeon;
  targetWaves: number;

  t = 0;
  tickCount = 0;
  phase: Phase;
  victory = false;
  wave = 1;
  waveTotal = 0;
  waveSpawned = 0;
  waveKilled = 0;
  interLeft = 0;
  spawnAcc = 0;
  private lastStrengthMult = 1;
  private lastWorkshopHitAt = -999;

  /** Team-shared scrap: everyone contributes and spends this pool. */
  scrap = START_SCRAP;

  players = new Map<string, SimPlayer>();
  zombies = new Map<number, Zombie>();
  turrets = new Map<number, Turret>();
  walls = new Map<number, Wall>();
  pickups: WorldPickup[] = [];
  events: GameEvent[] = [];
  /** Events emitted by client handlers are carried into the next simulation tick. */
  private pendingEvents: GameEvent[] = [];

  workshop: { x: number; y: number; hp: number; maxHp: number; level: number };
  tech: TechState;

  private zid = 1;
  private tid = 1;
  private wid = 1;
  private pickupId = 1;
  private lootTimer = LOOT_SPAWN_INTERVAL * 0.45;

  private walkable = new Uint8Array(FLOW_CELLS);
  private flowWorkshop = new Int32Array(FLOW_CELLS);
  private flowPlayers = new Int32Array(FLOW_CELLS);
  private flowQueue = new Int32Array(FLOW_CELLS);
  private flowTimer = 0;
  private boidGrid = new Map<number, Zombie[]>();

  constructor(
    mode: SimMode,
    roster: { id: string; name: string }[] = [],
    options: GameOptions = {},
  ) {
    this.mode = mode;
    this.gameMode = options.gameMode ?? 'wave';
    this.targetWaves =
      this.gameMode === 'wave'
        ? clamp(Math.round(options.targetWaves ?? WAVE_DEFAULT), 5, 50)
        : 0;
    this.map = generateDungeon(options.seed ?? ((Math.random() * 0x7fffffff) | 0));
    this.phase = this.gameMode === 'wave' ? 'prep' : 'active';
    this.interLeft = this.gameMode === 'wave' ? PREP_TIME : 0;
    this.wave = this.gameMode === 'wave' ? 1 : 0;
    this.workshop = {
      x: this.map.workshop.x,
      y: this.map.workshop.y,
      hp: WORKSHOP_BASE_HP,
      maxHp: WORKSHOP_BASE_HP,
      level: 1,
    };
    this.tech = {
      points: START_TECH_POINTS + Math.max(0, roster.length - 1),
      unlocked: ['core'],
    };

    for (let i = 0; i < FLOW_CELLS; i++) this.walkable[i] = this.map.tiles[i] ? 1 : 0;
    this.rebuildFlow([], this.flowWorkshop);
    for (const p of roster) this.addPlayer(p.id, p.name);
    this.rebuildFlow(this.alivePlayers(), this.flowPlayers);

    for (let i = 0; i < LOOT_INITIAL; i++) this.spawnLoot();
  }

  // ---------------------------------------------------------------- setup

  addPlayer(id: string, name: string): SimPlayer {
    const i = this.players.size;
    const angle = i * 2.399963 + 0.4;
    const pos = {
      x: this.workshop.x + Math.cos(angle) * 118,
      y: this.workshop.y + Math.sin(angle) * 118,
    };
    collideCircle(this.map, pos, PLAYER_RADIUS + 2);
    const p: SimPlayer = {
      id,
      name: (name || 'Survivor').slice(0, 16),
      x: pos.x,
      y: pos.y,
      angle: 0,
      input: { moveX: 0, moveY: 0, angle: 0, fire: false },
      hp: this.maxHpFor(null),
      kills: 0,
      dead: false,
      respawnAt: 0,
      invulnUntil: this.t + 2,
      lastDamageAt: this.t,
      fireCd: 0,
      reloadT: 0,
      mag: WEAPON.magSize,
      operatingTurret: null,
    };
    this.players.set(id, p);
    return p;
  }

  removePlayer(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    p.operatingTurret = null;
    for (const t of this.turrets.values()) if (t.operator === id) t.operator = null;
    this.players.delete(id);
  }

  setInput(id: string, input: InputState): void {
    const p = this.players.get(id);
    if (!p) return;
    p.input.moveX = clamp(Number(input.moveX) || 0, -1, 1);
    p.input.moveY = clamp(Number(input.moveY) || 0, -1, 1);
    p.input.angle = Number(input.angle) || 0;
    p.input.fire = Boolean(input.fire);
  }

  action(id: string, a: 'reload' | 'operate' | 'repair'): void {
    const p = this.players.get(id);
    if (!p || p.dead) return;
    if (a === 'reload') this.beginReload(p);
    else if (a === 'operate') this.toggleOperate(p);
    else if (a === 'repair') this.repairNearest(p);
  }

  // ----------------------------------------------------------- tech effects

  hasTech(id: string): boolean {
    return this.tech.unlocked.includes(id);
  }

  maxHpFor(p: SimPlayer | null): number {
    return (
      PLAYER_MAX_HP +
      (this.hasTech('pl2') ? 25 : 0) +
      (this.hasTech('pl5') ? 30 : 0)
    );
  }

  flashRadiusFor(_p: SimPlayer): number {
    return FLASHLIGHT_RANGE * (this.hasTech('ut1') ? 1.25 : 1);
  }

  private speedFor(_p: SimPlayer): number {
    return BASE_SPEED * (this.hasTech('pl2') ? 1.1 : 1);
  }

  private damageMult(): number {
    let mult = 1;
    if (this.hasTech('pl1')) mult *= 1.15;
    if (this.hasTech('pl3')) mult *= 1.25;
    return mult;
  }

  private magSizeFor(_p: SimPlayer): number {
    return WEAPON.magSize + (this.hasTech('pl4') ? 4 : 0);
  }

  private reloadTime(): number {
    return WEAPON.reload * (this.hasTech('pl4') ? 0.75 : 1);
  }

  private fireInterval(): number {
    return 1 / (WEAPON.rate * (this.hasTech('pl4') ? 1.3 : 1));
  }

  private pickupRadius(): number {
    return LOOT_PICKUP_RADIUS * (this.hasTech('ut3') ? 1.4 : 1);
  }

  private scrapMult(): number {
    return this.hasTech('ut3') ? 1.3 : 1;
  }

  private lootTtl(): number {
    return LOOT_TTL * (this.hasTech('ut4') ? 1.6 : 1);
  }

  private techDropChance(): number {
    return this.hasTech('ut2') ? TECH_DROP_CHANCE_SCAVENGER : TECH_DROP_CHANCE;
  }

  private workshopLampRadius(): number {
    return WORKSHOP_LAMP_RADIUS * (this.hasTech('ws3') ? 1.45 : 1);
  }

  private repairDiscount(): number {
    return this.hasTech('ws2') ? 0.65 : 1;
  }

  /** Turret damage bonus from the linear turret tech line (additive). */
  private turretDamageMult(): number {
    return turretTechDamageMult(this.tech.unlocked);
  }

  private isTurretAuto(): boolean {
    return this.hasTech('t_auto');
  }

  /** Current zombie scaling (HP + damage). */
  strengthMult(): number {
    return this.gameMode === 'wave'
      ? waveStrengthMultiplier(this.wave)
      : endlessStrengthMultiplier(this.t);
  }

  unlockTech(playerId: string, nodeId: string): boolean {
    const p = this.players.get(playerId);
    const node = TECH_MAP[nodeId];
    if (!p || !node || p.dead || this.phase === 'gameover') return false;
    // Research is only available at the workshop console.
    if (d2(p.x, p.y, this.workshop.x, this.workshop.y) > WORKSHOP_INTERACT_RANGE ** 2) {
      this.queueEvent({ k: 'deny', x: p.x, y: p.y });
      return false;
    }
    if (this.hasTech(nodeId)) return false;
    if (techAvailable(node, new Set(this.tech.unlocked)) === false) return false;
    if (this.tech.points < node.cost) {
      this.queueEvent({ k: 'deny', x: p.x, y: p.y });
      return false;
    }
    this.tech.points -= node.cost;
    this.tech.unlocked.push(nodeId);

    if (nodeId === 'ws1' || nodeId === 'ws2') {
      if (this.workshop.level < WORKSHOP_MAX_LEVEL) {
        this.workshop.level++;
        this.workshop.maxHp += WORKSHOP_HP_PER_LEVEL;
        this.workshop.hp = Math.min(
          this.workshop.maxHp,
          this.workshop.hp + WORKSHOP_HP_PER_LEVEL,
        );
      }
    }
    if (nodeId === 'pl2' || nodeId === 'pl5' || nodeId === 'pl4') {
      for (const other of this.players.values()) {
        if (other.dead) continue;
        if (nodeId === 'pl2') other.hp = Math.min(this.maxHpFor(other), other.hp + 25);
        else if (nodeId === 'pl5') other.hp = Math.min(this.maxHpFor(other), other.hp + 30);
        else other.mag = Math.min(this.magSizeFor(other), other.mag + 4);
      }
    }
    if (nodeId === 't_auto') {
      for (const t of this.turrets.values()) this.clearOperator(t);
    }
    this.queueEvent({ k: 'tech_unlocked', node: nodeId });
    return true;
  }

  // -------------------------------------------------------------- workshop

  repairWorkshop(playerId: string, kind: 'repair' | 'fixkit' | 'upgrade'): void {
    const p = this.players.get(playerId);
    if (!p || p.dead) return;
    if (d2(p.x, p.y, this.workshop.x, this.workshop.y) > WORKSHOP_INTERACT_RANGE ** 2) {
      this.queueEvent({ k: 'deny', x: p.x, y: p.y });
      return;
    }
    if (kind !== 'upgrade' && !this.hasTech('shop_repair')) {
      this.deny(p);
      return;
    }
    if (kind === 'repair') {
      const cost = Math.round(REPAIR_COST * this.repairDiscount());
      if (this.workshop.hp >= this.workshop.maxHp) return this.deny(p);
      if (this.scrap < cost) return this.deny(p);
      this.scrap -= cost;
      this.workshop.hp = Math.min(this.workshop.maxHp, this.workshop.hp + REPAIR_AMOUNT);
      this.queueEvent({ k: 'repair', x: this.workshop.x, y: this.workshop.y });
      return;
    }
    if (kind === 'fixkit') {
      if (this.workshop.hp >= this.workshop.maxHp) return this.deny(p);
      if (this.scrap < FIX_KIT_COST) return this.deny(p);
      this.scrap -= FIX_KIT_COST;
      this.workshop.hp = Math.min(
        this.workshop.maxHp,
        this.workshop.hp + this.workshop.maxHp * FIX_KIT_FRACTION,
      );
      this.queueEvent({ k: 'repair', x: this.workshop.x, y: this.workshop.y });
      return;
    }
    if (this.workshop.level >= WORKSHOP_MAX_LEVEL) return this.deny(p);
    const cost = WORKSHOP_UPGRADE_COST * this.workshop.level;
    if (this.scrap < cost) return this.deny(p);
    this.scrap -= cost;
    this.workshop.level++;
    this.workshop.maxHp += WORKSHOP_HP_PER_LEVEL;
    this.workshop.hp = Math.min(this.workshop.maxHp, this.workshop.hp + WORKSHOP_HP_PER_LEVEL);
    this.queueEvent({ k: 'repair', x: this.workshop.x, y: this.workshop.y });
  }

  buyMedkit(playerId: string): boolean {
    const p = this.players.get(playerId);
    if (!p || p.dead || this.phase === 'gameover') return false;
    if (d2(p.x, p.y, this.workshop.x, this.workshop.y) > WORKSHOP_INTERACT_RANGE ** 2) {
      this.deny(p);
      return false;
    }
    if (!this.hasTech('shop_medkit') || p.hp >= this.maxHpFor(p)) {
      this.deny(p);
      return false;
    }
    if (this.scrap < MEDKIT_COST) {
      this.deny(p);
      return false;
    }
    this.scrap -= MEDKIT_COST;
    const before = p.hp;
    p.hp = Math.min(this.maxHpFor(p), p.hp + MEDKIT_HEAL);
    const healed = Math.round(p.hp - before);
    this.queueEvent({ k: 'pickup', x: p.x, y: p.y, kind: 'medkit', amount: healed });
    return true;
  }

  // ---------------------------------------------------------------- turrets

  buildTurret(playerId: string, type: TurretType, x: number, y: number): boolean {
    const p = this.players.get(playerId);
    const def = TURRET_DEFS[type];
    if (!p || !def || p.dead || this.phase === 'gameover') return false;
    if (!this.hasTech(def.unlock)) {
      this.deny(p);
      return false;
    }
    // Turrets are purchased at the workshop console.
    if (d2(p.x, p.y, this.workshop.x, this.workshop.y) > WORKSHOP_INTERACT_RANGE ** 2) {
      this.deny(p);
      return false;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      this.deny(p);
      return false;
    }
    const platforms = activeTurretPlatforms(
      this.workshop.x,
      this.workshop.y,
      this.tech.unlocked,
    );
    let pad: { index: number; x: number; y: number } | null = null;
    let best = 52 * 52;
    for (const candidate of platforms) {
      const d = d2(x, y, candidate.x, candidate.y);
      if (d < best) {
        best = d;
        pad = candidate;
      }
    }
    if (!pad) {
      this.deny(p);
      return false;
    }
    for (const t of this.turrets.values()) {
      if (d2(pad.x, pad.y, t.x, t.y) < 58 * 58) {
        this.deny(p);
        return false;
      }
    }
    if (!circleClearOfWalls(this.map, pad.x, pad.y, 20)) {
      this.deny(p);
      return false;
    }
    if (this.scrap < def.cost) {
      this.deny(p);
      return false;
    }
    this.scrap -= def.cost;
    const angle = Math.atan2(pad.y - p.y, pad.x - p.x);
    const turret: Turret = {
      id: this.tid++,
      owner: p.id,
      type,
      x: pad.x,
      y: pad.y,
      angle,
      hp: TURRET_HP,
      maxHp: TURRET_HP,
      fireCd: 0,
      operator: null,
      targetId: null,
      retarget: 0,
      firing: false,
    };
    this.turrets.set(turret.id, turret);
    this.queueEvent({ k: 'build', x: turret.x, y: turret.y, type });
    return true;
  }

  removeTurret(playerId: string, turretId: number): void {
    const p = this.players.get(playerId);
    const t = this.turrets.get(turretId);
    if (!p || !t) return;
    if (d2(p.x, p.y, t.x, t.y) > 150 * 150) return this.deny(p);
    const refund = Math.round(TURRET_DEFS[t.type].cost * TURRET_REMOVE_REFUND);
    this.scrap += refund;
    this.clearOperator(t);
    this.turrets.delete(t.id);
    this.queueEvent({ k: 'repair', x: t.x, y: t.y });
  }

  private toggleOperate(p: SimPlayer): void {
    if (p.operatingTurret !== null) {
      const t = this.turrets.get(p.operatingTurret);
      if (t) this.clearOperator(t);
      p.operatingTurret = null;
      return;
    }
    if (this.isTurretAuto()) return this.deny(p);
    let best: Turret | null = null;
    let bd = 120 * 120;
    for (const t of this.turrets.values()) {
      if (t.operator && t.operator !== p.id) continue;
      const d = d2(p.x, p.y, t.x, t.y);
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
    if (!best) return this.deny(p);
    best.operator = p.id;
    p.operatingTurret = best.id;
  }

  private clearOperator(t: Turret): void {
    if (t.operator) {
      const op = this.players.get(t.operator);
      if (op && op.operatingTurret === t.id) op.operatingTurret = null;
    }
    t.operator = null;
  }

  private repairNearest(p: SimPlayer): void {
    if (d2(p.x, p.y, this.workshop.x, this.workshop.y) <= WORKSHOP_INTERACT_RANGE ** 2) {
      this.repairWorkshop(p.id, 'repair');
      return;
    }
    if (!this.hasTech('shop_repair')) return this.deny(p);
    let bestTurret: Turret | null = null;
    let bestWall: Wall | null = null;
    let bd = 140 * 140;
    for (const t of this.turrets.values()) {
      if (t.hp >= t.maxHp) continue;
      const d = d2(p.x, p.y, t.x, t.y);
      if (d < bd) {
        bd = d;
        bestTurret = t;
        bestWall = null;
      }
    }
    for (const w of this.walls.values()) {
      if (w.hp >= w.maxHp) continue;
      const cp = closestPointOnSegment(p.x, p.y, wallSegment(w.x, w.y, w.angle));
      if (cp.distSq < bd) {
        bd = cp.distSq;
        bestWall = w;
        bestTurret = null;
      }
    }
    if (!bestTurret && !bestWall) return this.deny(p);
    if (this.scrap < TURRET_REPAIR_COST) return this.deny(p);
    this.scrap -= TURRET_REPAIR_COST;
    if (bestTurret) {
      bestTurret.hp = Math.min(
        bestTurret.maxHp,
        bestTurret.hp + bestTurret.maxHp * TURRET_REPAIR_FRACTION,
      );
      this.queueEvent({ k: 'repair', x: bestTurret.x, y: bestTurret.y });
    } else if (bestWall) {
      bestWall.hp = Math.min(bestWall.hp + bestWall.maxHp * TURRET_REPAIR_FRACTION, bestWall.maxHp);
      this.queueEvent({ k: 'repair', x: bestWall.x, y: bestWall.y });
    }
  }

  // ----------------------------------------------------------------- walls

  buildWall(playerId: string, x: number, y: number): boolean {
    const p = this.players.get(playerId);
    if (!p || p.dead || this.phase === 'gameover') return false;
    if (d2(p.x, p.y, this.workshop.x, this.workshop.y) > WORKSHOP_INTERACT_RANGE ** 2) {
      this.deny(p);
      return false;
    }
    if (!this.hasTech('shop_wall') || this.walls.size >= MAX_WALLS) {
      this.deny(p);
      return false;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y) || this.scrap < WALL_COST) {
      this.deny(p);
      return false;
    }
    if (d2(p.x, p.y, x, y) > 420 * 420) {
      this.deny(p);
      return false;
    }
    if (d2(x, y, this.workshop.x, this.workshop.y) < (WORKSHOP_RADIUS + 18) ** 2) {
      this.deny(p);
      return false;
    }
    if (!circleClearOfWalls(this.map, x, y, 18)) {
      this.deny(p);
      return false;
    }
    for (const platform of activeTurretPlatforms(this.workshop.x, this.workshop.y, this.tech.unlocked)) {
      if (d2(x, y, platform.x, platform.y) < 44 * 44) {
        this.deny(p);
        return false;
      }
    }
    const angle = wallAngleForPlayer(p.angle);
    const seg = wallSegment(x, y, angle, WALL_LENGTH);
    for (const existing of this.walls.values()) {
      const existingSeg = wallSegment(existing.x, existing.y, existing.angle, WALL_LENGTH);
      if (segmentDistance(seg, existingSeg) < WALL_THICKNESS + 10) {
        this.deny(p);
        return false;
      }
    }
    this.scrap -= WALL_COST;
    const wall: Wall = {
      id: this.wid++,
      x,
      y,
      angle,
      hp: WALL_HP,
      maxHp: WALL_HP,
    };
    this.walls.set(wall.id, wall);
    this.queueEvent({ k: 'wall_build', x, y, angle });
    return true;
  }

  private raycastBarricades(
    px: number,
    py: number,
    dx: number,
    dy: number,
    range: number,
  ): number | null {
    let best: number | null = null;
    for (const w of this.walls.values()) {
      const seg = wallSegment(w.x, w.y, w.angle, WALL_LENGTH);
      const hit = raySegmentDistance(px, py, dx, dy, range, seg);
      if (hit !== null && (best === null || hit < best)) best = hit;
    }
    return best;
  }

  private damageWall(w: Wall, dmg: number): void {
    w.hp -= dmg;
    if (w.hp > 0) return;
    this.walls.delete(w.id);
    this.events.push({ k: 'wall_down', x: w.x, y: w.y });
  }

  // ------------------------------------------------------------------- tick

  tick(dt: number): void {
    this.t += dt;
    this.tickCount++;
    this.events = this.pendingEvents;
    this.pendingEvents = [];

    if (this.phase === 'gameover') {
      this.decayPickups(dt);
      return;
    }

    this.updateMode(dt);
    const strength = this.strengthMult();
    if (strength > this.lastStrengthMult + 1e-9) {
      this.lastStrengthMult = strength;
      this.events.push({
        k: 'strength',
        percent: Math.round(strength * 100),
        mult: strength,
      });
    }
    for (const p of this.players.values()) this.updatePlayer(p, dt);
    this.updateTurrets(dt);
    this.updateZombies(dt);
    this.updateWorkshopRegen(dt);
    this.decayPickups(dt);
    this.updateLoot(dt);

    if (this.workshop.hp <= 0) {
      this.workshop.hp = 0;
      this.finishGame(false);
    }
  }

  private updateMode(dt: number): void {
    if (this.gameMode === 'wave') {
      if (this.phase === 'prep' || this.phase === 'intermission') {
        this.interLeft -= dt;
        if (this.interLeft <= 0) this.startWave();
        return;
      }
      if (this.phase !== 'active') return;

      if (this.waveSpawned < this.waveTotal) {
        const duration = waveSpawnDuration(this.wave);
        this.spawnAcc += dt * (this.waveTotal / duration);
        while (this.spawnAcc >= 1 && this.waveSpawned < this.waveTotal) {
          this.spawnAcc -= 1;
          if (this.zombies.size >= MAX_ZOMBIES_ALIVE) break;
          this.spawnOne();
          this.waveSpawned++;
        }
      }
      if (this.waveSpawned >= this.waveTotal && this.zombies.size === 0) {
        this.finishWave();
      }
      return;
    }

    if (this.phase !== 'active') return;
    this.spawnAcc += dt * endlessClusterRate(this.t, this.players.size);
    while (this.spawnAcc >= 1 && this.zombies.size < MAX_ZOMBIES_ALIVE) {
      this.spawnAcc -= 1;
      const zone = Math.floor(Math.random() * Math.max(1, this.map.spawns.length));
      const cluster = endlessClusterSize(this.t, Math.random);
      for (let i = 0; i < cluster && this.zombies.size < MAX_ZOMBIES_ALIVE; i++) {
        this.spawnOne(zone, 160);
      }
    }
  }

  private startWave(): void {
    this.phase = 'active';
    this.waveTotal = waveZombieCount(this.wave, Math.max(1, this.players.size));
    this.waveSpawned = 0;
    this.waveKilled = 0;
    this.spawnAcc = 0;
    this.events.push({ k: 'wave_start', wave: this.wave, total: this.waveTotal });
  }

  private finishWave(): void {
    this.events.push({ k: 'wave_end', wave: this.wave });
    if (this.wave >= this.targetWaves) {
      this.finishGame(true);
      return;
    }
    this.wave++;
    this.phase = 'intermission';
    this.interLeft = INTERMISSION_TIME;
  }

  private finishGame(victory: boolean): void {
    if (this.phase === 'gameover') return;
    this.phase = 'gameover';
    this.victory = victory;
    for (const p of this.players.values()) {
      if (p.operatingTurret !== null) {
        const t = this.turrets.get(p.operatingTurret);
        if (t) this.clearOperator(t);
      }
      p.operatingTurret = null;
    }
    this.events.push({ k: 'gameover', victory });
  }

  // ---------------------------------------------------------------- players

  private updatePlayer(p: SimPlayer, dt: number): void {
    if (p.dead) {
      if (this.t >= p.respawnAt) {
        const pos = {
          x: this.workshop.x + Math.cos(Math.random() * Math.PI * 2) * 105,
          y: this.workshop.y + Math.sin(Math.random() * Math.PI * 2) * 105,
        };
        collideCircle(this.map, pos, PLAYER_RADIUS + 2);
        p.x = pos.x;
        p.y = pos.y;
        p.hp = this.maxHpFor(p);
        p.dead = false;
        p.invulnUntil = this.t + 2.5;
        p.reloadT = 0;
        p.mag = this.magSizeFor(p);
        this.events.push({ k: 'respawn', x: p.x, y: p.y, p: p.id });
      }
      return;
    }

    const opTurret =
      p.operatingTurret !== null ? this.turrets.get(p.operatingTurret) ?? null : null;
    if (p.operatingTurret !== null && (!opTurret || opTurret.operator !== p.id)) {
      p.operatingTurret = null;
    }

    if (p.operatingTurret !== null && opTurret) {
      opTurret.angle = p.input.angle;
      p.angle = p.input.angle;
    } else {
      let mx = p.input.moveX;
      let my = p.input.moveY;
      const len = Math.hypot(mx, my);
      if (len > 1) {
        mx /= len;
        my /= len;
      }
      stepCircle(p, mx, my, this.speedFor(p), dt);
      collideCircle(this.map, p, PLAYER_RADIUS);
      for (const w of this.walls.values()) collideWallCircle(p, PLAYER_RADIUS, w);
      p.angle = p.input.angle;
    }

    if (p.reloadT > 0) {
      p.reloadT -= dt;
      if (p.reloadT <= 0) {
        p.reloadT = 0;
        p.mag = this.magSizeFor(p);
      }
    }

    p.fireCd -= dt;
    if (
      p.input.fire &&
      !p.dead &&
      p.operatingTurret === null &&
      p.reloadT <= 0 &&
      p.fireCd <= 0
    ) {
      if (p.mag > 0) this.shoot(p);
      else this.beginReload(p);
    }

    const regenDelay = this.hasTech('pl5') ? 4 : PLAYER_REGEN_DELAY;
    const regenRate = this.hasTech('pl5') ? 20 : PLAYER_REGEN_RATE;
    if (this.t - p.lastDamageAt > regenDelay && p.hp < this.maxHpFor(p)) {
      p.hp = Math.min(this.maxHpFor(p), p.hp + regenRate * dt);
    }
  }

  private beginReload(p: SimPlayer): void {
    if (p.reloadT > 0 || p.mag >= this.magSizeFor(p)) return;
    p.reloadT = this.reloadTime();
  }

  private shoot(p: SimPlayer): void {
    p.fireCd = this.fireInterval();
    p.mag--;
    const dx = Math.cos(p.angle);
    const dy = Math.sin(p.angle);
    const mapWall = raycastWalls(this.map, p.x, p.y, dx, dy, WEAPON.range);
    const barricade = this.raycastBarricades(p.x, p.y, dx, dy, WEAPON.range);
    const wall = Math.min(mapWall ?? Infinity, barricade ?? Infinity);
    const wallDist = wall <= WEAPON.range ? wall : null;
    const zHit = this.rayZombie(p.x, p.y, dx, dy, wallDist ?? WEAPON.range);
    const pHit = this.rayPlayer(p.x, p.y, dx, dy, wallDist ?? WEAPON.range, p.id);
    let end = wallDist ?? WEAPON.range;
    let target: Zombie | null = null;
    let friendly: SimPlayer | null = null;
    if (zHit && zHit.dist < end) {
      end = zHit.dist;
      target = zHit.zombie;
    }
    if (pHit && pHit.dist < end) {
      end = pHit.dist;
      target = null;
      friendly = pHit.player;
    }
    const ex = p.x + dx * end;
    const ey = p.y + dy * end;
    this.events.push({
      k: 'shot',
      x: p.x,
      y: p.y,
      x2: ex,
      y2: ey,
      color: WEAPON.color,
      p: p.id,
      t: 0,
    });

    if (friendly) {
      this.damagePlayer(friendly, WEAPON.damage * this.damageMult() * FRIENDLY_FIRE_MULT, p.id);
      this.events.push({ k: 'friendly', x: ex, y: ey, p: p.id, target: friendly.id });
      return;
    }
    if (target) {
      this.damageZombie(target, WEAPON.damage * this.damageMult(), p.id);
      this.events.push({ k: 'hit', x: ex, y: ey });
    }
  }

  private rayZombie(
    px: number,
    py: number,
    dx: number,
    dy: number,
    range: number,
    exclude?: number,
  ): { zombie: Zombie; dist: number } | null {
    let best: { zombie: Zombie; dist: number } | null = null;
    for (const z of this.zombies.values()) {
      if (z.id === exclude) continue;
      const ox = z.x - px;
      const oy = z.y - py;
      const t = ox * dx + oy * dy;
      if (t < 0 || t > range) continue;
      const cx = px + dx * t;
      const cy = py + dy * t;
      const rr = z.radius + 5;
      if ((z.x - cx) ** 2 + (z.y - cy) ** 2 <= rr * rr) {
        if (!best || t < best.dist) best = { zombie: z, dist: t };
      }
    }
    return best;
  }

  private rayPlayer(
    px: number,
    py: number,
    dx: number,
    dy: number,
    range: number,
    ownerId: string,
  ): { player: SimPlayer; dist: number } | null {
    let best: { player: SimPlayer; dist: number } | null = null;
    for (const p of this.players.values()) {
      if (p.id === ownerId || p.dead) continue;
      const ox = p.x - px;
      const oy = p.y - py;
      const t = ox * dx + oy * dy;
      if (t < 0 || t > range) continue;
      const cx = px + dx * t;
      const cy = py + dy * t;
      const rr = PLAYER_RADIUS + 6;
      if ((p.x - cx) ** 2 + (p.y - cy) ** 2 <= rr * rr) {
        if (!best || t < best.dist) best = { player: p, dist: t };
      }
    }
    return best;
  }

  private damagePlayer(p: SimPlayer, dmg: number, sourceId?: string): void {
    if (p.dead || this.t < p.invulnUntil) return;
    p.hp -= dmg;
    p.lastDamageAt = this.t;
    if (p.hp <= 0) {
      p.hp = 0;
      p.dead = true;
      p.respawnAt =
        this.t + Math.max(2, PLAYER_RESPAWN_TIME - (this.hasTech('pl5') ? 2 : 0));
      if (p.operatingTurret !== null) {
        const t = this.turrets.get(p.operatingTurret);
        if (t) this.clearOperator(t);
      }
      p.operatingTurret = null;
      this.events.push({ k: 'down', x: p.x, y: p.y, p: p.id });
      void sourceId;
    }
  }

  // -------------------------------------------------------------- zombies

  /** Find a point with a clear circle, searching outward from a room centre. */
  private findSpawnPoint(
    cx: number,
    cy: number,
    spread: number,
    radius: number,
  ): { x: number; y: number } | null {
    if (circleClearOfWalls(this.map, cx, cy, radius)) return { x: cx, y: cy };

    const maxRing = Math.max(1, Math.ceil(spread / TILE));
    for (let ring = 1; ring <= maxRing; ring++) {
      const r = ring * TILE;
      const samples = Math.max(10, ring * 10);
      const offset = Math.random() * Math.PI * 2;
      for (let i = 0; i < samples; i++) {
        const a = offset + (i / samples) * Math.PI * 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (circleClearOfWalls(this.map, x, y, radius)) return { x, y };
      }
    }

    // Last resort: any free tile centre in the surrounding square. Never fall
    // back to the raw room centre - that point may be inside rock.
    const minTx = Math.max(1, Math.floor((cx - spread) / TILE));
    const maxTx = Math.min(this.map.w - 2, Math.floor((cx + spread) / TILE));
    const minTy = Math.max(1, Math.floor((cy - spread) / TILE));
    const maxTy = Math.min(this.map.h - 2, Math.floor((cy + spread) / TILE));
    const candidates: { x: number; y: number }[] = [];
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const x = tx * TILE + TILE / 2;
        const y = ty * TILE + TILE / 2;
        if (circleClearOfWalls(this.map, x, y, radius)) candidates.push({ x, y });
      }
    }
    if (!candidates.length) return null;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  private spawnOne(zoneOverride?: number, spread = 55): void {
    if (this.zombies.size >= MAX_ZOMBIES_ALIVE) return;
    if (!this.map.spawns.length) return;

    const mult = this.strengthMult();
    const diff = difficultyMultiplier(this.players.size);
    const progress = this.gameMode === 'wave' ? this.wave : this.t / 75;
    const tier = pickTier(progress, Math.random);
    const def = TIERS[tier];

    const count = this.map.spawns.length;
    const startIndex = zoneOverride ?? Math.floor(Math.random() * count);
    let point: { x: number; y: number } | null = null;
    for (let attempt = 0; attempt < count && !point; attempt++) {
      const zone = this.map.spawns[(startIndex + attempt) % count];
      point = this.findSpawnPoint(zone.x, zone.y, spread, def.radius + 2);
    }
    // No safe spot anywhere: skip this spawn rather than place a zombie in rock.
    if (!point) return;

    const z: Zombie = {
      id: this.zid++,
      x: point.x,
      y: point.y,
      vx: 0,
      vy: 0,
      angle: Math.random() * Math.PI * 2,
      hp: def.hp * mult * diff,
      maxHp: def.hp * mult * diff,
      tier,
      speed: def.speed,
      radius: def.radius,
      damage: def.damage * mult * diff,
      hit: 0,
      attackCd: 0,
      targetPlayer: null,
      retarget: 0,
    };
    this.zombies.set(z.id, z);
  }

  private updateZombies(dt: number): void {
    this.rebuildBoidGrid();
    this.flowTimer -= dt;
    if (this.flowTimer <= 0) {
      this.flowTimer = 0.25;
      this.rebuildFlow([], this.flowWorkshop);
      this.rebuildFlow(this.alivePlayers(), this.flowPlayers);
    }

    for (const z of Array.from(this.zombies.values())) {
      if (z.hp <= 0) continue;
      z.hit = Math.max(0, z.hit - dt);
      z.attackCd -= dt;
      z.retarget -= dt;

      if (z.retarget <= 0) {
        z.retarget = 0.35 + Math.random() * 0.3;
        this.chooseZombieTarget(z);
      }

      const targetPlayer = z.targetPlayer ? this.players.get(z.targetPlayer) : undefined;
      const targetIsPlayer = !!targetPlayer && !targetPlayer.dead;
      const tx = targetIsPlayer ? targetPlayer!.x : this.workshop.x;
      const ty = targetIsPlayer ? targetPlayer!.y : this.workshop.y;
      const targetDist = Math.hypot(tx - z.x, ty - z.y);

      // Zombies smash any turret in reach before moving on.
      const turret = this.nearestTurret(z);
      const playerRange = PLAYER_RADIUS + z.radius + 6;
      const workshopRange = WORKSHOP_RADIUS + z.radius + 8;
      const turretRange = 20 + z.radius + 8;

      let nearWall: Wall | null = null;
      let wallDist = (z.radius + WALL_THICKNESS / 2 + 12) ** 2;
      for (const w of this.walls.values()) {
        const cp = closestPointOnSegment(z.x, z.y, wallSegment(w.x, w.y, w.angle));
        if (cp.distSq < wallDist) {
          wallDist = cp.distSq;
          nearWall = w;
        }
      }

      let attacked = false;
      if (turret && Math.hypot(turret.x - z.x, turret.y - z.y) <= turretRange) {
        attacked = true;
        if (z.attackCd <= 0) {
          z.attackCd = 0.85;
          turret.hp -= z.damage * 0.55;
          this.events.push({ k: 'hit', x: turret.x, y: turret.y });
          if (turret.hp <= 0) {
            this.clearOperator(turret);
            this.turrets.delete(turret.id);
            this.events.push({ k: 'build', x: turret.x, y: turret.y, type: turret.type });
          }
        }
      } else if (nearWall) {
        attacked = true;
        if (z.attackCd <= 0) {
          z.attackCd = 0.9;
          this.damageWall(nearWall, z.damage * 0.75);
          this.events.push({ k: 'hit', x: nearWall.x, y: nearWall.y });
        }
      } else if (targetIsPlayer && targetDist <= playerRange) {
        attacked = true;
        if (z.attackCd <= 0) {
          z.attackCd = 0.9;
          this.damagePlayer(targetPlayer!, z.damage);
        }
      } else if (!targetIsPlayer && targetDist <= workshopRange) {
        attacked = true;
        if (z.attackCd <= 0) {
          z.attackCd = 0.9;
          const wsMult = this.hasTech('ws5') ? 0.75 : 1;
          this.workshop.hp -= z.damage * 0.85 * wsMult;
          this.lastWorkshopHitAt = this.t;
          this.events.push({ k: 'workshop_hit', hp: this.workshop.hp });
        }
      }

      if (attacked) {
        z.vx *= 0.7;
        z.vy *= 0.7;
        continue;
      }

      let dirX = 0;
      let dirY = 0;
      if (targetDist < 150) {
        dirX = (tx - z.x) / (targetDist || 1);
        dirY = (ty - z.y) / (targetDist || 1);
      } else {
        const dir = this.flowDirection(
          z.x,
          z.y,
          targetIsPlayer ? this.flowPlayers : this.flowWorkshop,
        );
        if (dir) {
          dirX = dir.x;
          dirY = dir.y;
        } else {
          dirX = (tx - z.x) / (targetDist || 1);
          dirY = (ty - z.y) / (targetDist || 1);
        }
      }

      const boid = this.boidSteer(z);
      let mx = dirX + boid.x;
      let my = dirY + boid.y;
      const ml = Math.hypot(mx, my);
      if (ml > 0.0001) {
        mx /= ml;
        my /= ml;
      }
      const blend = Math.min(1, dt * 7);
      z.vx += (mx * z.speed - z.vx) * blend;
      z.vy += (my * z.speed - z.vy) * blend;
      stepCircle(z, z.vx / (z.speed || 1), z.vy / (z.speed || 1), z.speed, dt);
      collideCircle(this.map, z, z.radius);
      for (const w of this.walls.values()) collideWallCircle(z, z.radius, w);

      const wdx = z.x - this.workshop.x;
      const wdy = z.y - this.workshop.y;
      const wd = Math.hypot(wdx, wdy);
      const minW = WORKSHOP_RADIUS + z.radius;
      if (wd < minW && wd > 0.001) {
        z.x = this.workshop.x + (wdx / wd) * minW;
        z.y = this.workshop.y + (wdy / wd) * minW;
      }
      if (Math.abs(z.vx) + Math.abs(z.vy) > 4) z.angle = Math.atan2(z.vy, z.vx);
    }
  }

  private updateWorkshopRegen(dt: number): void {
    if (!this.hasTech('ws4') || this.workshop.hp <= 0 || this.workshop.hp >= this.workshop.maxHp) {
      return;
    }
    if (this.t - this.lastWorkshopHitAt < 5) return;
    this.workshop.hp = Math.min(this.workshop.maxHp, this.workshop.hp + 12 * dt);
  }

  private chooseZombieTarget(z: Zombie): void {
    // The workshop is always the objective. Zombies only swipe at a survivor
    // who steps into reach while they are still marching in; they never chase
    // players away, and anything at the workshop walls keeps hitting it.
    const wsDist = Math.hypot(z.x - this.workshop.x, z.y - this.workshop.y);
    if (wsDist <= WORKSHOP_RADIUS + z.radius + 70) {
      z.targetPlayer = null;
      return;
    }
    let best: SimPlayer | null = null;
    let bd = 72 * 72;
    for (const p of this.players.values()) {
      if (p.dead) continue;
      const d = d2(z.x, z.y, p.x, p.y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    z.targetPlayer = best ? best.id : null;
  }

  private nearestTurret(z: Zombie): Turret | null {
    let best: Turret | null = null;
    let bd = 70 * 70;
    for (const t of this.turrets.values()) {
      const d = d2(z.x, z.y, t.x, t.y);
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
    return best;
  }

  private rebuildBoidGrid(): void {
    this.boidGrid.clear();
    for (const z of this.zombies.values()) {
      const key = this.boidKey(z.x, z.y);
      let list = this.boidGrid.get(key);
      if (!list) {
        list = [];
        this.boidGrid.set(key, list);
      }
      list.push(z);
    }
  }

  private boidKey(x: number, y: number): number {
    return ((Math.floor(x / BOID_CELL) + 1) << 12) | (Math.floor(y / BOID_CELL) + 1);
  }

  private boidSteer(z: Zombie): { x: number; y: number } {
    const cx = Math.floor(z.x / BOID_CELL);
    const cy = Math.floor(z.y / BOID_CELL);
    let sepx = 0;
    let sepy = 0;
    let aliX = 0;
    let aliY = 0;
    let cohX = 0;
    let cohY = 0;
    let count = 0;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const list = this.boidGrid.get(((cx + ox + 1) << 12) | (cy + oy + 1));
        if (!list) continue;
        for (const other of list) {
          if (other === z) continue;
          const dx = z.x - other.x;
          const dy = z.y - other.y;
          const dd = dx * dx + dy * dy;
          const min = (z.radius + other.radius + 12) ** 2;
          if (dd < min && dd > 0.001) {
            const inv = 1 / Math.sqrt(dd);
            sepx += dx * inv;
            sepy += dy * inv;
          }
          if (dd < 160 * 160) {
            aliX += other.vx;
            aliY += other.vy;
            cohX += other.x;
            cohY += other.y;
            count++;
          }
          if (count >= 14) break;
        }
      }
    }
    if (count > 0) {
      aliX = aliX / count / 180;
      aliY = aliY / count / 180;
      cohX = (cohX / count - z.x) / 260;
      cohY = (cohY / count - z.y) / 260;
    }
    return {
      x: sepx * 0.85 + aliX * 0.15 + cohX * 0.08,
      y: sepy * 0.85 + aliY * 0.15 + cohY * 0.08,
    };
  }

  private damageZombie(z: Zombie, dmg: number, ownerId?: string): void {
    if (z.hp <= 0) return;
    z.hp -= dmg;
    z.hit = 0.13;
    if (z.hp <= 0) this.killZombie(z, ownerId);
  }

  private killZombie(z: Zombie, ownerId?: string): void {
    if (!this.zombies.delete(z.id)) return;
    const def = TIERS[z.tier];
    const owner = ownerId ? this.players.get(ownerId) : undefined;
    const scrap = Math.round(def.scrap * this.scrapMult());
    if (owner) owner.kills++;
    this.scrap += scrap;
    this.waveKilled++;
    this.events.push({
      k: 'kill',
      x: z.x,
      y: z.y,
      tier: z.tier,
      p: ownerId,
      pts: scrap,
    });
    if (Math.random() < this.techDropChance()) {
      this.pickups.push({
        id: this.pickupId++,
        x: z.x,
        y: z.y,
        type: 'tech',
        ttl: 45,
      });
      if (this.pickups.length > LOOT_MAX + 8) this.pickups.shift();
    }
  }

  private decayPickups(dt: number): void {
    const radius = this.pickupRadius();
    for (const pu of this.pickups) {
      pu.ttl -= dt;
      for (const p of this.players.values()) {
        if (p.dead) continue;
        if (d2(p.x, p.y, pu.x, pu.y) >= radius ** 2) continue;
        // Do not waste a consumable the player cannot benefit from yet.
        if (pu.type === 'medkit' && p.hp >= this.maxHpFor(p)) continue;
        if (pu.type === 'ammo' && p.mag >= this.magSizeFor(p) && p.reloadT <= 0) continue;
        this.collectPickup(p, pu);
        pu.ttl = -1;
        break;
      }
    }
    this.pickups = this.pickups.filter((pu) => pu.ttl > 0);
  }

  private collectPickup(p: SimPlayer, pu: WorldPickup): void {
    let amount = 0;
    switch (pu.type) {
      case 'tech':
        this.tech.points += 1;
        amount = 1;
        break;
      case 'scrap':
        amount = Math.round(LOOT_SCRAP_AMOUNT * this.scrapMult());
        this.scrap += amount;
        break;
      case 'medkit': {
        const before = p.hp;
        p.hp = Math.min(this.maxHpFor(p), p.hp + LOOT_MEDKIT_AMOUNT);
        amount = Math.round(p.hp - before);
        break;
      }
      case 'ammo':
        p.mag = this.magSizeFor(p);
        p.reloadT = 0;
        amount = p.mag;
        break;
    }
    this.events.push({ k: 'pickup', x: pu.x, y: pu.y, kind: pu.type, amount });
  }

  private updateLoot(dt: number): void {
    this.lootTimer -= dt;
    if (this.lootTimer > 0) return;
    this.lootTimer = LOOT_SPAWN_INTERVAL * (this.hasTech('ut4') ? 2 / 3 : 1);
    if (this.pickups.length < LOOT_MAX) this.spawnLoot();
  }

  private rollLootType(): PickupType {
    const tech = 0.18 * (this.hasTech('ut4') ? 2 : 1);
    const r = Math.random();
    if (r < tech) return 'tech';
    // Scale the remaining cache kinds into the rest of the roll so doubling
    // the tech-cache rate does not starve ammo caches.
    const t = (r - tech) / (1 - tech);
    if (t < 42 / 82) return 'scrap';
    if (t < 62 / 82) return 'medkit';
    return 'ammo';
  }

  /** Drop a supply cache in a distant glade, away from the workshop. */
  private spawnLoot(): void {
    if (this.pickups.length >= LOOT_MAX) return;
    const rooms = this.map.rooms;
    if (rooms.length < 2) return;
    for (let attempt = 0; attempt < 28; attempt++) {
      const room = rooms[1 + Math.floor(Math.random() * (rooms.length - 1))];
      if (!room) continue;
      const cx = (room.x + room.w / 2) * TILE + (Math.random() - 0.5) * room.w * TILE * 0.7;
      const cy = (room.y + room.h / 2) * TILE + (Math.random() - 0.5) * room.h * TILE * 0.7;
      if (Math.hypot(cx - this.workshop.x, cy - this.workshop.y) < LOOT_MIN_WORKSHOP_DIST) continue;
      const spread = Math.max(TILE * 2, Math.min(room.w, room.h) * TILE * 0.34);
      const point = this.findSpawnPoint(cx, cy, spread, 18);
      if (!point) continue;
      if (Math.hypot(point.x - this.workshop.x, point.y - this.workshop.y) < LOOT_MIN_WORKSHOP_DIST) continue;
      if (this.pickups.some((p) => d2(p.x, p.y, point.x, point.y) < 190 * 190)) continue;
      this.pickups.push({
        id: this.pickupId++,
        x: point.x,
        y: point.y,
        type: this.rollLootType(),
        ttl: this.lootTtl(),
      });
      return;
    }
  }

  // -------------------------------------------------------------- turrets

  private updateTurrets(dt: number): void {
    for (const t of Array.from(this.turrets.values())) {
      t.firing = false;
      t.fireCd -= dt;
      if (!this.isTurretAuto()) {
        const op = t.operator ? this.players.get(t.operator) : undefined;
        if (op && !op.dead) {
          t.angle = op.angle;
          if (op.input.fire && t.fireCd <= 0) this.turretShoot(t, null);
          continue;
        }
        this.clearOperator(t);
        continue;
      }
      t.retarget -= dt;
      if (t.retarget <= 0) {
        t.retarget = 0.12;
        const target = this.nearestTurretTarget(t);
        t.targetId = target ? target.id : null;
      }
      const target = t.targetId !== null ? this.zombies.get(t.targetId) : undefined;
      if (target && target.hp > 0) {
        const desired = Math.atan2(target.y - t.y, target.x - t.x);
        t.angle = angleLerp(t.angle, desired, Math.min(1, dt * 6));
        if (angleDiff(t.angle, desired) < 0.16 && t.fireCd <= 0) {
          this.turretShoot(t, target);
        }
      }
    }
  }

  private nearestTurretTarget(t: Turret): Zombie | null {
    const def = TURRET_DEFS[t.type];
    const range = def.range;
    let best: Zombie | null = null;
    let bd = range * range;
    for (const z of this.zombies.values()) {
      const d = d2(t.x, t.y, z.x, z.y);
      if (d >= bd) continue;
      const dist = Math.sqrt(d);
      const dx = (z.x - t.x) / dist;
      const dy = (z.y - t.y) / dist;
      const wall = raycastWalls(this.map, t.x, t.y, dx, dy, dist);
      if (wall !== null && wall < dist - 2) continue;
      const barricade = this.raycastBarricades(t.x, t.y, dx, dy, dist);
      if (barricade !== null && barricade < dist - 2) continue;
      bd = d;
      best = z;
    }
    return best;
  }

  private turretShoot(t: Turret, autoTarget: Zombie | null): void {
    const def = TURRET_DEFS[t.type];
    const damage = def.damage * this.turretDamageMult();
    const range = def.range;
    t.fireCd = 1 / def.fireRate;
    t.firing = true;
    const dx = Math.cos(t.angle);
    const dy = Math.sin(t.angle);
    const mapWall = raycastWalls(this.map, t.x, t.y, dx, dy, range);
    const barricade = this.raycastBarricades(t.x, t.y, dx, dy, range);
    const wallDist = Math.min(mapWall ?? Infinity, barricade ?? Infinity);
    const wall = wallDist <= range ? wallDist : null;
    const manual = !this.isTurretAuto();

    if (def.projectile === 'bullet') {
      const zHit = autoTarget
        ? { zombie: autoTarget, dist: Math.hypot(autoTarget.x - t.x, autoTarget.y - t.y) }
        : this.rayZombie(t.x, t.y, dx, dy, wall ?? range);
      let end = wall ?? range;
      let target = zHit && zHit.dist < end ? zHit.zombie : null;
      let friendly: SimPlayer | null = null;
      if (manual) {
        const pHit = this.rayPlayer(t.x, t.y, dx, dy, end, t.owner);
        if (pHit && pHit.dist < end) {
          end = pHit.dist;
          target = null;
          friendly = pHit.player;
        }
      }
      if (zHit) end = Math.min(end, zHit.dist);
      const ex = t.x + dx * end;
      const ey = t.y + dy * end;
      this.events.push({
        k: 'turret_shot',
        x: t.x,
        y: t.y,
        x2: ex,
        y2: ey,
        color: def.color,
        type: t.type,
      });
      if (friendly) {
        this.damagePlayer(friendly, damage * FRIENDLY_FIRE_MULT, t.owner);
        this.events.push({ k: 'friendly', x: ex, y: ey, p: t.owner, target: friendly.id });
      } else if (target) {
        this.damageZombie(target, damage, t.owner);
        this.events.push({ k: 'hit', x: ex, y: ey });
      }
      return;
    }

    if (def.projectile === 'flame') {
      const zHit = autoTarget
        ? { zombie: autoTarget, dist: Math.hypot(autoTarget.x - t.x, autoTarget.y - t.y) }
        : this.rayZombie(t.x, t.y, dx, dy, wall ?? range);
      let end = wall ?? range;
      if (zHit) end = Math.min(end, zHit.dist);
      const ix = t.x + dx * end;
      const iy = t.y + dy * end;
      const radius = def.splash ?? 55;
      this.events.push({ k: 'flame', x: ix, y: iy, radius });
      const r2 = radius * radius;
      for (const z of Array.from(this.zombies.values())) {
        if (d2(ix, iy, z.x, z.y) <= r2) this.damageZombie(z, damage, t.owner);
      }
      if (manual) {
        for (const p of this.players.values()) {
          if (p.dead || p.id === t.owner) continue;
          if (d2(ix, iy, p.x, p.y) <= r2) {
            this.damagePlayer(p, damage * FRIENDLY_FIRE_MULT, t.owner);
            this.events.push({ k: 'friendly', x: p.x, y: p.y, p: t.owner, target: p.id });
          }
        }
      }
      return;
    }

    // Arc: primary target then chain to nearby zombies.
    const zHit = autoTarget
      ? { zombie: autoTarget, dist: Math.hypot(autoTarget.x - t.x, autoTarget.y - t.y) }
      : this.rayZombie(t.x, t.y, dx, dy, wall ?? range);
    if (!zHit || zHit.dist > (wall ?? range)) {
      this.events.push({
        k: 'turret_shot',
        x: t.x,
        y: t.y,
        x2: t.x + dx * (wall ?? range),
        y2: t.y + dy * (wall ?? range),
        color: def.color,
        type: t.type,
      });
      return;
    }
    let current = zHit.zombie;
    let sx = t.x;
    let sy = t.y;
    const hit = new Set<number>();
    let jumps = 0;
    let dmg = damage;
    while (current && jumps < 3) {
      hit.add(current.id);
      this.events.push({ k: 'arc', x1: sx, y1: sy, x2: current.x, y2: current.y });
      this.damageZombie(current, dmg, t.owner);
      this.events.push({ k: 'hit', x: current.x, y: current.y });
      sx = current.x;
      sy = current.y;
      dmg *= 0.7;
      jumps++;
      let next: Zombie | null = null;
      let nd = (def.chain ?? 70) ** 2;
      for (const z of this.zombies.values()) {
        if (hit.has(z.id) || z.hp <= 0) continue;
        const d = d2(sx, sy, z.x, z.y);
        if (d < nd) {
          nd = d;
          next = z;
        }
      }
      current = next ?? (null as unknown as Zombie);
    }
  }

  // ----------------------------------------------------------- flow field

  private alivePlayers(): SimPlayer[] {
    return Array.from(this.players.values()).filter((p) => !p.dead);
  }

  private rebuildFlow(targets: SimPlayer[], dist: Int32Array): void {
    const queue = this.flowQueue;
    dist.fill(-1);
    let head = 0;
    let tail = 0;
    const sources: { x: number; y: number }[] =
      targets.length > 0 ? targets : [{ x: this.workshop.x, y: this.workshop.y }];
    for (const p of sources) {
      const cx = clamp(Math.floor(p.x / FLOW_CELL), 0, FLOW_COLS - 1);
      const cy = clamp(Math.floor(p.y / FLOW_CELL), 0, FLOW_ROWS - 1);
      let best = -1;
      let bestD = Infinity;
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          const nx = cx + ox;
          const ny = cy + oy;
          if (nx < 0 || ny < 0 || nx >= FLOW_COLS || ny >= FLOW_ROWS) continue;
          const idx = ny * FLOW_COLS + nx;
          if (!this.walkable[idx]) continue;
          const d = d2(p.x, p.y, nx * TILE + TILE / 2, ny * TILE + TILE / 2);
          if (d < bestD) {
            bestD = d;
            best = idx;
          }
        }
      }
      if (best >= 0 && dist[best] < 0) {
        dist[best] = 0;
        queue[tail++] = best;
      }
    }

    while (head < tail) {
      const idx = queue[head++];
      const cx = idx % FLOW_COLS;
      const cy = (idx / FLOW_COLS) | 0;
      const nd = dist[idx] + 1;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          if (!ox && !oy) continue;
          const nx = cx + ox;
          const ny = cy + oy;
          if (nx < 0 || ny < 0 || nx >= FLOW_COLS || ny >= FLOW_ROWS) continue;
          const nidx = ny * FLOW_COLS + nx;
          if (!this.walkable[nidx] || dist[nidx] >= 0) continue;
          if (ox !== 0 && oy !== 0) {
            if (!this.walkable[cy * FLOW_COLS + nx] || !this.walkable[ny * FLOW_COLS + cx]) continue;
          }
          dist[nidx] = nd;
          queue[tail++] = nidx;
        }
      }
    }
  }

  private flowDirection(x: number, y: number, dist: Int32Array): { x: number; y: number } | null {
    const cx = Math.floor(x / FLOW_CELL);
    const cy = Math.floor(y / FLOW_CELL);
    if (cx < 0 || cy < 0 || cx >= FLOW_COLS || cy >= FLOW_ROWS) return null;
    const here = cy * FLOW_COLS + cx;
    let bestD = this.walkable[here] ? dist[here] : -1;
    let bestX = 0;
    let bestY = 0;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (!ox && !oy) continue;
        const nx = cx + ox;
        const ny = cy + oy;
        if (nx < 0 || ny < 0 || nx >= FLOW_COLS || ny >= FLOW_ROWS) continue;
        const idx = ny * FLOW_COLS + nx;
        if (!this.walkable[idx] || dist[idx] < 0) continue;
        if (ox !== 0 && oy !== 0) {
          if (!this.walkable[cy * FLOW_COLS + nx] || !this.walkable[ny * FLOW_COLS + cx]) continue;
        }
        if (bestD < 0 || dist[idx] < bestD) {
          bestD = dist[idx];
          bestX = ox;
          bestY = oy;
        }
      }
    }
    if (!bestX && !bestY) return null;
    const len = Math.hypot(bestX, bestY) || 1;
    return { x: bestX / len, y: bestY / len };
  }

  // ---------------------------------------------------------------- snapshot

  snapshotFor(playerId: string): Snapshot {
    const self = this.players.get(playerId) ?? null;
    const visible = self ? this.visibleZombies(self) : Array.from(this.zombies.values());

    const players: PlayerSnap[] = Array.from(this.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      x: p.x,
      y: p.y,
      angle: p.angle,
      hp: p.hp,
      maxHp: this.maxHpFor(p),
      dead: p.dead,
      respawnIn: p.dead ? Math.max(0, p.respawnAt - this.t) : 0,
      kills: p.kills,
      operating: p.operatingTurret !== null ? String(p.operatingTurret) : null,
      invuln: this.t < p.invulnUntil,
      flashRadius: this.flashRadiusFor(p),
      weapon: {
        name: WEAPON.name,
        mag: p.mag,
        magSize: this.magSizeFor(p),
        reloading: p.reloadT > 0 ? clamp(p.reloadT / this.reloadTime(), 0, 1) : 0,
      },
    }));

    const zombies: ZombieSnap[] = visible.map((z) => ({
      id: z.id,
      x: z.x,
      y: z.y,
      angle: z.angle,
      hp: z.hp,
      maxHp: z.maxHp,
      tier: z.tier,
      hit: z.hit > 0,
    }));

    const turrets: TurretSnap[] = Array.from(this.turrets.values()).map((t) => ({
      id: t.id,
      owner: t.owner,
      type: t.type,
      x: t.x,
      y: t.y,
      angle: t.angle,
      hp: t.hp,
      maxHp: t.maxHp,
      operator: t.operator,
      firing: t.firing,
    }));

    const walls: WallSnap[] = Array.from(this.walls.values()).map((w) => ({
      id: w.id,
      x: w.x,
      y: w.y,
      angle: w.angle,
      hp: w.hp,
      maxHp: w.maxHp,
    }));

    const pickups: PickupSnap[] = this.pickups.map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      type: p.type,
      ttl: p.ttl,
    }));

    const workshop: WorkshopSnap = {
      x: this.workshop.x,
      y: this.workshop.y,
      hp: this.workshop.hp,
      maxHp: this.workshop.maxHp,
      level: this.workshop.level,
    };

    return {
      tick: this.tickCount,
      mode: this.mode,
      gameMode: this.gameMode,
      phase: this.phase,
      time: this.t,
      wave: this.wave,
      waveTarget: this.targetWaves,
      waveTotal: this.waveTotal,
      waveRemaining:
        this.gameMode === 'wave'
          ? Math.max(0, this.waveTotal - this.waveKilled)
          : this.zombies.size,
      interLeft: this.phase === 'prep' || this.phase === 'intermission' ? this.interLeft : 0,
      zombiesAlive: this.zombies.size,
      strengthPercent: Math.round(this.strengthMult() * 100),
      strengthMult: this.strengthMult(),
      victory: this.victory,
      scrap: this.scrap,
      players,
      zombies,
      turrets,
      walls,
      pickups,
      workshop,
      tech: { points: this.tech.points, unlocked: [...this.tech.unlocked] },
      events: this.events,
      you: playerId,
    };
  }

  private visibleZombies(p: SimPlayer): Zombie[] {
    const flash = this.flashRadiusFor(p);
    const half = FLASHLIGHT_SPREAD / 2;
    const wsLamp = this.workshopLampRadius();
    const lamps: { x: number; y: number; angle: number; r: number }[] = [];
    for (const t of this.turrets.values()) {
      lamps.push({ x: t.x, y: t.y, angle: t.angle, r: TURRET_LAMP_RADIUS });
    }
    const out: { z: Zombie; d: number }[] = [];
    for (const z of this.zombies.values()) {
      const d = Math.hypot(z.x - p.x, z.y - p.y);
      let vis = d < TOUCH_VISIBILITY;
      if (!vis && d < flash) {
        const a = Math.atan2(z.y - p.y, z.x - p.x);
        vis = angleDiff(a, p.angle) <= half;
      }
      if (!vis && Math.hypot(z.x - this.workshop.x, z.y - this.workshop.y) < wsLamp) vis = true;
      if (!vis) {
        for (const lamp of lamps) {
          if (Math.hypot(z.x - lamp.x, z.y - lamp.y) > lamp.r) continue;
          const a = Math.atan2(z.y - lamp.y, z.x - lamp.x);
          if (angleDiff(a, lamp.angle) <= TURRET_LAMP_SPREAD / 2) {
            vis = true;
            break;
          }
        }
      }
      if (vis) out.push({ z, d });
    }
    out.sort((a, b) => a.d - b.d);
    return out.slice(0, 340).map((v) => v.z);
  }

  // ---------------------------------------------------------------- helpers

  private queueEvent(ev: GameEvent): void {
    this.pendingEvents.push(ev);
  }

  private deny(p: SimPlayer): void {
    this.queueEvent({ k: 'deny', x: p.x, y: p.y });
  }

  /** Serialisable dungeon for the one-time `dungeon_map` message. */
  dungeonWire(): DungeonWire {
    return serializeDungeon(this.map);
  }

  /** Used by the room to reveal fog around each survivor. */
  revealFor(playerId: string, radiusTiles = 6): number[] {
    const p = this.players.get(playerId);
    if (!p) return [];
    return revealTiles(this.map, p.x, p.y, radiusTiles);
  }

  getScoreSummary(): { time: number; wave: number; kills: number; victory: boolean; maxKills: number } {
    let maxKills = 0;
    for (const p of this.players.values()) maxKills = Math.max(maxKills, p.kills);
    return {
      time: Math.floor(this.t),
      wave: this.gameMode === 'wave' ? Math.min(this.wave, this.targetWaves) : 0,
      kills: maxKills,
      victory: this.victory,
      maxKills,
    };
  }
}
