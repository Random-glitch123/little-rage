export interface WeaponDef {
  id: string;
  name: string;
  damage: number;
  /** shots per second */
  rate: number;
  mag: number;
  reserve: number;
  /** seconds */
  reload: number;
  /** radians of random cone */
  spread: number;
  pellets: number;
  auto: boolean;
  range: number;
  /** splash radius for wonder weapons */
  splash?: number;
  sound: number;
  color: number;
}

export const WEAPONS: Record<string, WeaponDef> = {
  m1911: {
    id: 'm1911',
    name: 'M1911',
    damage: 36,
    rate: 5,
    mag: 8,
    reserve: 80,
    reload: 1.4,
    spread: 0.03,
    pellets: 1,
    auto: false,
    range: 900,
    sound: 300,
    color: 0xffe08a,
  },
  mp40: {
    id: 'mp40',
    name: 'MP-40',
    damage: 23,
    rate: 11,
    mag: 32,
    reserve: 192,
    reload: 1.8,
    spread: 0.075,
    pellets: 1,
    auto: true,
    range: 820,
    sound: 220,
    color: 0xffd27a,
  },
  stg: {
    id: 'stg',
    name: 'STG-44',
    damage: 34,
    rate: 8.5,
    mag: 30,
    reserve: 240,
    reload: 2.1,
    spread: 0.045,
    pellets: 1,
    auto: true,
    range: 1000,
    sound: 190,
    color: 0xffc46b,
  },
  trench: {
    id: 'trench',
    name: 'Trench Gun',
    damage: 17,
    rate: 1.7,
    mag: 6,
    reserve: 60,
    reload: 2.4,
    spread: 0.17,
    pellets: 8,
    auto: false,
    range: 520,
    sound: 130,
    color: 0xffb15c,
  },
  mg42: {
    id: 'mg42',
    name: 'MG-42',
    damage: 31,
    rate: 12,
    mag: 75,
    reserve: 300,
    reload: 4,
    spread: 0.09,
    pellets: 1,
    auto: true,
    range: 1000,
    sound: 170,
    color: 0xffcf7a,
  },
  ptrs: {
    id: 'ptrs',
    name: 'PTRS-41',
    damage: 280,
    rate: 0.8,
    mag: 5,
    reserve: 40,
    reload: 3,
    spread: 0.008,
    pellets: 1,
    auto: false,
    range: 1600,
    sound: 110,
    color: 0xfff0b0,
  },
  raygun: {
    id: 'raygun',
    name: 'Ray Gun',
    damage: 170,
    rate: 3,
    mag: 20,
    reserve: 160,
    reload: 2.2,
    spread: 0.02,
    pellets: 1,
    auto: false,
    range: 1200,
    splash: 85,
    sound: 520,
    color: 0x7dffb0,
  },
};

export const START_WEAPON = 'm1911';

export const AMMO_COST = 600;
export const PAP_COST = 5000;
export const PAP_DAMAGE_MULT = 1.6;
export const PAP_AMMO_MULT = 1.5;

export function weaponName(id: string, upgraded: boolean): string {
  const base = WEAPONS[id]?.name ?? id;
  return upgraded ? 'PaP ' + base : base;
}
