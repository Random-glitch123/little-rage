export const TICK_RATE = 30;
export const TICK_DT = 1 / TICK_RATE;

export const ARENA_W = 3200;
export const ARENA_H = 3200;
export const ARENA_CX = ARENA_W / 2;
export const ARENA_CY = ARENA_H / 2;

export const PLAYER_RADIUS = 18;
export const BASE_SPEED = 250;
export const MAX_PLAYERS = 20;

/** Hard cap on simultaneously simulated zombies. */
export const MAX_ZOMBIES_ALIVE = 1200;

export const INTERMISSION_TIME = 14;
export const FIRST_PREP_TIME = 12;
export const REVIVE_TIME = 2.4;
export const BLEED_TIME = 30;
export const INTERACT_RANGE = 100;
export const DAMAGE_REGEN_DELAY = 4;
export const DAMAGE_REGEN_RATE = 30;

export const BASE_FLASH_RADIUS = 520;
export const FLASH_PER_LEVEL = 0.12;

// Exponential XP scaling
export const XP_BASE = 200;
export const XP_GROWTH = 1.18; // 18% more XP per level
export const PAUSE_CHOICE_TIME = 12;

/** Zombie ids / bullet ids start at 1. */
export const SPAWN_MIN_PLAYER_DIST = 560;

// Death Touch rebalance
export const DEATH_TOUCH_DAMAGE_PER_TICK = 15; // Damage per tick to zombies in range
export const DEATH_TOUCH_TICK_RATE = 0.2; // Ticks per second
export const DEATH_TOUCH_PLAYER_DAMAGE_REDUCTION = 0.5; // Player takes 50% less damage from zombies in range

// Revive system
export const REVIVE_HEALTH_COST = 0.25; // 25% of current health
export const REVIVE_CHANNEL_TIME = 2.0; // 2 seconds to channel revive

// Hardcore mode
export const HARDCORE_ZOMBIE_MULT = 1.5;
export const HARDCORE_FRIENDLY_FIRE = true;
export const HARDCORE_NO_REVIVES = true;
export const HARDCORE_SHOP_CLOSED_DURING_WAVE = true;
export const HARDCORE_MAZE_CORRIDOR_WIDTH = 120;
export const HARDCORE_CENTER_ARENA_SIZE = 500;

// Upgrade voting
export const UPGRADE_VOTE_TIME = 5.0; // 5 seconds to vote

// Maze generation (hardcore)
export const MAZE_CELL_SIZE = 64;
export const MAZE_LOOP_FACTOR = 0.10; // 10% of walls removed for loops/shortcuts

export function xpForLevel(level: number): number {
  return Math.round(XP_BASE * Math.pow(XP_GROWTH, level - 1));
}
