import type { TurretDef, TurretType } from './types';

export const TURRET_DEFS: Record<TurretType, TurretDef> = {
  manual: {
    id: 'manual',
    name: 'MANUAL',
    category: 'manual',
    cost: 300,
    damage: 40,
    range: 600,
    fireRate: 2.0,
    projectile: 'bullet',
    unlock: 'man1',
    color: 0xff5a4a,
  },
  manual_heavy: {
    id: 'manual_heavy',
    name: 'HEAVY MANUAL',
    category: 'manual',
    cost: 600,
    damage: 120,
    range: 500,
    fireRate: 0.6,
    projectile: 'bullet',
    unlock: 'man2',
    color: 0xff8a3d,
  },
  manual_fire: {
    id: 'manual_fire',
    name: 'FLAME MANUAL',
    category: 'manual',
    cost: 800,
    damage: 35,
    range: 350,
    fireRate: 4.0,
    projectile: 'flame',
    splash: 60,
    unlock: 'man3',
    color: 0xffb347,
  },
  manual_arc: {
    id: 'manual_arc',
    name: 'ARC MANUAL',
    category: 'manual',
    cost: 1000,
    damage: 60,
    range: 450,
    fireRate: 1.2,
    projectile: 'arc',
    chain: 80,
    unlock: 'man4',
    color: 0x6fb8ff,
  },
  auto: {
    id: 'auto',
    name: 'AUTO',
    category: 'automatic',
    cost: 800,
    damage: 30,
    range: 500,
    fireRate: 3.0,
    projectile: 'bullet',
    unlock: 'auto1',
    color: 0xff5a4a,
  },
  auto_heavy: {
    id: 'auto_heavy',
    name: 'HEAVY AUTO',
    category: 'automatic',
    cost: 1500,
    damage: 90,
    range: 550,
    fireRate: 1.0,
    projectile: 'bullet',
    unlock: 'auto2',
    color: 0xff8a3d,
  },
  auto_fire: {
    id: 'auto_fire',
    name: 'FLAME AUTO',
    category: 'automatic',
    cost: 1800,
    damage: 25,
    range: 300,
    fireRate: 5.0,
    projectile: 'flame',
    splash: 50,
    unlock: 'auto3',
    color: 0xffb347,
  },
  auto_arc: {
    id: 'auto_arc',
    name: 'ARC AUTO',
    category: 'automatic',
    cost: 2200,
    damage: 50,
    range: 400,
    fireRate: 1.5,
    projectile: 'arc',
    chain: 70,
    unlock: 'auto4',
    color: 0x6fb8ff,
  },
};

export const TURRET_ORDER: TurretType[] = [
  'manual',
  'manual_heavy',
  'manual_fire',
  'manual_arc',
  'auto',
  'auto_heavy',
  'auto_fire',
  'auto_arc',
];

export const TURRET_HP = 650;
export const TURRET_UPGRADE_MAX = 3;

export function turretUpgradeCost(type: TurretType, level: number): number {
  return Math.round(TURRET_DEFS[type].cost * 0.22 * (level + 1));
}

export function turretDamage(def: TurretDef, level: number): number {
  return def.damage * Math.pow(1.25, level);
}

export function turretRange(def: TurretDef, level: number): number {
  return def.range * Math.pow(1.08, level);
}

export function turretFireRate(def: TurretDef, level: number): number {
  return def.fireRate * Math.pow(1.08, level);
}
