import type { ZombieTier } from './types';

export interface TierDef {
  speed: number;
  hp: number;
  points: number;
  radius: number;
  damage: number;
  color: number;
  scale: number;
}

export const TIERS: Record<ZombieTier, TierDef> = {
  normal: { speed: 78, hp: 100, points: 60, radius: 15, damage: 22, color: 0x6b8f5a, scale: 1 },
  fast: { speed: 118, hp: 65, points: 90, radius: 13, damage: 18, color: 0xb06a3b, scale: 0.92 },
  baby: { speed: 144, hp: 45, points: 80, radius: 10, damage: 14, color: 0xcf7fbf, scale: 0.72 },
  mutated: { speed: 58, hp: 320, points: 120, radius: 22, damage: 38, color: 0x8a2f2f, scale: 1.35 },
  radioactive: {
    speed: 64,
    hp: 220,
    points: 140,
    radius: 19,
    damage: 26,
    color: 0x9be34a,
    scale: 1.12,
  },
};

export const TIER_ORDER: ZombieTier[] = ['normal', 'fast', 'baby', 'mutated', 'radioactive'];

/** Mimics the classic CoD curve: more zombies, tougher, slightly faster. */
export function waveZombieCount(wave: number): number {
  return Math.min(1200, 20 + 16 * (wave - 1));
}

export function waveHealthMult(wave: number): number {
  return Math.pow(1.1, wave - 1);
}

export function waveSpeedMult(wave: number): number {
  return Math.min(1.5, 1 + 0.02 * (wave - 1));
}

/** Tier weighted spawn table, unlocked progressively. */
export function tierWeights(wave: number): Record<ZombieTier, number> {
  const w: Record<ZombieTier, number> = {
    normal: Math.max(0.25, 1 - 0.075 * wave),
    fast: wave >= 3 ? Math.min(0.3, 0.07 * wave) : 0,
    baby: wave >= 4 ? Math.min(0.22, 0.045 * wave) : 0,
    mutated: wave >= 5 ? Math.min(0.16, 0.03 * wave) : 0,
    radioactive: wave >= 7 ? Math.min(0.12, 0.02 * wave) : 0,
  };
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  for (const k of TIER_ORDER) w[k] = w[k] / total;
  return w;
}

export function pickTier(wave: number, rng: () => number): ZombieTier {
  const w = tierWeights(wave);
  let roll = rng();
  for (const tier of TIER_ORDER) {
    roll -= w[tier];
    if (roll <= 0) return tier;
  }
  return 'normal';
}
