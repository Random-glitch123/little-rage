import {
  BASE_TURRET_PLATFORMS,
  PLATFORMS_PER_UNLOCK,
  TURRET_PLATFORM_RADIUS,
  TURRET_PLATFORM_TOTAL,
} from './config';
import type { TurretDef, TurretType } from './types';

export const TURRET_DEFS: Record<TurretType, TurretDef> = {
  light: {
    id: 'light',
    name: 'LIGHT',
    cost: 300,
    damage: 40,
    range: 600,
    fireRate: 2.0,
    projectile: 'bullet',
    unlock: 't_light',
    color: 0xff5a4a,
  },
  heavy: {
    id: 'heavy',
    name: 'HEAVY',
    cost: 600,
    damage: 120,
    range: 500,
    fireRate: 0.6,
    projectile: 'bullet',
    unlock: 't_heavy',
    color: 0xff8a3d,
  },
  flame: {
    id: 'flame',
    name: 'FLAME',
    cost: 800,
    damage: 35,
    range: 350,
    fireRate: 4.0,
    projectile: 'flame',
    splash: 60,
    unlock: 't_flame',
    color: 0xffb347,
  },
  arc: {
    id: 'arc',
    name: 'ARC',
    cost: 1000,
    damage: 60,
    range: 450,
    fireRate: 1.2,
    projectile: 'arc',
    chain: 80,
    unlock: 't_arc',
    color: 0x6fb8ff,
  },
};

export const TURRET_ORDER: TurretType[] = ['light', 'heavy', 'flame', 'arc'];

export const TURRET_HP = 650;

/** Additive damage tuning from the linear turret tech line. */
export const TURRET_DAMAGE_TECHS: readonly { id: string; bonus: number }[] = [
  { id: 't_dmg10', bonus: 0.1 },
  { id: 't_dmg20', bonus: 0.2 },
  { id: 't_dmg50', bonus: 0.5 },
  { id: 't_dmg70', bonus: 0.7 },
];

export function turretDamage(def: TurretDef, damageMult: number): number {
  return def.damage * damageMult;
}

export function turretRange(def: TurretDef): number {
  return def.range;
}

export function turretFireRate(def: TurretDef): number {
  return def.fireRate;
}

export function turretTechDamageMult(unlocked: readonly string[]): number {
  let bonus = 0;
  for (const tech of TURRET_DAMAGE_TECHS) {
    if (unlocked.includes(tech.id)) bonus += tech.bonus;
  }
  return 1 + bonus;
}

export interface TurretPlatform {
  index: number;
  x: number;
  y: number;
}

/** All eight deterministic turret pads around the workshop yard. */
export function turretPlatforms(workshopX: number, workshopY: number): TurretPlatform[] {
  const out: TurretPlatform[] = [];
  const offset = -Math.PI / 2;
  for (let i = 0; i < TURRET_PLATFORM_TOTAL; i++) {
    const angle = offset + (i / TURRET_PLATFORM_TOTAL) * Math.PI * 2;
    out.push({
      index: i,
      x: Math.round(workshopX + Math.cos(angle) * TURRET_PLATFORM_RADIUS),
      y: Math.round(workshopY + Math.sin(angle) * TURRET_PLATFORM_RADIUS),
    });
  }
  return out;
}

/** Number of pads currently usable: base 2, +2 per platform tech. */
export function activePlatformCount(unlocked: readonly string[]): number {
  let count = BASE_TURRET_PLATFORMS;
  for (const id of ['plat1', 'plat2', 'plat3']) {
    if (unlocked.includes(id)) count += PLATFORMS_PER_UNLOCK;
  }
  return Math.min(TURRET_PLATFORM_TOTAL, count);
}

export function activeTurretPlatforms(
  workshopX: number,
  workshopY: number,
  unlocked: readonly string[],
): TurretPlatform[] {
  return turretPlatforms(workshopX, workshopY).slice(0, activePlatformCount(unlocked));
}
