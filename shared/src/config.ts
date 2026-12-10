export const TICK_RATE = 12;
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

export const XP_BASE = 200;
export const XP_STEP = 150;
export const PAUSE_CHOICE_TIME = 12;

/** Zombie ids / bullet ids start at 1. */
export const SPAWN_MIN_PLAYER_DIST = 560;

export function xpForLevel(level: number): number {
  return XP_BASE + (level - 1) * XP_STEP;
}
