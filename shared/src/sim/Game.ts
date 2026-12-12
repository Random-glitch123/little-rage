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
  DEATH_TOUCH_DAMAGE_PER_TICK,
  DEATH_TOUCH_TICK_RATE,
  DEATH_TOUCH_PLAYER_DAMAGE_REDUCTION,
  REVIVE_HEALTH_COST,
  REVIVE_CHANNEL_TIME,
  HARDCORE_ZOMBIE_MULT,
  HARDCORE_FRIENDLY_FIRE,
  HARDCORE_NO_REVIVES,
  HARDCORE_SHOP_CLOSED_DURING_WAVE,
  HARDCORE_CENTER_ARENA_SIZE,
  MAZE_CELL_SIZE,
  UPGRADE_VOTE_TIME,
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
  collideCircleWithWalls,
  generateHardcoreWalls,
  getMazeWalkableGrid,
  pointInWalls,
  rayWallHit,
  type WallRect,
} from '../maze';
import {
  isAoeUpgrade,
  isDeathAuraUpgrade,
  isWeaponUpgrade,
  isLifestealUpgrade,
  isChainLightningUpgrade,
  isFireTrailUpgrade,
  isGravityWellUpgrade,
  isToxicCloudUpgrade,
  MAX_UPGRADE_LEVEL,
  weaponIdFromUpgrade,
  getUpgradeCost,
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
  reviveChannelTime: number; // Time spent channeling revive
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
  // Voting
  vote: string | null; // Current vote for upgrade
  hasVoted: boolean;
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
  // Boids flocking
  vx: number;
  vy: number;
  flockTargetX: number;
  flockTargetY: number;
  // Fire trail damage over time
  fireTrailCd: number;
  // Toxic cloud damage over time
  toxicCd: number;
  // Gravity well pull
  gravityPullX: number;
  gravityPullY: number;
}

interface Bullet {
  id: number;
  owner: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  w: string;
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
const BOID_CELL = 160;
const FLOW_CELL = 64;
const FLOW_COLS = Math.ceil(ARENA_W / FLOW_CELL);
const FLOW_ROWS = Math.ceil(ARENA_H / FLOW_CELL);
const FLOW_CELLS = FLOW_COLS * FLOW_ROWS;

export interface GameOptions {
  hardcore?: boolean;
  seed?: number;
}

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
  hardcore: boolean;
  mazeSeed: number;
  walls: WallRect[] = [];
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
  voteCounts: Record<string, number> = {};
  voteTotal = 0;
  voteVoters = 0;

  private zid = 1;
  private bid = 1;
  private pickupId = 1;

  // Flow-field pathfinding for the hardcore maze (rebuilt a few times a second)
  private flowWalkable: Uint8Array | null = null;
  private flowDist: Int32Array | null = null;
  private flowQueue: Int32Array | null = null;
  private flowTimer = 0.2; // Faster rebuild for denser grid maze

  // Walkable grid for spawn validation (hardcore maze)
  private mazeWalkable: boolean[][] | null = null;

  // Spatial hash for boids, rebuilt every tick. Keeps AI near O(n) instead of
  // O(n^2) when late waves have hundreds of zombies alive.
  private zombieGrid = new Map<number, Zombie[]>();

  constructor(
    mode: 'solo' | 'coop',
    roster: { id: string; name: string }[] = [],
    options: GameOptions = {},
  ) {
    this.mode = mode;
    this.hardcore = !!options.hardcore;
    this.mazeSeed = options.seed ?? ((Math.random() * 0x7fffffff) | 0);
    if (this.hardcore) {
      this.walls = generateHardcoreWalls(this.mazeSeed);
      this.mazeWalkable = getMazeWalkableGrid(this.mazeSeed);
      this.initFlowGrid();
      this.flowDist = new Int32Array(FLOW_CELLS);
      this.flowQueue = new Int32Array(FLOW_CELLS);
      this.rebuildFlowField([]);
    }
    this.buildInteractables();
    for (const p of roster) this.addPlayer(p.id, p.name);
  }

  // ------------------------------------------------------------- maze / AI helpers

  private initFlowGrid(): void {
    this.flowWalkable = new Uint8Array(FLOW_CELLS);
    for (let cy = 0; cy < FLOW_ROWS; cy++) {
      for (let cx = 0; cx < FLOW_COLS; cx++) {
        const x = cx * FLOW_CELL + FLOW_CELL / 2;
        const y = cy * FLOW_CELL + FLOW_CELL / 2;
        this.flowWalkable[cy * FLOW_COLS + cx] = pointInWalls(
          x,
          y,
          PLAYER_RADIUS + 4,
          this.walls,
        )
          ? 0
          : 1;
      }
    }
  }

  /** Multi-source BFS from all alive players across the hardcore maze. */
  private rebuildFlowField(targets: SimPlayer[]): void {
    const walk = this.flowWalkable;
    const dist = this.flowDist;
    const queue = this.flowQueue;
    if (!walk || !dist || !queue) return;

    dist.fill(-1);
    let head = 0;
    let tail = 0;

    for (const p of targets) {
      let best = -1;
      let bestD = Infinity;
      const pcx = Math.floor(p.x / FLOW_CELL);
      const pcy = Math.floor(p.y / FLOW_CELL);
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          const cx = pcx + ox;
          const cy = pcy + oy;
          if (cx < 0 || cy < 0 || cx >= FLOW_COLS || cy >= FLOW_ROWS) continue;
          const idx = cy * FLOW_COLS + cx;
          if (!walk[idx]) continue;
          const d = d2(p.x, p.y, cx * FLOW_CELL + FLOW_CELL / 2, cy * FLOW_CELL + FLOW_CELL / 2);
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
          if (ox === 0 && oy === 0) continue;
          const nx = cx + ox;
          const ny = cy + oy;
          if (nx < 0 || ny < 0 || nx >= FLOW_COLS || ny >= FLOW_ROWS) continue;
          const nidx = ny * FLOW_COLS + nx;
          if (!walk[nidx] || dist[nidx] >= 0) continue;
          // Do not cut diagonal corners through walls.
          if (ox !== 0 && oy !== 0) {
            if (!walk[cy * FLOW_COLS + nx] || !walk[ny * FLOW_COLS + cx]) continue;
          }
          dist[nidx] = nd;
          queue[tail++] = nidx;
        }
      }
    }
  }

  /** Best downhill direction of the flow field at a world position. */
  private flowDirection(z: Zombie): { x: number; y: number } | null {
    const dist = this.flowDist;
    const walk = this.flowWalkable;
    if (!dist || !walk) return null;

    const cx = Math.floor(z.x / FLOW_CELL);
    const cy = Math.floor(z.y / FLOW_CELL);
    if (cx < 0 || cy < 0 || cx >= FLOW_COLS || cy >= FLOW_ROWS) return null;

    const here = cy * FLOW_COLS + cx;
    let bestD = walk[here] ? dist[here] : -1;
    let bestX = 0;
    let bestY = 0;

    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (ox === 0 && oy === 0) continue;
        const nx = cx + ox;
        const ny = cy + oy;
        if (nx < 0 || ny < 0 || nx >= FLOW_COLS || ny >= FLOW_ROWS) continue;
        const idx = ny * FLOW_COLS + nx;
        if (!walk[idx] || dist[idx] < 0) continue;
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

  private rebuildZombieGrid(): void {
    this.zombieGrid.clear();
    for (const z of this.zombies.values()) {
      const key = this.boidKey(z.x, z.y);
      let list = this.zombieGrid.get(key);
      if (!list) {
        list = [];
        this.zombieGrid.set(key, list);
      }
      list.push(z);
    }
  }

  private boidKey(x: number, y: number): number {
    const cx = Math.floor(x / BOID_CELL);
    const cy = Math.floor(y / BOID_CELL);
    return (cx + 1) * 10000 + (cy + 1);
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
      reviveChannelTime: 0,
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
      vote: null,
      hasVoted: false,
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
    if (this.hardcore && HARDCORE_SHOP_CLOSED_DURING_WAVE && this.phase === 'active') {
      return this.deny(p);
    }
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

  // Healing items removed - natural regen only
  public buyMed(p: SimPlayer, medId: string): void {
    if (this.hardcore && HARDCORE_SHOP_CLOSED_DURING_WAVE && this.phase === 'active') {
      return this.deny(p);
    }
    // Meds no longer heal - refund points with a small bonus
    const costs: Record<string, number> = { medkit: 500, bandage: 200, stim: 1500 };
    const cost = costs[medId];
    if (!cost) return;
    if (p.points < cost) return this.deny(p);
    p.points -= cost;
    
    // Give points back + small bonus since healing is removed
    const refund = Math.round(cost * 1.2);
    p.points += refund;
    this.events.push({ k: 'buy', x: p.x, y: p.y, label: `${medId} (refunded ${refund})` });
  }

  public buyUpgrade(p: SimPlayer, upgradeId: string): void {
    if (this.hardcore && HARDCORE_SHOP_CLOSED_DURING_WAVE && this.phase === 'active') {
      return this.deny(p);
    }
    const cur = p.upgrades[upgradeId] || 0;
    if (cur >= MAX_UPGRADE_LEVEL) return this.deny(p);
    
    const cost = getUpgradeCost(upgradeId, cur);
    if (!cost) return;
    if (p.points < cost) return this.deny(p);
    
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

    // Handle upgrade voting
    this.handleUpgradeVoting(dt);

    // Don't pause simulation during upgrade selection - players can still move
    // Only pause zombie AI/spawning for players who are choosing
    let anyChoosing = false;
    for (const p of this.players.values()) {
      if (p.pending) anyChoosing = true;
    }

    // Update all players (movement, shooting, etc.) regardless of upgrade selection
    for (const p of this.players.values()) this.updatePlayer(p, dt);

    // Freeze zombie AI and spawning while any upgrade choice is open. Players
    // can still move, shoot and reload during the pause.
    const shouldUpdateZombies = !anyChoosing;
    if (shouldUpdateZombies) {
      this.updateSpawning(dt);
      const targets = this.aliveTargets();
      if (this.hardcore) {
        this.flowTimer -= dt;
        if (this.flowTimer <= 0) {
          this.rebuildFlowField(targets);
          this.flowTimer = 0.2; // Faster rebuild for denser grid maze
        }
      }
      this.rebuildZombieGrid();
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

  private handleUpgradeVoting(dt: number): void {
    // Check if any player has pending upgrades
    const playersWithPending = Array.from(this.players.values()).filter((p) => p.pending);
    if (!playersWithPending.length) {
      if (this.voteTotal || Object.keys(this.voteCounts).length) {
        this.voteCounts = {};
        this.voteTotal = 0;
        this.voteVoters = 0;
      }
      return;
    }

    // In solo mode, auto-pick after timeout (no voting needed)
    if (this.mode === 'solo') {
      this.voteCounts = {};
      this.voteTotal = 0;
      this.voteVoters = 0;
      for (const p of playersWithPending) {
        p.pauseLeft -= dt;
        if (p.pauseLeft <= 0 && p.pending) {
          const pick = p.pending[Math.floor(Math.random() * p.pending.length)];
          this.pickUpgrade(p.id, pick.id);
        }
      }
      return;
    }

    // Coop: one shared slate of options. The first level-up creates it and
    // every other player who levels during the same window votes on it too.
    const firstPlayer = playersWithPending[0];
    const voteOptions = firstPlayer.pending ?? [];
    if (!voteOptions.length) return;

    for (const p of playersWithPending) {
      if (p !== firstPlayer) p.pending = voteOptions.slice(0, 3);
      if (!p.hasVoted) {
        p.hasVoted = true;
        p.vote = null;
        p.pauseLeft = UPGRADE_VOTE_TIME;
      }
    }

    const voteCounts: Record<string, number> = {};
    for (const opt of voteOptions) voteCounts[opt.id] = 0;
    let votedPlayers = 0;
    for (const p of playersWithPending) {
      if (p.vote) {
        voteCounts[p.vote] = (voteCounts[p.vote] || 0) + 1;
        votedPlayers++;
      }
      p.pauseLeft -= dt;
    }

    this.voteCounts = voteCounts;
    this.voteTotal = playersWithPending.length;
    this.voteVoters = votedPlayers;

    const allVoted = votedPlayers >= playersWithPending.length;
    const timeUp = playersWithPending.every((p) => p.pauseLeft <= 0);

    if (allVoted || timeUp) {
      let winningUpgrade = voteOptions[0].id;
      let maxVotes = -1;
      for (const option of voteOptions) {
        const votes = voteCounts[option.id] || 0;
        if (votes > maxVotes || (votes === maxVotes && Math.random() < 0.5)) {
          maxVotes = votes;
          winningUpgrade = option.id;
        }
      }

      // Apply the winning upgrade to everyone who levelled up. The voting
      // window stays pristine for the next level-up.
      for (const p of playersWithPending) {
        this.pickUpgrade(p.id, winningUpgrade);
        p.pending = null;
        p.pauseLeft = 0;
        p.hasVoted = false;
        p.vote = null;
      }
      this.voteCounts = {};
      this.voteTotal = 0;
      this.voteVoters = 0;
    }
  }

  // Called by client when player votes
  voteUpgrade(playerId: string, upgradeId: string): void {
    const p = this.players.get(playerId);
    if (!p || !p.pending) return;
    // Verify this is one of the options
    if (!p.pending.some(u => u.id === upgradeId)) return;
    p.vote = upgradeId;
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

    // Handle revive channeling (health sacrifice)
    if (p.reviveTarget) {
      const mate = this.players.get(p.reviveTarget);
      if (!mate || !mate.downed || mate.dead || d2(p.x, p.y, mate.x, mate.y) > 130 * 130) {
        p.reviveTarget = null;
        p.reviveChannelTime = 0;
      } else {
        p.reviveChannelTime += dt;
        // Slow movement while channeling
        const speed = this.speedOf(p) * 0.3;
        stepPlayer(p, p.input.moveX, p.input.moveY, speed, dt);
        if (this.hardcore) collideCircleWithWalls(p, PLAYER_RADIUS, this.walls);
        if (p.reviveChannelTime >= REVIVE_CHANNEL_TIME) {
          // Sacrifice 25% of current health
          const healthCost = Math.ceil(p.hp * REVIVE_HEALTH_COST);
          p.hp = Math.max(1, p.hp - healthCost);
          // Give that amount to downed player
          this.revive(mate, false, healthCost);
          p.revives++;
          p.reviveTarget = null;
          p.reviveChannelTime = 0;
          this.events.push({ k: 'revive', x: p.x, y: p.y, p: p.id });
        }
      }
    } else {
      const speed = this.speedOf(p);
      stepPlayer(p, p.input.moveX, p.input.moveY, speed, dt);
      if (this.hardcore) collideCircleWithWalls(p, PLAYER_RADIUS, this.walls);
    }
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

    // Fire Trail: create burning ground along bullet path
    const fireTrailLvl = p.upgrades.fire_trail || 0;
    const fireTrailRadius = 40 + 10 * fireTrailLvl;
    const fireTrailDmg = 15 + 5 * fireTrailLvl;

    for (let i = 0; i < def.pellets; i++) {
      const a = p.angle + (Math.random() - 0.5) * def.spread;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const hit = this.rayHit(p.x, p.y, dx, dy, def.range);
      let endT = hit ? hit.t : def.range;

      // Hardcore friendly fire: a teammate standing in the line of fire takes
      // the hit before whatever is behind them.
      let victim: SimPlayer | null = null;
      if (this.hardcore && HARDCORE_FRIENDLY_FIRE && this.mode === 'coop') {
        const mateHit = this.rayHitPlayer(p.x, p.y, dx, dy, endT, p.id);
        const mate = mateHit ? this.players.get(mateHit.id) : null;
        if (mateHit && mate) {
          victim = mate;
          endT = mateHit.t;
        }
      }

      const ex = p.x + dx * endT * 0.98;
      const ey = p.y + dy * endT * 0.98;
      this.bullets.push({
        id: this.bid++,
        owner: p.id,
        x1: p.x,
        y1: p.y,
        x2: ex,
        y2: ey,
        life: 0.07,
        w: w.def,
      });

      // Fire trail along path
      if (fireTrailLvl > 0) {
        this.createFireTrail(p.x, p.y, ex, ey, fireTrailRadius, fireTrailDmg, p);
      }

      if (victim) {
        this.splashDamagePlayer(victim, dmg * 0.45);
        this.events.push({ k: 'friendly', x: ex, y: ey, p: p.id, target: victim.id });
        continue;
      }

      if (!hit || hit.id < 0) {
        // Wall impact in the hardcore maze (or out-of-range shot).
        if (hit && hit.id < 0) {
          this.events.push({ k: 'wall', x: ex, y: ey, w: w.def, p: p.id });
        }
        continue;
      }
      const z = this.zombies.get(hit.id);
      if (!z) continue;
      this.damageZombie(z, dmg, p);
      this.events.push({ k: 'hit', x: ex, y: ey, w: w.def, p: p.id });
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
          if (!nextHit || nextHit.id < 0) break;
          const nz = this.zombies.get(nextHit.id);
          if (!nz) break;
          this.damageZombie(nz, penDmg, p);
          this.events.push({
            k: 'hit',
            x: penX + dx * nextHit.t,
            y: penY + dy * nextHit.t,
            w: w.def,
            p: p.id,
          });
          penX += dx * nextHit.t;
          penY += dy * nextHit.t;
          penRange -= nextHit.t;
          penDmg *= 0.7;
        }
      }
    }
  }

  private createFireTrail(x1: number, y1: number, x2: number, y2: number, radius: number, dmg: number, owner: SimPlayer): void {
    // Create fire trail segments along the bullet path
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const segments = Math.ceil(dist / 50);
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const tx = x1 + (x2 - x1) * t;
      const ty = y1 + (y2 - y1) * t;
      // Apply fire damage to zombies in radius immediately
      const r2 = radius * radius;
      for (const z of Array.from(this.zombies.values())) {
        if (d2(tx, ty, z.x, z.y) <= r2) {
          z.fireTrailCd = 1.0; // 1 second of burning
          this.damageZombie(z, dmg * 0.3, owner); // Initial hit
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

    if (this.hardcore) {
      const wallT = rayWallHit(px, py, dx, dy, range, this.walls);
      if (wallT !== null && (!best || wallT < best.t)) best = { id: -1, t: wallT };
    }

    return best;
  }

  /** Nearest other player along a ray (hardcore friendly fire). */
  private rayHitPlayer(
    px: number,
    py: number,
    dx: number,
    dy: number,
    range: number,
    ownerId: string,
  ): { id: string; t: number } | null {
    let best: { id: string; t: number } | null = null;
    for (const p of this.players.values()) {
      if (p.id === ownerId || p.dead || p.downed) continue;
      const ox = p.x - px;
      const oy = p.y - py;
      const t = ox * dx + oy * dy;
      if (t < 0 || t > range) continue;
      const cx = px + dx * t;
      const cy = py + dy * t;
      const rr = PLAYER_RADIUS + 8;
      if ((p.x - cx) ** 2 + (p.y - cy) ** 2 <= rr * rr) {
        if (!best || t < best.t) best = { id: p.id, t };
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
    const killX = z.x;
    const killY = z.y;
    const tier = z.tier;
    
    this.zombies.delete(z.id);
    this.waveKilled++;

    const tierDef = TIERS[tier];
    let pts = tierDef.points;
    if (this.effects.doublepoints > 0) pts *= 2;
    pts = Math.round(pts * (1 + 0.1 * (owner.upgrades.points || 0)));

    this.givePoints(owner, pts);
    owner.kills++;
    owner.xp += Math.round(tierDef.points * 1.5);
    this.levelCheck(owner);

    // Lifesteal: heal on kill
    const lifestealLvl = owner.upgrades.lifesteal || 0;
    if (lifestealLvl > 0) {
      const healAmount = 2 + lifestealLvl; // 2-22 HP based on level
      const maxHp = this.maxHp(owner);
      owner.hp = Math.min(maxHp, owner.hp + healAmount);
    }

    if (tier === 'mutated') {
      // mutated zombies always drop points
      this.givePoints(owner, 80);
    }

    for (const other of this.players.values()) {
      if (other.id !== owner.id && !other.dead) this.givePoints(other, Math.round(pts * 0.3), true);
    }

    this.events.push({ k: 'kill', x: killX, y: killY, tier, p: owner.id, pts });

    // Chain Lightning: arc to nearby zombies
    const chainLvl = owner.upgrades.chain_lightning || 0;
    if (chainLvl > 0) {
      this.chainLightning(killX, killY, owner, chainLvl);
    }

    // Gravity Well: pull nearby zombies
    const gravityLvl = owner.upgrades.gravity_well || 0;
    if (gravityLvl > 0) {
      this.gravityWell(killX, killY, owner, gravityLvl);
    }

    // Toxic Cloud: leave damaging gas
    const toxicLvl = owner.upgrades.toxic_cloud || 0;
    if (toxicLvl > 0) {
      this.createToxicCloud(killX, killY, owner, toxicLvl);
    }

    const dropChance =
      tier === 'mutated' || tier === 'radioactive'
        ? 0.28
        : tier === 'fast' || tier === 'baby'
          ? 0.12
          : 0.1;
    if (this.pickups.length < 6 && Math.random() < dropChance) {
      this.spawnPickup(killX, killY, this.rollPowerUp());
    }
  }

  private chainLightning(x: number, y: number, owner: SimPlayer, level: number): void {
    const jumps = Math.min(3, 1 + level); // 2-4 jumps
    const range = 200 + 50 * level;
    const baseDmg = 50 + 20 * level;
    
    let currentX = x;
    let currentY = y;
    let remainingJumps = jumps;
    const hitZombies = new Set<number>();
    hitZombies.add(-1); // placeholder

    for (let jump = 0; jump < jumps; jump++) {
      // Find nearest zombie not yet hit
      let target: Zombie | null = null;
      let bestDist = range * range;
      
      for (const z of this.zombies.values()) {
        if (hitZombies.has(z.id)) continue;
        const dist = d2(currentX, currentY, z.x, z.y);
        if (dist < bestDist) {
          bestDist = dist;
          target = z;
        }
      }
      
      if (!target) break;
      
      hitZombies.add(target.id);
      
      // Damage the target
      const dmg = baseDmg * Math.pow(0.7, jump);
      this.damageZombie(target, dmg, owner);
      
      // Visual event
      this.events.push({ k: 'hit', x: target.x, y: target.y, w: 'chain_lightning', p: owner.id });
      this.events.push({
        k: 'chain',
        x1: currentX,
        y1: currentY,
        x2: target.x,
        y2: target.y,
      });
      
      // Move to next target
      currentX = target.x;
      currentY = target.y;
    }
  }

  private gravityWell(x: number, y: number, owner: SimPlayer, level: number): void {
    const radius = 150 + 50 * level;
    const pullStrength = 200 + 50 * level;
    const r2 = radius * radius;
    this.events.push({ k: 'gravity', x, y, radius });
    
    for (const z of this.zombies.values()) {
      const dist = d2(x, y, z.x, z.y);
      if (dist <= r2 && dist > 0) {
        const dx = (x - z.x) / Math.sqrt(dist);
        const dy = (y - z.y) / Math.sqrt(dist);
        // Apply pull velocity
        z.gravityPullX += dx * pullStrength;
        z.gravityPullY += dy * pullStrength;
        // Also apply some damage
        this.damageZombie(z, 10 + 5 * level, owner);
      }
    }
  }

  private createToxicCloud(x: number, y: number, owner: SimPlayer, level: number): void {
    // The toxic cloud is handled in updateZombie - we just mark the area
    // For now, apply immediate damage to nearby zombies
    const radius = 100 + 30 * level;
    const dmg = 15 + 5 * level;
    const r2 = radius * radius;
    this.events.push({ k: 'toxic', x, y, radius });
    
    for (const z of this.zombies.values()) {
      if (d2(x, y, z.x, z.y) <= r2) {
        z.toxicCd = 3.0 + level; // 3-5 seconds of toxic damage
        this.damageZombie(z, dmg, owner);
      }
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

    // Hardcore is permadeath: no downed crawl, no revives, no quick revive.
    if (this.hardcore && HARDCORE_NO_REVIVES) {
      p.dead = true;
      p.downed = false;
      p.bleed = 0;
      p.autoRevive = 0;
      return;
    }

    if (p.perks.includes('quickrevive') && !p.quickReviveUsed) {
      p.autoRevive = 3;
    } else if (this.mode === 'solo' && this.players.size === 1) {
      p.dead = true;
      p.downed = false;
    }
  }

  private revive(p: SimPlayer, viaQuickRevive = false, healAmount?: number): void {
    if (!p.downed) return;
    if (this.hardcore && HARDCORE_NO_REVIVES) return;
    p.downed = false;
    p.dead = false;
    if (healAmount !== undefined) {
      // Revive with specific health amount (from health sacrifice)
      p.hp = healAmount;
    } else {
      p.hp = Math.round(this.maxHp(p) * 0.55);
    }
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
      // Coop level-ups share one slate: vote on the first player's options.
      const shared =
        this.mode === 'coop'
          ? Array.from(this.players.values()).find((o) => o !== p && o.pending)?.pending
          : null;
      if (shared && shared.length) {
        picks.push(...shared.slice(0, 3));
      } else {
        while (picks.length < 3 && pool.length) {
          const i = Math.floor(Math.random() * pool.length);
          picks.push(pool.splice(i, 1)[0]);
        }
      }
      p.pending = picks;
      p.pauseLeft = PAUSE_CHOICE_TIME;
      // Reset voting state
      p.hasVoted = false;
      p.vote = null;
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
    if (!this.hardcore || !HARDCORE_NO_REVIVES) {
      let bestD = 120 * 120;
      for (const other of this.players.values()) {
        if (other.id === p.id || !other.downed || other.dead) continue;
        const d = d2(p.x, p.y, other.x, other.y);
        if (d < bestD) {
          bestD = d;
          bestMate = other;
        }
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
      if (this.hardcore && HARDCORE_SHOP_CLOSED_DURING_WAVE && this.phase === 'active') {
        this.events.push({ k: 'deny', x: it.x, y: it.y });
        return;
      }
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

    if (this.hardcore && this.mazeWalkable) {
      // Use walkable grid to pick spawn positions in corridors
      const gridRows = this.mazeWalkable.length;
      const gridCols = this.mazeWalkable[0]?.length ?? 0;
      const plazaHalf = HARDCORE_CENTER_ARENA_SIZE / 2;
      const offsetX = (ARENA_W - gridCols * MAZE_CELL_SIZE) / 2;
      const offsetY = (ARENA_H - gridRows * MAZE_CELL_SIZE) / 2;

      // Collect all walkable corridor cells (not plaza)
      const corridorCells: Array<{ gx: number; gy: number }> = [];
      for (let gy = 0; gy < gridRows; gy++) {
        for (let gx = 0; gx < gridCols; gx++) {
          if (this.mazeWalkable[gy][gx]) {
            // Check if not in plaza
            const wx = offsetX + gx * MAZE_CELL_SIZE + MAZE_CELL_SIZE / 2;
            const wy = offsetY + gy * MAZE_CELL_SIZE + MAZE_CELL_SIZE / 2;
            const dx = wx - ARENA_CX;
            const dy = wy - ARENA_CY;
            if (Math.abs(dx) > plazaHalf || Math.abs(dy) > plazaHalf) {
              corridorCells.push({ gx, gy });
            }
          }
        }
      }

      // Try to spawn in a corridor cell
      let ok = false;
      for (let attempt = 0; attempt < 48 && corridorCells.length > 0; attempt++) {
        const cell = corridorCells[Math.floor(Math.random() * corridorCells.length)];
        x = offsetX + cell.gx * MAZE_CELL_SIZE + MAZE_CELL_SIZE / 2;
        y = offsetY + cell.gy * MAZE_CELL_SIZE + MAZE_CELL_SIZE / 2;

        ok = !pointInWalls(x, y, def.radius + 8, this.walls);
        if (ok) {
          for (const p of players) {
            if (d2(x, y, p.x, p.y) < SPAWN_MIN_PLAYER_DIST * SPAWN_MIN_PLAYER_DIST) {
              ok = false;
              break;
            }
          }
        }
        if (ok) break;
      }

      if (!ok) {
        // Fallback to random with wall check
        for (let attempt = 0; attempt < 24; attempt++) {
          x = 60 + Math.random() * (ARENA_W - 120);
          y = 60 + Math.random() * (ARENA_H - 120);
          ok = !pointInWalls(x, y, def.radius + 8, this.walls);
          if (ok) {
            for (const p of players) {
              if (d2(x, y, p.x, p.y) < SPAWN_MIN_PLAYER_DIST * SPAWN_MIN_PLAYER_DIST) {
                ok = false;
                break;
              }
            }
          }
          if (ok) break;
        }
      }
    } else {
      // Normal mode or no walkable grid
      for (let attempt = 0; attempt < 24; attempt++) {
        x = 60 + Math.random() * (ARENA_W - 120);
        y = 60 + Math.random() * (ARENA_H - 120);
        let ok = !this.hardcore || !pointInWalls(x, y, def.radius + 8, this.walls);
        if (ok) {
          for (const p of players) {
            if (d2(x, y, p.x, p.y) < SPAWN_MIN_PLAYER_DIST * SPAWN_MIN_PLAYER_DIST) {
              ok = false;
              break;
            }
          }
        }
        if (ok) break;
        if (attempt === 23) {
          // Fallback: a ring around the plaza. Collision will nudge the zombie
          // out of any wall it lands on.
          const a = Math.random() * Math.PI * 2;
          const r = SPAWN_MIN_PLAYER_DIST + 120;
          x = clamp(ARENA_CX + Math.cos(a) * r, 60, ARENA_W - 60);
          y = clamp(ARENA_CY + Math.sin(a) * r, 60, ARENA_H - 60);
        }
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
      // Boids flocking
      vx: 0,
      vy: 0,
      flockTargetX: 0,
      flockTargetY: 0,
      // Fire trail damage over time
      fireTrailCd: 0,
      // Toxic cloud damage over time
      toxicCd: 0,
      // Gravity well pull
      gravityPullX: 0,
      gravityPullY: 0,
    };
    this.zombies.set(z.id, z);
  }

  private updateZombie(z: Zombie, dt: number, targets: SimPlayer[]): void {
    if (z.hit > 0) z.hit = Math.max(0, z.hit - dt);
    if (!targets.length) return;

    // Find nearest target
    let target = targets[0];
    let bd = Infinity;
    for (const p of targets) {
      const d = d2(p.x, p.y, z.x, z.y);
      if (d < bd) {
        bd = d;
        target = p;
      }
    }

    // ==================== BOIDS FLOCKING ====================
    const SEPARATION_RADIUS = 40;
    const ALIGNMENT_RADIUS = 100;
    const COHESION_RADIUS = 150;
    const SEPARATION_WEIGHT = 1.5;
    const ALIGNMENT_WEIGHT = 0.5;
    const COHESION_WEIGHT = 0.3;
    const TARGET_WEIGHT = 2.0;
    const FLANKING_CHANCE = 0.15; // 15% chance to flank
    const FLANKING_DISTANCE = 200;

    let sepX = 0, sepY = 0;
    let alignX = 0, alignY = 0;
    let cohereX = 0, cohereY = 0;
    let neighborCount = 0;
    let alignmentCount = 0;
    let cohesionCount = 0;

    // Calculate boids forces from nearby zombies using the spatial hash.
    // Only the 3x3 cells around this zombie can contain anything within the
    // cohesion radius (150), so this is O(neighbours) rather than O(all zombies).
    const gx = Math.floor(z.x / BOID_CELL);
    const gy = Math.floor(z.y / BOID_CELL);
    let neighbours = 0;
    outer: for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const list = this.zombieGrid.get((gx + ox + 1) * 10000 + (gy + oy + 1));
        if (!list) continue;
        for (const other of list) {
          if (other.id === z.id) continue;
          const dist = d2(z.x, z.y, other.x, other.y);

          // Separation: avoid crowding
          if (dist < SEPARATION_RADIUS * SEPARATION_RADIUS && dist > 0) {
            const d = Math.sqrt(dist);
            const fx = (z.x - other.x) / d;
            const fy = (z.y - other.y) / d;
            const weight = (SEPARATION_RADIUS - d) / SEPARATION_RADIUS;
            sepX += fx * weight;
            sepY += fy * weight;
            neighborCount++;
          }

          // Alignment: match velocity
          if (dist < ALIGNMENT_RADIUS * ALIGNMENT_RADIUS && alignmentCount < 24) {
            alignX += other.vx;
            alignY += other.vy;
            alignmentCount++;
          }

          // Cohesion: move toward center of mass
          if (dist < COHESION_RADIUS * COHESION_RADIUS && cohesionCount < 24) {
            cohereX += other.x;
            cohereY += other.y;
            cohesionCount++;
          }

          if (++neighbours >= 40) break outer;
        }
      }
    }

    // Average alignment and cohesion
    if (alignmentCount > 0) {
      alignX /= alignmentCount;
      alignY /= alignmentCount;
    }
    if (cohesionCount > 0) {
      cohereX = (cohereX / cohesionCount - z.x) / COHESION_RADIUS;
      cohereY = (cohereY / cohesionCount - z.y) / COHESION_RADIUS;
    }

    // Target direction (with optional flanking). In the hardcore maze, follow
    // the flow field so zombies navigate corridors instead of hugging walls.
    let targetX = target.x;
    let targetY = target.y;
    const shouldFlank = !this.hardcore && Math.random() < FLANKING_CHANCE && this.wave > 3;
    if (shouldFlank) {
      // Flank: approach from side
      const angleToTarget = Math.atan2(target.y - z.y, target.x - z.x);
      const flankAngle = angleToTarget + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2;
      targetX = target.x + Math.cos(flankAngle) * FLANKING_DISTANCE;
      targetY = target.y + Math.sin(flankAngle) * FLANKING_DISTANCE;
    }
    
    let targetDx = targetX - z.x;
    let targetDy = targetY - z.y;
    let targetDist = Math.hypot(targetDx, targetDy) || 1;
    let targetDirX = targetDx / targetDist;
    let targetDirY = targetDy / targetDist;

    if (this.hardcore) {
      const flow = this.flowDirection(z);
      if (flow) {
        targetDirX = flow.x;
        targetDirY = flow.y;
      }
    }

    // Combine all forces
    let steerX = 0;
    let steerY = 0;
    
    steerX += sepX * SEPARATION_WEIGHT;
    steerY += sepY * SEPARATION_WEIGHT;
    
    steerX += alignX * ALIGNMENT_WEIGHT;
    steerY += alignY * ALIGNMENT_WEIGHT;
    
    steerX += cohereX * COHESION_WEIGHT;
    steerY += cohereY * COHESION_WEIGHT;
    
    steerX += targetDirX * TARGET_WEIGHT;
    steerY += targetDirY * TARGET_WEIGHT;

    // Apply gravity well pull
    if (z.gravityPullX !== 0 || z.gravityPullY !== 0) {
      steerX += z.gravityPullX * dt * 5;
      steerY += z.gravityPullY * dt * 5;
      // Decay gravity pull
      z.gravityPullX *= 0.9;
      z.gravityPullY *= 0.9;
      if (Math.abs(z.gravityPullX) < 1) z.gravityPullX = 0;
      if (Math.abs(z.gravityPullY) < 1) z.gravityPullY = 0;
    }

    // Normalize and apply steering
    const steerLen = Math.hypot(steerX, steerY);
    if (steerLen > 0) {
      z.vx = (z.vx + steerX / steerLen * z.speed * dt * 0.5) * 0.95; // Damping
      z.vy = (z.vy + steerY / steerLen * z.speed * dt * 0.5) * 0.95;
      
      // Cap velocity
      const velLen = Math.hypot(z.vx, z.vy);
      if (velLen > z.speed) {
        z.vx = z.vx / velLen * z.speed;
        z.vy = z.vy / velLen * z.speed;
      }
    }

    // Move zombie
    z.x = clamp(z.x + z.vx * dt, 20, ARENA_W - 20);
    z.y = clamp(z.y + z.vy * dt, 20, ARENA_H - 20);
    if (this.hardcore && collideCircleWithWalls(z, z.radius, this.walls)) {
      z.x = clamp(z.x, 20, ARENA_W - 20);
      z.y = clamp(z.y, 20, ARENA_H - 20);
    }

    // ==================== ATTACK & EFFECTS ====================
    z.atkCd -= dt;
    const reach = z.radius + PLAYER_RADIUS + 6;
    const pd = Math.sqrt(d2(z.x, z.y, target.x, target.y));
    
    // Death Touch: zombies in range take damage over time
    const daLvl = target.upgrades.deathaura || 0;
    if (daLvl > 0 && pd <= 150 + 30 * daLvl) {
      // Zombie takes damage over time
      const dmgPerTick = DEATH_TOUCH_DAMAGE_PER_TICK * (1 + daLvl * 0.5);
      z.auraCd -= dt;
      if (z.auraCd <= 0) {
        z.auraCd = DEATH_TOUCH_TICK_RATE;
        this.damageZombie(z, dmgPerTick * DEATH_TOUCH_TICK_RATE, target);
        
        // Player takes reduced damage from zombies in death aura range
        // (This is handled in the attack code below)
      }
    }

    if (pd <= reach && z.atkCd <= 0 && !target.downed && !target.dead) {
      z.atkCd = 0.75;
      
      // Death Touch rebalance: zombies take damage, player takes reduced damage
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
        // Player takes reduced damage if they have death aura
        let dmg = z.damage;
        if (daLvl > 0) {
          dmg = Math.round(dmg * DEATH_TOUCH_PLAYER_DAMAGE_REDUCTION);
        }
        this.splashDamagePlayer(target, dmg);
      }
    }

    // Fire trail damage over time
    if (z.fireTrailCd > 0) {
      z.fireTrailCd -= dt;
      const fireDmg = 10 * dt; // 10 DPS while burning
      this.damageZombie(z, fireDmg, target); // Use target as owner for XP
    }

    // Toxic cloud damage over time
    if (z.toxicCd > 0) {
      z.toxicCd -= dt;
      const toxicDmg = 8 * dt; // 8 DPS from toxic
      this.damageZombie(z, toxicDmg, target);
    }

    // Radioactive aura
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
    const base = waveZombieCount(n);
    this.waveTarget = Math.round(base * (this.hardcore ? HARDCORE_ZOMBIE_MULT : 1));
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
        voted: p.vote,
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
      w: b.w,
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
      hardcore: this.hardcore,
      mazeSeed: this.mazeSeed,
      phase: this.phase,
      wave: this.wave,
      waveTarget: this.waveTarget,
      waveKilled: this.waveKilled,
      zombiesLeft: Math.max(0, this.waveTarget - this.waveKilled),
      interLeft: Math.max(0, this.interLeft),
      paused: Array.from(this.players.values()).some((p) => !!p.pending),
      voteCounts: { ...this.voteCounts },
      voteTotal: this.voteTotal,
      voteVoters: this.voteVoters,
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
