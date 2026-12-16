import {
  DIFFICULTY_PER_EXTRA_PLAYER,
  DIFFICULTY_SOLO,
  ENDLESS_BASE_CLUSTER_RATE,
  ENDLESS_SPAWN_RAMP_PER_MIN,
  ENDLESS_STRENGTH_INTERVAL,
  STRENGTH_CAP,
  WAVE_BASE_ZOMBIES,
  WAVE_STRENGTH_EVERY,
  WAVE_ZOMBIE_GROWTH,
  ZOMBIE_STRENGTH_STEP,
} from './config';
import type { ZombieTier } from './types';

export interface TierDef {
  speed: number;
  hp: number;
  damage: number;
  radius: number;
  scrap: number;
  color: number;
  dark: number;
  scale: number;
}

export const TIERS: Record<ZombieTier, TierDef> = {
  normal: { speed: 56, hp: 85, damage: 18, radius: 14, scrap: 25, color: 0x3f7a52, dark: 0x214332, scale: 1 },
  fast: { speed: 86, hp: 55, damage: 14, radius: 12, scrap: 35, color: 0x8a5a36, dark: 0x4a2c1b, scale: 0.92 },
  baby: { speed: 104, hp: 34, damage: 10, radius: 9, scrap: 30, color: 0xb8578b, dark: 0x6b2f52, scale: 0.72 },
  mutated: { speed: 43, hp: 280, damage: 34, radius: 20, scrap: 65, color: 0x7e2a2a, dark: 0x431414, scale: 1.32 },
  radioactive: { speed: 50, hp: 185, damage: 22, radius: 17, scrap: 55, color: 0x88c447, dark: 0x466b22, scale: 1.12 },
};

export const TIER_ORDER: ZombieTier[] = ['normal', 'fast', 'baby', 'mutated', 'radioactive'];

/**
 * Wave Survival strength: +25% HP and +25% damage every 3 waves.
 * Waves 1-3 are 1.00x, waves 4-6 are 1.25x, waves 7-9 are 1.50x, etc.
 */
export function waveStrengthMultiplier(wave: number): number {
  const level = Math.floor((Math.max(1, Math.floor(wave)) - 1) / WAVE_STRENGTH_EVERY);
  return Math.min(STRENGTH_CAP, 1 + ZOMBIE_STRENGTH_STEP * level);
}

/** Endless strength: the same +25% step, every 3 minutes. */
export function endlessStrengthMultiplier(timeSeconds: number): number {
  const level = Math.floor(Math.max(0, timeSeconds) / ENDLESS_STRENGTH_INTERVAL);
  return Math.min(STRENGTH_CAP, 1 + ZOMBIE_STRENGTH_STEP * level);
}

export function difficultyMultiplier(playerCount: number): number {
  const n = Math.max(1, Math.min(6, Math.floor(playerCount)));
  return DIFFICULTY_SOLO + DIFFICULTY_PER_EXTRA_PLAYER * (n - 1);
}

/** Weighted tier table that unlocks scarier zombies as the match progresses. */
export function tierWeights(progress: number): Record<ZombieTier, number> {
  const w: Record<ZombieTier, number> = {
    normal: Math.max(0.32, 1 - 0.03 * progress),
    fast: progress >= 4 ? Math.min(0.22, 0.022 * progress) : 0,
    baby: progress >= 6 ? Math.min(0.16, 0.016 * progress) : 0,
    mutated: progress >= 9 ? Math.min(0.11, 0.009 * progress) : 0,
    radioactive: progress >= 13 ? Math.min(0.09, 0.006 * progress) : 0,
  };
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  for (const tier of TIER_ORDER) w[tier] /= total;
  return w;
}

export function pickTier(progress: number, rng: () => number): ZombieTier {
  const w = tierWeights(progress);
  let roll = rng();
  for (const tier of TIER_ORDER) {
    roll -= w[tier];
    if (roll <= 0) return tier;
  }
  return 'normal';
}

/**
 * Wave round size: 10 zombies per survivor on wave 1, adding another 25% of
 * the round-one count every round: 10, 13, 15, 18...
 */
export function waveZombieCount(wave: number, playerCount: number): number {
  const players = Math.max(1, Math.floor(playerCount));
  const w = Math.max(1, Math.floor(wave));
  // +25% of the round-one count added every round: 10, 13, 15, 18...
  const growth = WAVE_ZOMBIE_GROWTH - 1;
  const count = WAVE_BASE_ZOMBIES * players * (1 + growth * (w - 1));
  return Math.max(1, Math.round(count));
}

export function waveSpawnDuration(wave: number): number {
  return Math.min(48, 7 + wave * 1.15);
}

/**
 * Endless cluster cadence ramps up linearly over time (+25% of base per minute)
 * so more zombies spawn the longer the horde is held off.
 */
export function endlessClusterRate(timeSeconds: number, playerCount: number): number {
  const minutes = Math.max(0, timeSeconds) / 60;
  const ramp = 1 + ENDLESS_SPAWN_RAMP_PER_MIN * minutes;
  const players = 0.8 + 0.2 * Math.max(1, Math.floor(playerCount));
  return ENDLESS_BASE_CLUSTER_RATE * ramp * players;
}

/** Endless cluster size also grows the longer the match runs. */
export function endlessClusterSize(timeSeconds: number, rng: () => number = Math.random): number {
  return 2 + Math.floor(rng() * 3) + Math.min(5, Math.floor(Math.max(0, timeSeconds) / 120));
}
