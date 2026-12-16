export type GameMode = 'wave' | 'endless';
export type SimMode = 'solo' | 'coop';
export type Phase = 'prep' | 'active' | 'intermission' | 'gameover';
export type ZombieTier = 'normal' | 'fast' | 'baby' | 'mutated' | 'radioactive';
export type TechBranch = 'turret' | 'platform' | 'workshop' | 'player' | 'utility' | 'shop';
export type PickupType = 'tech' | 'scrap' | 'ammo' | 'medkit';
export type ProjectileKind = 'bullet' | 'flame' | 'arc';
export type TurretType = 'light' | 'heavy' | 'flame' | 'arc';

export type TileKind = 0 | 1 | 2 | 3 | 4; // dense forest, glade, trail, deep moss, workshop yard

export interface InputState {
  moveX: number;
  moveY: number;
  angle: number;
  fire: boolean;
}

export interface WeaponSnap {
  name: string;
  mag: number;
  magSize: number;
  reloading: number;
}

export interface PlayerSnap {
  id: string;
  name: string;
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
  dead: boolean;
  respawnIn: number;
  kills: number;
  operating: string | null;
  invuln: boolean;
  flashRadius: number;
  weapon: WeaponSnap;
}

export interface ZombieSnap {
  id: number;
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
  tier: ZombieTier;
  hit: boolean;
}

export interface TurretSnap {
  id: number;
  owner: string;
  type: TurretType;
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
  operator: string | null;
  firing: boolean;
}

export interface WallSnap {
  id: number;
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
}

export interface WorkshopSnap {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  level: number;
}

export interface PickupSnap {
  id: number;
  x: number;
  y: number;
  type: PickupType;
  ttl: number;
}

export interface TechState {
  points: number;
  unlocked: string[];
}

export interface TechNodeDef {
  id: string;
  name: string;
  desc: string;
  branch: TechBranch;
  cost: number;
  requires: string[];
  /** Normalised coordinates used by the overlay graph. */
  x: number;
  y: number;
  icon: string;
}

export interface TurretDef {
  id: TurretType;
  name: string;
  cost: number;
  damage: number;
  range: number;
  fireRate: number;
  projectile: ProjectileKind;
  splash?: number;
  chain?: number;
  unlock: string;
  color: number;
}

export type GameEvent =
  | { k: 'shot'; x: number; y: number; x2: number; y2: number; color: number; p?: string; t?: number }
  | { k: 'turret_shot'; x: number; y: number; x2: number; y2: number; color: number; type: TurretType }
  | { k: 'flame'; x: number; y: number; radius: number }
  | { k: 'arc'; x1: number; y1: number; x2: number; y2: number }
  | { k: 'hit'; x: number; y: number; tier?: ZombieTier; p?: string; pts?: number }
  | { k: 'kill'; x: number; y: number; tier: ZombieTier; p?: string; pts?: number }
  | { k: 'friendly'; x: number; y: number; p: string; target: string }
  | { k: 'build'; x: number; y: number; type: TurretType }
  | { k: 'wall_build'; x: number; y: number; angle: number }
  | { k: 'wall_down'; x: number; y: number }
  | { k: 'repair'; x: number; y: number }
  | { k: 'workshop_hit'; hp: number }
  | { k: 'pickup'; x: number; y: number; kind?: PickupType; amount?: number }
  | { k: 'tech_unlocked'; node: string }
  | { k: 'strength'; percent: number; mult: number }
  | { k: 'wave_start'; wave: number; total: number }
  | { k: 'wave_end'; wave: number }
  | { k: 'gameover'; victory: boolean }
  | { k: 'down'; x: number; y: number; p: string }
  | { k: 'respawn'; x: number; y: number; p: string }
  | { k: 'deny'; x: number; y: number };

export interface Snapshot {
  tick: number;
  mode: SimMode;
  gameMode: GameMode;
  phase: Phase;
  time: number;
  wave: number;
  waveTarget: number;
  waveTotal: number;
  waveRemaining: number;
  interLeft: number;
  zombiesAlive: number;
  strengthPercent: number;
  strengthMult: number;
  victory: boolean;
  scrap: number;
  players: PlayerSnap[];
  zombies: ZombieSnap[];
  turrets: TurretSnap[];
  walls: WallSnap[];
  pickups: PickupSnap[];
  workshop: WorkshopSnap;
  tech: TechState;
  events: GameEvent[];
  you: string | null;
}

export interface DungeonRoomWire {
  x: number;
  y: number;
  w: number;
  h: number;
  biome: number;
}

export interface DungeonWire {
  seed: number;
  w: number;
  h: number;
  tiles: number[];
  rooms: DungeonRoomWire[];
  workshop: { x: number; y: number; roomIndex: number };
  spawns: { x: number; y: number; roomIndex: number }[];
}

export interface LobbyPlayer {
  id: string;
  name: string;
  ready: boolean;
  host: boolean;
}

export interface ChatMessage {
  id: string;
  name: string;
  text: string;
  at: number;
  history?: boolean;
}

export interface LeaderboardEntry {
  name: string;
  mode: GameMode;
  time: number;
  wave: number;
  kills: number;
  victory: boolean;
  at: number;
}

export type ClientMsg =
  | { t: 'create'; name: string; mode?: GameMode; targetWaves?: number }
  | { t: 'join'; code: string; name: string }
  | { t: 'leave' }
  | { t: 'ready'; ready: boolean }
  | { t: 'start' }
  | { t: 'kick'; id: string }
  | { t: 'input'; d: InputState }
  | { t: 'act'; a: 'reload' | 'operate' | 'repair' }
  | { t: 'tech_unlock'; node: string }
  | { t: 'turret_build'; type: TurretType; x: number; y: number }
  | { t: 'turret_remove'; turretId: number }
  | { t: 'wall_build'; x: number; y: number }
  | { t: 'shop_buy'; item: 'medkit' }
  | { t: 'workshop_repair'; kind: 'repair' | 'fixkit' | 'upgrade' }
  | { t: 'chat'; text: string }
  | { t: 'game_mode_vote'; mode: GameMode; targetWaves?: number }
  | { t: 'ping'; ts: number }
  | { t: 'leaderboard_get'; mode?: GameMode; limit?: number };

export type ServerMsg =
  | { t: 'joined'; code: string; playerId: string; host: boolean }
  | {
      t: 'lobby';
      code: string;
      host: string;
      started: boolean;
      mode: GameMode;
      targetWaves: number;
      players: LobbyPlayer[];
    }
  | { t: 'error'; msg: string }
  | { t: 'started'; you: string; mode: GameMode; targetWaves: number }
  | { t: 'dungeon_map'; map: DungeonWire }
  | { t: 'snap'; s: Snapshot }
  | { t: 'pong'; ts: number }
  | { t: 'closed'; reason: string }
  | { t: 'leaderboard'; entries: LeaderboardEntry[] }
  | { t: 'chat'; msg: ChatMessage }
  | { t: 'zombie_strength'; percent: number; mult: number }
  | { t: 'wave_start'; wave: number; total: number }
  | { t: 'wave_end'; wave: number }
  | { t: 'tech_tree'; tech: TechState }
  | { t: 'tech_unlocked'; node: string; tech: TechState }
  | { t: 'game_mode_set'; mode: GameMode; targetWaves: number };
