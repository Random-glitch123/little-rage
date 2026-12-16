/** Shared tuning for the server-authoritative simulation and the client. */

export const TICK_RATE = 30;
export const TICK_DT = 1 / TICK_RATE;
/** Clients receive snapshots at this rate; simulation still runs at 30 Hz. */
export const SNAPSHOT_RATE = 20;

export const WORLD_W = 3200;
export const WORLD_H = 3200;
export const TILE = 32;
export const MAP_W = WORLD_W / TILE; // 100
export const MAP_H = WORLD_H / TILE; // 100
export const WORLD_CX = WORLD_W / 2;
export const WORLD_CY = WORLD_H / 2;

export const MAX_PLAYERS = 6;
export const MAX_ZOMBIES_ALIVE = 600;

export const PLAYER_RADIUS = 15;
export const BASE_SPEED = 255;
export const PLAYER_MAX_HP = 150;
export const PLAYER_REGEN_DELAY = 7;
export const PLAYER_REGEN_RATE = 12;
export const PLAYER_RESPAWN_TIME = 6;
export const FRIENDLY_FIRE_MULT = 0.2;

export const WEAPON = {
  name: 'PTRS-41',
  damage: 95,
  rate: 1.55,
  range: 1700,
  magSize: 8,
  reload: 1.9,
  color: 0xffd27a,
} as const;

export const WORKSHOP_BASE_HP = 5000;
export const WORKSHOP_HP_PER_LEVEL = 1000;
export const WORKSHOP_MAX_LEVEL = 10;
export const WORKSHOP_RADIUS = 82;
export const WORKSHOP_INTERACT_RANGE = 190;

export const FLASHLIGHT_RANGE = 560;
export const FLASHLIGHT_SPREAD = Math.PI / 3;
export const TOUCH_VISIBILITY = 118;
export const WORKSHOP_LAMP_RADIUS = 720;
export const TURRET_LAMP_RADIUS = 640;
export const TURRET_LAMP_SPREAD = Math.PI / 3;

/** Wave-mode horde: +25% zombies each round, +25% HP/damage every 3 waves. */
export const WAVE_BASE_ZOMBIES = 10;
export const WAVE_ZOMBIE_GROWTH = 1.25;
export const WAVE_STRENGTH_EVERY = 3;
export const ZOMBIE_STRENGTH_STEP = 0.25;
export const STRENGTH_CAP = 10;

/** Endless: strength ticks every 3 minutes, spawn rate ramps +25%/minute. */
export const ENDLESS_STRENGTH_INTERVAL = 180;
export const ENDLESS_SPAWN_RAMP_PER_MIN = 0.25;
export const ENDLESS_BASE_CLUSTER_RATE = 0.12;

/** Resolved open questions: solo 0.8x, +0.15x per additional survivor. */
export const DIFFICULTY_SOLO = 0.8;
export const DIFFICULTY_PER_EXTRA_PLAYER = 0.15;

export const START_SCRAP = 500;
export const START_TECH_POINTS = 2;
export const TECH_DROP_CHANCE = 0.1;
export const TECH_DROP_CHANCE_SCAVENGER = 0.2;

/** World loot caches give players a reason to leave the workshop. */
export const LOOT_MAX = 16;
export const LOOT_INITIAL = 11;
export const LOOT_SPAWN_INTERVAL = 14;
export const LOOT_TTL = 150;
export const LOOT_MIN_WORKSHOP_DIST = 620;
export const LOOT_PICKUP_RADIUS = 44;
export const LOOT_SCRAP_AMOUNT = 180;
export const LOOT_MEDKIT_AMOUNT = 60;

export const REPAIR_COST = 500;
export const REPAIR_AMOUNT = 500;
export const FIX_KIT_COST = 650;
export const FIX_KIT_FRACTION = 0.2;
export const WORKSHOP_UPGRADE_COST = 1500;
export const TURRET_REPAIR_COST = 150;
export const TURRET_REPAIR_FRACTION = 0.4;
export const TURRET_REMOVE_REFUND = 0.35;

/** Workshop shop consumables and defences. */
export const MEDKIT_COST = 200;
export const MEDKIT_HEAL = 60;
export const WALL_COST = 250;
export const WALL_HP = 600;
export const WALL_THICKNESS = 16;
export const WALL_LENGTH = PLAYER_RADIUS * 2 * 3;
export const MAX_WALLS = 40;

/** Turret platforms: fixed pads around the workshop, expanded by tech. */
export const BASE_TURRET_PLATFORMS = 2;
export const PLATFORMS_PER_UNLOCK = 2;
export const TURRET_PLATFORM_TOTAL = 8;
export const TURRET_PLATFORM_RADIUS = 175;

export const WAVE_MIN = 5;
export const WAVE_MAX = 50;
export const WAVE_DEFAULT = 10;
export const PREP_TIME = 12;
export const INTERMISSION_TIME = 10;

export const MAX_CHAT = 50;
export const CHAT_MAX_LEN = 140;
export const ROOM_CODE_LEN = 4;

export const PLAYER_NAMES = [
  '#ff5a4a',
  '#ffb347',
  '#7dffb0',
  '#6fb8ff',
  '#ff7fd0',
  '#ffe08a',
];
