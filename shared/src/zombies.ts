import { DIFFICULTY_PER_EXTRA_PLAYER, DIFFICULTY_SOLO, STRENGTH_CAP, STRENGTH_PER_MIN } from './config';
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

export function strengthMultiplier(timeSeconds: number): number {
  const raw = 1 + STRENGTH_PER_MIN * (Math.max(0, timeSeconds) / 60);
  return Math.min(STRENGTH_CAP, raw);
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

export function waveZombieCount(wave: number, playerCount: number): number {
  const perPlayer = 8 + 4 * Math.max(1, wave);
  return Math.max(10, Math.round(perPlayer * Math.max(1, playerCount)));
}

export function waveSpawnDuration(wave: number): number {
  return Math.min(48, 7 + wave * 1.15);
}

/** Clusters per second in Endless. Scales gently with zombie strength. */
export function endlessClusterRate(timeSeconds: number, playerCount: number): number {
  const mult = strengthMultiplier(timeSeconds);
  return 0.11 * (0.75 + 0.25 * mult) * (0.8 + 0.2 * Math.max(1, playerCount));
}
