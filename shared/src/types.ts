export type ZombieTier = 'normal' | 'fast' | 'baby' | 'mutated' | 'radioactive';

export type PowerUpType =
  | 'maxammo'
  | 'instakill'
  | 'doublepoints'
  | 'nuke'
  | 'firesale'
  | 'bonuspoints';

export type Phase = 'intermission' | 'active' | 'gameover';

export type IntKind = 'shop' | 'pap';

export interface InputState {
  moveX: number;
  moveY: number;
  angle: number;
  fire: boolean;
}

export interface WeaponSnap {
  id: string;
  name: string;
  mag: number;
  upgraded: boolean;
}

export interface UpgradeCard {
  id: string;
  name: string;
  desc: string;
  icon: string;
}

export interface PlayerSnap {
  id: string;
  name: string;
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
  downed: boolean;
  dead: boolean;
  points: number;
  level: number;
  xp: number;
  xpNext: number;
  perks: string[];
  weapons: (WeaponSnap | null)[];
  slot: number;
  flash: number;
  upgrades: Record<string, number>;
  kills: number;
  revives: number;
  choosing: boolean;
  pending: UpgradeCard[] | null;
  pauseLeft: number;
  reviveProgress: number;
  /** Which upgrade this player voted for during an active coop vote. */
  voted: string | null;
}

export interface ZombieSnap {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  tier: ZombieTier;
  hit: number;
}

export interface BulletSnap {
  id: number;
  owner: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  t: number;
  /** Weapon id, used for per-weapon tracer styling. */
  w: string;
}

export interface PickupSnap {
  id: number;
  x: number;
  y: number;
  type: PowerUpType;
  ttl: number;
}

export interface InteractableSnap {
  id: string;
  kind: IntKind;
  x: number;
  y: number;
  label: string;
  cost: number;
}

export type GameEvent =
  | { k: 'shot'; x: number; y: number; p: string; w: string }
  | { k: 'hit'; x: number; y: number; w?: string; p?: string }
  | { k: 'kill'; x: number; y: number; tier: ZombieTier; p: string; pts: number }
  | { k: 'buy'; x: number; y: number; label: string }
  | { k: 'deny'; x: number; y: number }
  | { k: 'levelup'; x: number; y: number; p: string }
  | { k: 'down'; x: number; y: number; p: string }
  | { k: 'revive'; x: number; y: number; p: string }
  | { k: 'powerup'; x: number; y: number; type: PowerUpType }
  | { k: 'wave'; n: number }
  | { k: 'gameover' }
  | { k: 'shop_open'; x: number; y: number; playerId: string }
  | { k: 'wall'; x: number; y: number; w: string; p: string }
  | { k: 'chain'; x1: number; y1: number; x2: number; y2: number }
  | { k: 'gravity'; x: number; y: number; radius: number }
  | { k: 'toxic'; x: number; y: number; radius: number }
  | { k: 'friendly'; x: number; y: number; p: string; target: string };

export interface Snapshot {
  tick: number;
  mode: 'solo' | 'coop';
  hardcore: boolean;
  mazeSeed: number;
  phase: Phase;
  wave: number;
  waveTarget: number;
  waveKilled: number;
  zombiesLeft: number;
  interLeft: number;
  paused: boolean;
  /** Live upgrade vote tallies, keyed by upgrade id. */
  voteCounts: Record<string, number>;
  voteTotal: number;
  voteVoters: number;
  players: PlayerSnap[];
  zombies: ZombieSnap[];
  bullets: BulletSnap[];
  pickups: PickupSnap[];
  interactables: InteractableSnap[];
  effects: { instakill: number; doublepoints: number; firesale: number };
  events: GameEvent[];
  you: string | null;
}

export interface LobbyPlayer {
  id: string;
  name: string;
  ready: boolean;
  host: boolean;
}

export interface LeaderboardEntry {
  name: string;
  wave: number;
  points: number;
  kills: number;
  level: number;
  at: number;
}

export type ClientMsg =
  | { t: 'create'; name: string; hardcore?: boolean }
  | { t: 'join'; code: string; name: string }
  | { t: 'leave' }
  | { t: 'ready'; ready: boolean }
  | { t: 'start' }
  | { t: 'input'; d: InputState }
  | { t: 'act'; a: 'reload' | 'interact' | 'switch'; v?: number }
  | { t: 'pick'; id: string }
  | { t: 'vote'; upgradeId: string }
  | { t: 'ping'; ts: number }
  | { t: 'leaderboard_get'; limit?: number }
  | { t: 'buy_gun'; gunId: string; slot: number; cost: number }
  | { t: 'buy_med'; medId: string; cost: number }
  | { t: 'buy_upgrade'; upgradeId: string; cost: number };

export type ServerMsg =
  | { t: 'joined'; code: string; playerId: string; host: boolean }
  | {
      t: 'lobby';
      code: string;
      host: string;
      started: boolean;
      hardcore: boolean;
      players: LobbyPlayer[];
    }
  | { t: 'error'; msg: string }
  | { t: 'started'; you: string }
  | { t: 'snap'; s: Snapshot }
  | { t: 'pong'; ts: number }
  | { t: 'closed'; reason: string }
  | { t: 'leaderboard'; entries: LeaderboardEntry[] }
  | { t: 'shop_open'; x: number; y: number; playerId: string };
